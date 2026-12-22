/* The pond: a sunlit wall, still water and one lotus that opens as you scroll.
   Drawn live with WebGL2 and no libraries. main.js calls:
     const pond = LotusPond(canvas)   null when the browser can't draw it (the page then shows a still picture)
     pond.go(n)                       where the story is: 0 = top of the page, 1 = first step, and so on (see SHOTS)
     pond.touch(x, y)                 a ripple under the pointer
     pond.draw(seconds)               one frame */
(function () {
  'use strict';

  /* One camera shot per part of the page. The pond glides between them.
     open: how far the flower has opened, az/el/d: where the camera stands around it, ty: the height it looks at,
     x/y: where the flower sits on screen (-1..1). The second set is for tall phone screens. */
  const WIDE = [
    /* hero    */ { open: 0.36, az: -0.5, el: 0.12, d: 4.3, ty: 0.62, x: 0.42, y: -0.10 },
    /* ask     */ { open: 0.52, az: -0.1, el: 0.2, d: 4.7, ty: 0.55, x: 0.16, y: -0.16 },
    /* answer  */ { open: 0.7, az: 0.35, el: 0.3, d: 4.6, ty: 0.5, x: 0.16, y: -0.14 },
    /* choose  */ { open: 0.86, az: 0.8, el: 0.42, d: 4.5, ty: 0.46, x: 0.16, y: -0.1 },
    /* close   */ { open: 1, az: 1.25, el: 0.3, d: 4.7, ty: 0.5, x: 0.16, y: -0.14 },
    /* checks  */ { open: 1, az: 1.9, el: 1.18, d: 4.9, ty: 0.3, x: 0, y: 0 },
    /* words   */ { open: 1, az: 2.5, el: 0.1, d: 6.6, ty: 1.0, x: 0, y: -0.62 },
    /* carers  */ { open: 0.94, az: 3.0, el: 0.17, d: 5.0, ty: 0.6, x: -0.44, y: -0.12 },
    /* end     */ { open: 1, az: 3.4, el: 0.08, d: 8.2, ty: 1.0, x: -0.62, y: -0.52 },
  ];
  const TALL = [
    { open: 0.34, az: -0.5, el: 0.15, d: 7.0, ty: 0.6, x: 0.06, y: -0.42 },
    { open: 0.52, az: -0.1, el: 0.22, d: 7.0, ty: 0.55, x: 0, y: -0.02 },
    { open: 0.7, az: 0.35, el: 0.32, d: 6.9, ty: 0.5, x: 0, y: 0 },
    { open: 0.86, az: 0.8, el: 0.44, d: 6.8, ty: 0.46, x: 0, y: 0 },
    { open: 1, az: 1.25, el: 0.32, d: 7.0, ty: 0.5, x: 0, y: 0 },
    { open: 1, az: 1.9, el: 1.18, d: 8.6, ty: 0.3, x: 0, y: 0.06 },
    { open: 1, az: 2.5, el: 0.12, d: 9.0, ty: 1.0, x: 0, y: -0.66 },
    { open: 0.94, az: 3.0, el: 0.2, d: 7.6, ty: 0.6, x: 0, y: -0.44 },
    { open: 1, az: 3.4, el: 0.08, d: 10, ty: 1.0, x: -0.5, y: -0.72 },
  ];

  /* Shared by every shader: the light, the wall and the leaf shadows that move across all of it. */
  const COMMON = `
    const vec3 SUN = vec3(-0.50, 0.66, 0.56);
    uniform float t; uniform sampler2D leaf;
    float shadow(vec2 p, float soft) {
      vec2 sway = vec2(sin(t*.42 + p.y*.6), cos(t*.31 + p.x*.5)) * .007;
      vec2 a = vec2(.50 + p.x*.076, .60 - p.y*.076) + sway, e = smoothstep(vec2(0.), vec2(.05), a) * smoothstep(vec2(1.), vec2(.93), a);
      float near = textureLod(leaf, a, soft).r * e.x * smoothstep(1., .93, a.y);
      vec2 q = vec2(p.x*.86 - p.y*.5, p.x*.5 + p.y*.86);
      float far = textureLod(leaf, vec2(.36 - q.x*.048, .70 - q.y*.048) - sway*1.7, soft + 2.).r;
      return 1. - (1. - .72*near) * (1. - .55*far);
    }
    float beams(vec2 p) {
      float s = p.x*.62 + p.y*.42 + sin(t*.05)*.2;
      return .5 + .5*sin(s*1.35 + .6) * (.72 + .28*sin(s*3.7 + 1.1));
    }
    vec3 wall(vec2 p) {
      float b = beams(p);
      vec3 c = mix(vec3(.905,.872,.830), vec3(1.,.982,.952), smoothstep(.1, 1., b));
      c = mix(c, vec3(.835,.775,.715), smoothstep(2.6, -1.2, p.y) * .32);
      return c * (1. - shadow(p, 2.6) * mix(.15, .27, b) * vec3(.86, 1., 1.16));
    }`;

  const HEAD = '#version 300 es\nprecision highp float;\nprecision highp sampler2D;\n';

  const BACK_V = HEAD + `out vec2 q; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); q = p*2. - 1.; gl_Position = vec4(q, 1., 1.); }`;
  const BACK_F = HEAD + COMMON + `
    in vec2 q; out vec4 o;
    uniform vec3 eye, right, up, fwd; uniform vec4 lens; /* 1/P0, 1/P5, shift x, shift y */
    uniform sampler2D mirror; uniform vec4 rip[8]; uniform float grain;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec3 ray = normalize(fwd + right*(q.x - lens.z)*lens.x + up*(q.y - lens.w)*lens.y);
      const float Z = -5.2;
      float tw = ray.z < -1e-3 ? (Z - eye.z)/ray.z : 1e5;
      float tf = ray.y < -1e-3 ? -eye.y/ray.y : 1e5;
      vec3 c;
      if (tw < tf) {
        vec3 P = eye + ray*tw;
        c = wall(P.xy);
        c *= 1. - .10*exp(-P.y*3.2);
      } else {
        vec3 P = eye + ray*min(tf, 60.);
        float far = 1./(1. + tf*tf*.012);
        vec2 n = vec2(
          cos(P.x*1.7 + t*.55 + sin(P.z*1.1))*.5 + cos(P.x*4.1 - P.z*2.3 + t*.9)*.24 + cos(P.x*9. + P.z*5. - t*1.5)*.1,
          cos(P.z*2.6 - t*.62 + sin(P.x*.9))*.6 + cos(P.z*6.2 + P.x*1.9 + t*1.1)*.3 + cos(P.z*13. - P.x*4. + t*1.7)*.12) * .017;
        for (int i = 0; i < 8; i++) {
          float age = t - rip[i].z; if (rip[i].w <= 0. || age < 0. || age > 5.) continue;
          vec2 d = P.xz - rip[i].xy; float r = length(d) + 1e-3, w = r - age*.62;
          n += d/r * sin(w*24.) * exp(-w*w*26.) * exp(-age*.95) * rip[i].w * .11;
        }
        n *= mix(.55, 1., far);
        vec3 N = normalize(vec3(n.x, 1., n.y)), R = reflect(ray, N);
        float F = .30 + .70*pow(1. - max(0., -dot(ray, N)), 3.);
        vec3 sky = vec3(.955,.925,.885);
        if (R.z < -.02) { vec3 W = P + R*((Z - P.z)/R.z); sky = mix(sky, wall(W.xy), smoothstep(9., 2., W.y)); }
        vec3 body = mix(vec3(.735,.755,.690), vec3(.845,.830,.775), smoothstep(5., -4., P.z));
        body *= 1. - shadow(vec2(P.x, P.z*.8 + 1.), 3.) * .16;
        c = mix(body, sky, F);
        vec4 m = texture(mirror, vec2(q.x, q.y)*.5 + .5 + n*vec2(1.3, 2.2)*mix(.5, 1., far));
        c = mix(c, m.rgb/max(m.a, .001)*vec3(.97,.955,.93), m.a * mix(.42, .8, F));
        float glint = pow(max(0., dot(R, normalize(SUN))), 160.); c += glint*.5;
        c *= 1. - .30*exp(-dot(P.xz, P.xz)*1.5);
        c *= 1. - .10*exp(-(P.z - Z)*2.4);
      }
      c += (hash(gl_FragCoord.xy) - .5) * grain;
      o = vec4(c, 1.);
    }`;

  /* Every petal, stamen and leaf is the same small sheet of points, bent in here. */
  const PETAL_V = HEAD + `
    layout(location=0) in vec2 uv; layout(location=1) in vec4 A; layout(location=2) in vec4 B; layout(location=3) in vec4 C;
    uniform mat4 vp; uniform float open, t, flip, spin;
    out vec2 v; out vec3 n; out vec3 w; out vec2 kind; out float inner;
    /* A: turn, length, half width, order (0 = outermost ring, opens first)
       B: lean when open, curl when open, start height, random
       C: kind (0 petal, 1 stamen, 2 the seed pod in the middle), tint, base radius, - */
    vec3 at(vec2 p, float o) {
      if (C.x > 1.5) {
        float th = p.x*3.14159, k = min(1., p.y/.6), top = max(0., p.y - .6)/.4, r = mix(.05, .150, sqrt(k))*(1. - top);
        return vec3(cos(th)*r, mix(.14, .40, k) + .018*sin(min(1., top*3.)*1.57), sin(th)*r);
      }
      float y = p.y, L = A.y, r3 = B.w;
      float a0 = .60, b0 = -1.17;
      float a = mix(a0, B.x + (r3 - .5)*.16 + sin(t*.7 + r3*20.)*.014, o), b = mix(b0, B.y + (r3 - .5)*.2, o);
      float s = L * mix(.96 + .22*A.w*A.w, .90 + .16*fract(r3*7.3), o);
      float r = s*(cos(a) - cos(a + b*y))/b, h = s*(sin(a + b*y) - sin(a))/b;
      float ang = a + b*y;
      vec2 inn = vec2(-cos(ang), sin(ang));
      float width = C.x > .5 ? A.z*(1. - .55*y) : A.z * pow(y + .012, .60) * pow(1. - y, .90) * 2.76 * mix(.86, 1., o);
      float rho = mix(max(r, .09) + .055 + .012*(3. - A.w*3.), .62 + .5*y, smoothstep(0., .8, o));
      float psi = p.x*width/rho;
      float side = rho*sin(psi), cup = rho*(1. - cos(psi));
      vec2 q = vec2(C.z + (1. - A.w)*.028*(1. - o) + r, B.z + h) + inn*cup;
      /* a pinched crease down the middle and a tip that turns back a little */
      q -= inn * (.030*(1. - smoothstep(0., .22, abs(p.x)))*y*step(C.x, .5) + .035*pow(y, 6.)*o);
      return vec3(q.x, q.y, side);
    }
    void main() {
      float st = mix(.0, .40, A.w), o = smoothstep(st, st + .60, open);
      if (C.x > .5) o = smoothstep(.35, 1., open);
      vec3 p = at(uv, o), dx = at(uv + vec2(.02, 0.), o) - at(uv - vec2(.02, 0.), o), dy = at(vec2(uv.x, min(1., uv.y + .02)), o) - at(vec2(uv.x, max(0., uv.y - .02)), o);
      vec3 N = normalize(cross(dy, dx) + vec3(1e-6));
      float turn = A.x + spin + (B.w - .5)*.14*o, c = cos(turn), s = sin(turn);
      mat2 R = mat2(c, s, -s, c);
      vec2 g = R*p.xz, gn = R*N.xz;
      w = vec3(g.x, p.y, g.y); n = vec3(gn.x, N.y, gn.y);
      v = uv; kind = vec2(C.x, C.y); inner = A.w;
      gl_Position = vp * vec4(w.x, w.y*flip, w.z, 1.);
    }`;
  const PETAL_F = HEAD + COMMON + `
    in vec2 v; in vec3 n; in vec3 w; in vec2 kind; in float inner; out vec4 o; uniform vec3 eye; uniform float flip, open;
    void main() {
      if (w.y < -.02) discard;
      vec3 N = normalize(n), V = normalize(eye - w), L = normalize(SUN);
      if (dot(N, V) < 0.) N = -N;
      float lit = dot(N, L), wrap = clamp(lit*.55 + .45, 0., 1.), through = clamp(-lit*.8 + .15, 0., 1.);
      vec3 c;
      if (kind.x > 1.5) {
        vec2 g = vec2(atan(w.x, w.z)*2.2, length(w.xz)*46.); float dots = smoothstep(.62, .9, sin(g.x*3.)*sin(g.y)) * step(.62, v.y);
        c = mix(vec3(.80,.78,.50), vec3(.93,.90,.62), smoothstep(.5, .7, v.y)); c = mix(c, vec3(.62,.60,.34), dots*.7) * (.55 + .6*wrap);
      } else if (kind.x > .5) {
        c = mix(vec3(.90,.72,.36), vec3(1.,.90,.62), v.y) * (.55 + .6*wrap);
      } else {
        float tip = pow(v.y, 1.5), edge = pow(abs(v.x), 3.);
        vec3 base = mix(vec3(1.,.980,.958), vec3(.957,.722,.690), clamp(tip*.72 + edge*.16 + kind.y*.16, 0., 1.));
        base = mix(base, vec3(.985,.955,.850), smoothstep(.26, 0., v.y)*.7);
        float veins = pow(.5 + .5*sin(v.x*38. + sin(v.y*5. + v.x*3.)*1.2), 6.) * smoothstep(.02, .3, v.y) * smoothstep(1., .7, v.y);
        base *= 1. - veins*.045;
        float ao = smoothstep(-.12, .52 - .12*inner, v.y);
        base *= mix(vec3(.86,.68,.635), vec3(1.), mix(ao, 1., .14));
        c = base*(.60 + .52*wrap) + base*vec3(1.,.80,.72)*through*.40;
        float rim = pow(1. - abs(dot(N, V)), 3.);
        c += rim*vec3(1.,.96,.93)*.20;
        c += pow(max(0., dot(reflect(-L, N), V)), 22.)*.10;
      }
      c *= 1. - shadow(vec2(w.x - w.z*.3, w.y + 1.1), 3.4)*.16;
      c *= mix(1., smoothstep(-.35, .55, w.y), .30);
      o = vec4(c, 1.);
    }`;

  const PAD_V = HEAD + `
    layout(location=0) in vec2 uv; layout(location=1) in vec4 A; layout(location=2) in vec4 B; uniform mat4 vp; uniform float t; out vec2 v; out vec3 w; out float hue; out float cut;
    /* A: x, z, radius, turn   B: notch, hue, lift, random */
    void main() {
      float gap = B.x, th = mix(gap, 6.2832 - gap, uv.x) + A.w, r = uv.y*A.z * (1. + .025*sin(uv.x*19. + B.w*9.) * uv.y);
      float rim = pow(uv.y, 9.);
      w = vec3(A.x + cos(th)*r, .012 + B.z + rim*A.z*(.05 + .035*sin(uv.x*13. + B.w*6.)) + sin(t*.6 + B.w*6. + r*2.)*.006, A.y + sin(th)*r);
      v = uv; hue = B.y; cut = gap; gl_Position = vp*vec4(w, 1.);
    }`;
  const PAD_F = HEAD + COMMON + `
    in vec2 v; in vec3 w; in float hue; out vec4 o; uniform vec3 eye;
    void main() {
      float k = v.x*21., line = abs(fract(k) - .5)*2., wide = fwidth(k)*1.4;
      float vein = smoothstep(1. - .10 - wide, 1. - .02, line) * smoothstep(1., .55, v.y) * smoothstep(.02, .15, v.y);
      float fine = .5 + .5*sin(v.x*640. + v.y*30.);
      vec3 c = mix(vec3(.440,.500,.380), vec3(.560,.605,.470), hue);
      c = mix(c, vec3(.700,.725,.590), smoothstep(.55, 0., v.y)*.55);
      c = mix(c, vec3(.655,.560,.470), smoothstep(.90, 1., v.y)*.55);
      c += vein*.085 + (fine - .5)*.012;
      vec3 V = normalize(eye - w); float graze = pow(1. - abs(V.y), 4.);
      c = mix(c, vec3(.94,.92,.87), graze*.42);
      c *= 1.10 - shadow(vec2(w.x, w.z*.8 + 1.), 3.)*.42;
      c *= 1. - .46*exp(-dot(w.xz, w.xz)*2.3);
      o = vec4(c, 1.);
    }`;

  /* Leaves of the branch that hangs in from the top corner. */
  const SPRIG_V = HEAD + `
    layout(location=0) in vec2 uv; layout(location=1) in vec4 A; layout(location=2) in vec4 B; uniform float t, asp; uniform vec3 place; out vec2 v; out float d;
    /* Placed in screen space: A: x, y, angle, length   B: half width, bend, depth, random */
    void main() {
      float y = uv.y, wd = B.x*pow(y + .004, .62)*pow(1. - y, .85)*2.35;
      float a = A.z + B.y*y + sin(t*.55 + B.w*7.)*.035;
      vec2 dir = vec2(cos(a), sin(a)), nor = vec2(-dir.y, dir.x);
      vec2 p = A.xy + vec2(sin(t*.4 + A.x*2.), cos(t*.33 + A.x*2.))*.012*(1.2 - A.x) + dir*A.w*y + nor*uv.x*wd;
      gl_Position = vec4((p*place.z + vec2(asp, 1.))/vec2(asp, 1.) + place.xy, 0., 1.); v = uv; d = B.z;
    }`;
  const SPRIG_F = HEAD + `
    in vec2 v; in float d; out vec4 o; uniform float show;
    void main() {
      float mid = smoothstep(.10, .0, abs(v.x)), side = v.x > 0. ? 1. : .86;
      float rib = pow(.5 + .5*cos((v.y*1.4 - abs(v.x)*.35)*60.), 8.);
      vec3 c = mix(vec3(.330,.395,.285), vec3(.520,.570,.420), v.y*.6 + .25*side) * side;
      c += mid*.10 + rib*.025; c = mix(c, vec3(.80,.78,.70), d);
      float edge = smoothstep(1., .93, abs(v.x));
      o = vec4(c, 1.)*edge*show;
    }`;

  window.LotusPond = function (canvas) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) return null;

    function program(vs, fs) {
      const p = gl.createProgram();
      for (const [kind, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(kind);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        gl.attachShader(p, s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
      const u = {};
      for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
        const name = gl.getActiveUniform(p, i).name;
        u[name.replace('[0]', '')] = gl.getUniformLocation(p, name);
      }
      return { p, u };
    }

    let P;
    try {
      P = { back: program(BACK_V, BACK_F), petal: program(PETAL_V, PETAL_F), pad: program(PAD_V, PAD_F), sprig: program(SPRIG_V, SPRIG_F) };
    } catch (e) {
      console.warn('Lotus pond:', e.message);
      return null;
    }

    /* A sheet of (u, v) points, u across -lo..1 and v along 0..1, plus one row of numbers per copy. */
    function sheet(nu, nv, lo, copies, parts) {
      const pts = [], idx = [];
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pts.push(lo + ((1 - lo) * i) / nu, j / nv);
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(copies.flat()), gl.STATIC_DRAW);
      for (let k = 0; k < parts; k++) {
        gl.enableVertexAttribArray(k + 1);
        gl.vertexAttribPointer(k + 1, 4, gl.FLOAT, false, parts * 16, k * 16);
        gl.vertexAttribDivisor(k + 1, 1);
      }
      gl.bindVertexArray(null);
      return { vao, n: idx.length, copies: copies.length };
    }
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const TAU = Math.PI * 2;

    /* The flower: four rings of petals, then a ring of gold stamens. */
    const petals = [];
    [
      { n: 8, L: 1.16, W: 0.36, lean: 1.40, curl: -0.42, order: 0, tint: 0.75 },
      { n: 8, L: 1.24, W: 0.40, lean: 1.10, curl: -0.40, order: 0.33, tint: 0.45 },
      { n: 7, L: 1.22, W: 0.39, lean: 0.80, curl: -0.42, order: 0.66, tint: 0.2 },
      { n: 5, L: 1.24, W: 0.37, lean: 0.50, curl: -0.44, order: 1, tint: 0.05 },
    ].forEach((r, k) => {
      for (let i = 0; i < r.n; i++) petals.push([(i / r.n) * TAU + k * 0.41, r.L, r.W, r.order, r.lean, r.curl, 0.1 + k * 0.012, rnd(), 0, r.tint + (rnd() - 0.5) * 0.25, 0.05, 0]);
    });
    for (let i = 0; i < 64; i++) petals.push([(i / 64) * TAU * 3 + rnd() * 0.3, 0.30 + rnd() * 0.12, 0.013, 1, 0.35 + rnd() * 0.55, -0.55, 0.14, rnd(), 1, 0, 0.05 + rnd() * 0.05, 0]);
    petals.push([0, 1, 1, 1, 0.5, -0.5, 0, 0.5, 2, 0, 0, 0]);
    const flower = sheet(10, 16, -1, petals, 3);

    const pads = sheet(84, 10, 0, [
      [0.18, 0.12, 0.98, 2.2, 0.16, 0.5, 0, 0.3],
      [1.75, -0.75, 0.86, 0.6, 0.18, 0.7, 0, 0.7],
      [-1.62, 0.55, 0.62, 3.9, 0.15, 0.2, 0, 0.1],
      [2.35, 1.0, 0.5, 5.1, 0.2, 0.9, 0, 0.9],
      [4.9, -3.0, 0.9, 1.4, 0.14, 0.6, 0, 0.5],
      [1.5, -3.1, 0.6, 4.4, 0.17, 0.8, 0, 0.2],
      [3.6, -1.9, 0.75, 2.9, 0.16, 0.4, 0, 0.6],
    ], 2);

    /* A branch from the top right corner: a curved stem (thin leaves end to end) with leaves on both sides. */
    const sprigs = [];
    (function grow(x, y, a, step, n, L) {
      for (let i = 0; i < n; i++) {
        const k = 1 - (0.42 * i) / n;
        sprigs.push([x, y, a, step * 1.25, 0.0055 * k, 0, 0.05, 0.5]);
        if (i > 0) {
          const s = i % 2 ? 1 : -1;
          sprigs.push([x, y, a + s * (0.55 + rnd() * 0.4), L * k * (0.85 + rnd() * 0.3), L * 0.155 * k, -s * (0.2 + rnd() * 0.35), rnd() * 0.12, rnd()]);
          if (rnd() > 0.35) sprigs.push([x + Math.cos(a) * step * 0.5, y + Math.sin(a) * step * 0.5, a - s * (0.5 + rnd() * 0.5), L * k * (0.65 + rnd() * 0.3), L * 0.14 * k, s * (0.2 + rnd() * 0.3), rnd() * 0.16, rnd()]);
        }
        x += Math.cos(a) * step; y += Math.sin(a) * step; a += 0.045 - rnd() * 0.03;
      }
      sprigs.push([x, y, a, L * 0.6, L * 0.09, 0.2, 0.05, 0.4]);
    })(0.05, 0.03, 3.62, 0.135, 8, 0.27);
    const sprig = sheet(4, 10, -1, sprigs, 2);

    /* Leaf shadow picture; plain wall until it has loaded. */
    const leaf = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, leaf);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]));
    const img = new Image();
    let ready = false;
    img.onload = function () {
      gl.bindTexture(gl.TEXTURE_2D, leaf);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
      ready = true;
      if (api.onready) api.onready();
    };
    img.onerror = function () { ready = true; if (api.onready) api.onready(); };
    img.src = 'assets/leaf-shadow.webp';

    /* The flower upside down, at half size, for the water to reflect. */
    const mirror = gl.createTexture(), depth = gl.createRenderbuffer(), fbo = gl.createFramebuffer();
    let mw = 0, mh = 0;
    function sizeMirror(w, h) {
      if (w === mw && h === mh) return;
      mw = w; mh = h;
      gl.bindTexture(gl.TEXTURE_2D, mirror);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, mirror, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    /* Ripples: x, z, start time, strength. */
    const rip = new Float32Array(32);
    let ripAt = 0, now = 0, lastTouch = null, nextDrop = 2.2;
    function ripple(x, z, amp) {
      rip.set([x, z, now, amp], ripAt * 4);
      ripAt = (ripAt + 1) % 8;
    }

    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const smooth = (x) => x * x * (3 - 2 * x);

    let want = 0, pos = 0, drift = [0, 0], driftWant = [0, 0], cam = null;
    function shotAt(n, tall) {
      const S = tall ? TALL : WIDE, i = Math.max(0, Math.min(S.length - 1, Math.floor(n))), j = Math.min(S.length - 1, i + 1), f = smooth(Math.max(0, Math.min(1, n - i))), o = {};
      for (const k in S[i]) o[k] = S[i][k] + (S[j][k] - S[i][k]) * f;
      return o;
    }
    function aim(w, h) {
      const asp = w / h, s = shotAt(pos, asp < 0.86), el = s.el + drift[1] * 0.05, az = s.az + drift[0] * 0.09;
      /* The camera only sways a little sideways: the wall must stay behind the flower. The flower turns instead. */
      const swing = Math.sin(az * 0.9) * 0.12 + drift[0] * 0.05;
      const target = [0, s.ty * Math.cos(el), 0];
      const eye = [Math.sin(swing) * Math.cos(el) * s.d, target[1] + Math.sin(el) * s.d, Math.cos(swing) * Math.cos(el) * s.d];
      const fwd = norm(sub(target, eye)), right = norm(cross(fwd, [0, 1, 0])), up = cross(right, fwd);
      const f = 1 / Math.tan(0.36), P0 = f / asp, P5 = f, near = 0.3, farr = 60;
      const A = (farr + near) / (near - farr), B = (2 * farr * near) / (near - farr);
      const V = [right[0], up[0], -fwd[0], right[1], up[1], -fwd[1], right[2], up[2], -fwd[2]], T = [-dot(right, eye), -dot(up, eye), dot(fwd, eye)];
      const m = new Float32Array(16);
      for (let c = 0; c < 4; c++) {
        const x = c < 3 ? V[c * 3] : T[0], y = c < 3 ? V[c * 3 + 1] : T[1], z = c < 3 ? V[c * 3 + 2] : T[2], one = c < 3 ? 0 : 1;
        m[c * 4] = P0 * x - s.x * z; m[c * 4 + 1] = P5 * y - s.y * z; m[c * 4 + 2] = A * z + B * one; m[c * 4 + 3] = -z;
      }
      cam = { eye, right, up, fwd, m, lens: [1 / P0, 1 / P5, s.x, s.y], open: s.open, asp, turn: az };
    }
    /* Where a point on the screen (-1..1) lands on the water. */
    function onWater(x, y) {
      if (!cam) return null;
      const a = (x - cam.lens[2]) * cam.lens[0], b = (y - cam.lens[3]) * cam.lens[1];
      const d = [0, 1, 2].map((i) => cam.fwd[i] + cam.right[i] * a + cam.up[i] * b);
      if (d[1] > -0.02) return null;
      const k = -cam.eye[1] / d[1], p = [cam.eye[0] + d[0] * k, cam.eye[2] + d[2] * k];
      return p[1] < -5 || k > 25 ? null : p;
    }

    function light(prog) {
      gl.useProgram(prog.p);
      gl.uniform1f(prog.u.t, now);
      if (prog.u.leaf) gl.uniform1i(prog.u.leaf, 0);
    }
    function petalsPass(flip) {
      const { u } = P.petal;
      light(P.petal);
      gl.uniformMatrix4fv(u.vp, false, cam.m);
      gl.uniform1f(u.open, cam.open);
      gl.uniform1f(u.spin, cam.turn);
      gl.uniform1f(u.flip, flip);
      gl.uniform3fv(u.eye, [cam.eye[0], cam.eye[1] * flip, cam.eye[2]]);
      gl.bindVertexArray(flower.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, flower.n, gl.UNSIGNED_SHORT, 0, flower.copies);
    }

    const api = {
      onready: null,
      get ready() { return ready; },
      get settled() { return Math.abs(want - pos) < 0.002; },
      get lost() { return gl.isContextLost(); },
      go(n, jump) { want = n; if (jump) pos = n; },
      lean(x, y) { driftWant = [x, y]; },
      touch(x, y) {
        const p = onWater(x, y);
        if (!p) return;
        if (lastTouch && Math.hypot(p[0] - lastTouch[0], p[1] - lastTouch[1]) < 0.45 && now - lastTouch[2] < 0.5) return;
        lastTouch = [p[0], p[1], now];
        ripple(p[0], p[1], 0.75);
      },
      draw(time, dt, w, h) {
        now = time;
        const k = 1 - Math.exp(-dt * 5.2);
        pos += (want - pos) * k;
        drift = drift.map((v, i) => v + (driftWant[i] - v) * (1 - Math.exp(-dt * 2.5)));
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        aim(w, h);
        if (now > nextDrop) { nextDrop = now + 4 + rnd() * 3; ripple((rnd() - 0.5) * 3.4, (rnd() - 0.3) * 2.4, 0.5); }

        gl.activeTexture(gl.TEXTURE1);
        sizeMirror(Math.max(2, w >> 1), Math.max(2, h >> 1));
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, leaf);

        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.viewport(0, 0, mw, mh);
        gl.enable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        gl.depthMask(true);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        petalsPass(-1);

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, w, h);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.disable(gl.DEPTH_TEST);
        light(P.back);
        const b = P.back.u;
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, mirror);
        gl.uniform1i(b.mirror, 1);
        gl.activeTexture(gl.TEXTURE0);
        gl.uniform3fv(b.eye, cam.eye); gl.uniform3fv(b.right, cam.right); gl.uniform3fv(b.up, cam.up); gl.uniform3fv(b.fwd, cam.fwd);
        gl.uniform4fv(b.lens, cam.lens); gl.uniform4fv(b.rip, rip); gl.uniform1f(b.grain, 0.014);
        gl.bindVertexArray(null);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        gl.enable(gl.DEPTH_TEST);
        light(P.pad);
        gl.uniformMatrix4fv(P.pad.u.vp, false, cam.m);
        gl.uniform3fv(P.pad.u.eye, cam.eye);
        gl.bindVertexArray(pads.vao);
        gl.drawElementsInstanced(gl.TRIANGLES, pads.n, gl.UNSIGNED_SHORT, 0, pads.copies);
        petalsPass(1);

        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        const top = Math.max(0, 1 - Math.abs(pos - 0) / 0.9), end = Math.max(0, 1 - Math.abs(pos - 8) / 0.9), show = Math.min(1, Math.max(top, end));
        if (show > 0.01) {
          const { u } = P.sprig;
          light(P.sprig);
          gl.uniform1f(u.asp, cam.asp);
          gl.uniform1f(u.show, smooth(show));
          const small = cam.asp < 0.86;
          gl.uniform3fv(u.place, [0.05 + (1 - smooth(show)) * 0.25, 0.09 + (1 - smooth(show)) * 0.2, small ? 0.5 : 1.06]);
          gl.bindVertexArray(sprig.vao);
          gl.drawElementsInstanced(gl.TRIANGLES, sprig.n, gl.UNSIGNED_SHORT, 0, sprig.copies);
        }
        gl.bindVertexArray(null);
      },
    };
    return api;
  };
})();
