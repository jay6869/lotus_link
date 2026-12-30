/* The pond: a sunlit wall, still water and one lotus that opens as you scroll.
   Drawn live with WebGL2 and no libraries. main.js calls:
     const pond = LotusPond(canvas)   null when the browser can't draw it (the page then shows a still picture)
     pond.go(n)                       where the story is: 0 = top of the page, 1 = first step, and so on (see WIDE)
     pond.touch(x, y)                 a ripple under the pointer
     pond.ring()                      three rings that go out from the flower
     pond.door = {...}                a plain wall with a round window in it, for the way in (see DOOR_F and main.js)
     pond.draw(seconds)               one frame */
(function () {
  'use strict';

  /* The flower's own way through the story, one entry per step: how far it has opened and how far it has turned.
     The light on it was worked out along this way (scripts/lotus-bake), so the flower never leaves it. */
  const BLOOM = [
    { open: 0.36, az: -0.5 }, { open: 0.52, az: -0.1 }, { open: 0.7, az: 0.35 }, { open: 0.86, az: 0.8 }, { open: 1, az: 1.25 },
    { open: 1, az: 1.9 }, { open: 1, az: 2.5 }, { open: 0.94, az: 3.0 }, { open: 1, az: 3.4 },
  ];
  /* One camera shot per part of the page. The pond glides between them.
     at: where the flower is on its way, el/d: how high and how far away the camera stands, ty: the height it looks at,
     x/y: where the flower sits on screen (-1..1). The second set is for tall phone screens.
     The doctor's part has two shots: the flower has closed again, and opens while the numbers go by. The pharmacies' part has two
     as well: the camera rises until the leaves lie around the flower. */
  const WIDE = [
    /* hero    */ { at: 0, el: 0.12, d: 4.3, ty: 0.62, x: 0.42, y: -0.10 },
    /* ask     */ { at: 1, el: 0.2, d: 4.7, ty: 0.55, x: 0.16, y: -0.16 },
    /* answer  */ { at: 2, el: 0.3, d: 4.6, ty: 0.5, x: 0.16, y: -0.14 },
    /* choose  */ { at: 3, el: 0.42, d: 4.5, ty: 0.46, x: 0.16, y: -0.1 },
    /* close   */ { at: 4, el: 0.3, d: 4.7, ty: 0.5, x: 0.16, y: -0.14 },
    /* doctor  */ { at: 0.4, el: 0.14, d: 4.6, ty: 0.6, x: 0.16, y: -0.16 },
    /*         */ { at: 4, el: 0.24, d: 4.6, ty: 0.52, x: 0.16, y: -0.14 },
    /* pharmacy*/ { at: 4.2, el: 0.5, d: 5.5, ty: 0.42, x: 0.1, y: -0.06 },
    /*         */ { at: 4.6, el: 0.78, d: 6.3, ty: 0.36, x: 0.1, y: 0 },
    /* checks  */ { at: 5, el: 1.18, d: 4.9, ty: 0.3, x: 0, y: 0 },
    /* words   */ { at: 6, el: 0.1, d: 6.6, ty: 1.0, x: 0, y: -0.62 },
    /* carers  */ { at: 7, el: 0.17, d: 5.0, ty: 0.6, x: -0.44, y: -0.12 },
    /* end     */ { at: 8, el: 0.08, d: 8.2, ty: 1.0, x: -0.62, y: -0.52 },
  ];
  const TALL = [
    { at: 0, el: 0.15, d: 7.0, ty: 0.6, x: 0.06, y: -0.42 },
    { at: 1, el: 0.22, d: 7.0, ty: 0.55, x: 0, y: -0.02 },
    { at: 2, el: 0.32, d: 6.9, ty: 0.5, x: 0, y: 0 },
    { at: 3, el: 0.44, d: 6.8, ty: 0.46, x: 0, y: 0 },
    { at: 4, el: 0.32, d: 7.0, ty: 0.5, x: 0, y: 0 },
    { at: 0.4, el: 0.17, d: 7.4, ty: 0.6, x: 0, y: -0.06 },
    { at: 4, el: 0.28, d: 7.0, ty: 0.5, x: 0, y: 0 },
    { at: 4.2, el: 0.5, d: 7.8, ty: 0.42, x: 0, y: 0.02 },
    { at: 4.6, el: 0.8, d: 9.4, ty: 0.36, x: 0, y: 0.04 },
    { at: 5, el: 1.18, d: 8.6, ty: 0.3, x: 0, y: 0.06 },
    { at: 6, el: 0.12, d: 9.0, ty: 1.0, x: 0, y: -0.66 },
    { at: 7, el: 0.2, d: 7.6, ty: 0.6, x: 0, y: -0.44 },
    { at: 8, el: 0.08, d: 10, ty: 1.0, x: -0.5, y: -0.72 },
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
  /* Light worked out beforehand by scripts/lotus-bake (see its README). Depth in both is the place in the story.
     floorMap, seen from above: r = open sky, g = sun that gets past the flower. */
  const FLOOR = `
    uniform highp sampler3D floorMap; uniform float stage;
    vec2 under(vec2 p) {
      vec2 a = (p - vec2(-1.7, -2.5))/4.2, e = smoothstep(vec2(0.), vec2(.08), a)*smoothstep(vec2(1.), vec2(.92), a);
      return e.x*e.y > 0. ? mix(vec2(1.), textureLod(floorMap, vec3(a, stage), 0.).rg, e.x*e.y) : vec2(1.);
    }`;

  const HEAD = '#version 300 es\nprecision highp float;\nprecision highp sampler2D;\n';

  const BACK_V = HEAD + `out vec2 q; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); q = p*2. - 1.; gl_Position = vec4(q, 1., 1.); }`;
  const BACK_F = HEAD + COMMON + FLOOR + `
    in vec2 q; out vec4 o;
    uniform vec3 eye, right, up, fwd; uniform vec4 lens; /* 1/P0, 1/P5, shift x, shift y */
    uniform sampler2D mirror; uniform vec4 rip[8]; uniform vec4 pads[7]; /* x, z, radius of each leaf, and where its notch points */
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
        c = mix(body, sky, F);
        /* The reflection: crisp where the flower meets the water, softer the further down it goes. */
        vec2 at = q*.5 + .5 + n*vec2(1.3, 2.2)*mix(.5, 1., far);
        vec4 m = textureLod(mirror, at, 4.);
        if (m.a > .002) {
          float blur = .2 + 2.2*smoothstep(.2, 3.2, length(P.xz - eye.xz*.04)); vec2 px = exp2(blur)*.75/vec2(textureSize(mirror, 0));
          m = .25*(textureLod(mirror, at + px*vec2(.38, .92), blur) + textureLod(mirror, at + px*vec2(-.92, .38), blur) + textureLod(mirror, at + px*vec2(-.38, -.92), blur) + textureLod(mirror, at + px*vec2(.92, -.38), blur));
        }
        c = mix(c, m.rgb/max(m.a, .001)*vec3(.97,.955,.93), m.a * mix(.42, .8, F));
        float glint = pow(max(0., dot(R, normalize(SUN))), 160.); c += glint*.5;
        vec2 u = under(P.xz); c *= mix(.62, 1., u.x)*mix(vec3(.80,.82,.83), vec3(1.), u.y);
        /* the dark line where each leaf lies on the water */
        float dim = 0.;
        for (int i = 0; i < 7; i++) {
          vec2 d = P.xz - pads[i].xy - vec2(.040, .030)*pads[i].z; float r = length(d), k = smoothstep(pads[i].z*1.06, pads[i].z*.95, r);
          if (k > 0.) dim = max(dim, k*smoothstep(.998, .978, dot(d, vec2(cos(pads[i].w), sin(pads[i].w)))/max(r, .001)));
        }
        c *= 1. - dim*vec3(.36,.345,.35);
        c *= 1. - .10*exp(-(P.z - Z)*2.4);
      }
      o = vec4(c, 1.);
    }`;
  /* The wall and the water are soft, so they are drawn at under half size and enlarged here, with a little grain against banding. */
  const COPY_F = HEAD + `
    in vec2 q; out vec4 o; uniform sampler2D pic;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() { o = vec4(texture(pic, q*.5 + .5).rgb + (hash(gl_FragCoord.xy) - .5)*.014, 1.); }`;

  /* Every petal and stamen is the same small sheet of points, bent in here. */
  const BEND = `
    layout(location=0) in vec2 uv; layout(location=1) in vec4 A; layout(location=2) in vec4 B; layout(location=3) in vec4 C;
    uniform mat4 vp; uniform float open, spin;
    /* A: turn, length, half width, order (0 = outermost ring, opens first)
       B: lean when open, curl when open, start height, random
       C: kind (0 and below: a petal and its number, 1 stamen, 2 the seed pod in the middle), tint (below 0: a green sepal), base radius, shape (0..1) */
    vec3 at(vec2 p, float o) {
      if (C.x > 1.5) {
        /* a small horn: a foot that closes the gap between the petals, narrow where the gold threads grow, flat on top */
        float th = p.x*3.14159, k = min(1., p.y/.6), top = max(0., p.y - .6)/.4, foot = max(0., 1. - k*5.), r = mix(.046, .138, pow(k, 1.4))*(1. - top) + .07*o*foot*foot;
        return vec3(cos(th)*r, mix(.12, .40, k) + .012*sin(min(1., top*3.)*1.57), sin(th)*r);
      }
      float y = p.y, L = A.y, r3 = B.w, r4 = C.w, r5 = fract(C.w*7.31), petal = step(C.x, .5);
      if (C.x > .5) {
        /* a stamen: a thin stalk, a fat gold anther and a pale tip, rolled into a tube. Closed, it lies along the pod. */
        float a = mix(.42, B.x, o), b = mix(-.05, B.y, o), ang = a + b*y, th = p.x*3.14159;
        float fat = A.z*mix(.36, 1., smoothstep(.44, .54, y))*mix(1., .74, smoothstep(.86, .92, y))*sqrt(max(0., 1. - pow(max(0., y - .93)/.07, 2.)));
        vec2 q = vec2(mix(.05, C.z, o) + L*(cos(a) - cos(ang))/b, B.z + L*(sin(ang) - sin(a))/b) + vec2(-cos(ang), sin(ang))*cos(th)*fat;
        return vec3(q, sin(th)*fat + (r3 - .5)*.024*y*y);
      }
      float a0 = .60, b0 = -1.17;
      float a = mix(a0, B.x + (r3 - .5)*.05 + sin(t*.7 + r3*20.)*.014, o), b = mix(b0, B.y + (r3 - .5)*.12, o);
      float s = L * mix(.96 + .22*A.w*A.w, (.93 + .12*fract(r3*7.3))*(1. - .09*A.w), o);
      float r = s*(cos(a) - cos(a + b*y))/b, h = s*(sin(a + b*y) - sin(a))/b;
      float ang = a + b*y;
      vec2 inn = vec2(-cos(ang), sin(ang));
      /* No two outlines alike: where the petal is widest, and how round its tip is. */
      float e1 = mix(.60, .86, r4), e2 = mix(mix(.86, .74, o), mix(.80, .58, o), r5), peak = e1/(e1 + e2);
      float width = A.z * pow(y + .003, e1) * pow(1. - y, e2) / (pow(peak, e1)*pow(1. - peak, e2)) * mix(.86, 1.02, o);
      /* edges that are a little uneven, differently on each side */
      float left = sin(y*13. + r3*40.) + .8*sin(y*27. + r4*61.), right = sin(y*12. + r4*47.) + .8*sin(y*25. + r3*71.);
      width *= 1. + .016*petal*smoothstep(.1, .4, y)*mix(left, right, p.x*.5 + .5);
      float rho = mix(max(r, .09) + .055 + .055*(3. - A.w*3.), mix(.50, .40, A.w) + .42*y, smoothstep(0., .8, o));
      float psi = p.x*width/rho;
      float side = rho*sin(psi), cup = rho*(1. - cos(psi)), x2 = p.x*p.x, full = width/A.z;
      vec2 q = vec2(C.z + mix((1. - A.w)*.16, A.w*.05, o) + r, B.z + h) + inn*cup; /* the middle ones make room for the gold threads */
      /* a shallow fold down the middle, edges that wave a little, and a tip that turns back */
      q -= inn * petal * (.014*exp(-x2*14.)*y*(1. - y*y) + .034*pow(y, 5.)*o*(.4 + r5));
      q += inn * petal * o * full * x2 * y * (.022*sin(y*8. + r4*30. + p.x*1.6) + .007*sin(y*15. - r5*20.));
      side += petal * o * ((r5 - .5)*.20*y*y + .010*full*p.x*sin(y*11. + r3*17.));
      /* soft creases */
      q += inn * petal * full * smoothstep(.03, .3, y) * mix(.0045, .008, o) * (sin(p.x*3.1 + y*5.3 + r3*50.) + .8*sin(y*9.1 - p.x*4.3 + r4*37.));
      return vec3(q.x, q.y, side);
    }
    float opened() {
      float st = mix(.0, .40, A.w);
      return C.x > .5 ? smoothstep(.35, 1., open) : smoothstep(st, st + .60, open);
    }
    mat2 turned(float o) {
      float turn = A.x + spin + (B.w - .5)*.14*o, c = cos(turn), s = sin(turn);
      return mat2(c, s, -s, c);
    }`;
  const PETAL_V = HEAD + COMMON + BEND + `
    uniform float flip;
    out vec2 v; out vec3 n; out vec3 w; out vec3 gu; out vec2 kind; out float dapple; flat out float slot;
    void main() {
      float o = opened(), up = uv.y > .5 ? -.02 : .02;
      vec3 p = at(uv, o), dx = at(uv + vec2(.02, 0.), o) - p, dy = (at(vec2(uv.x, uv.y + up), o) - p)*sign(up);
      vec3 N = normalize(cross(dy, dx) + vec3(1e-6));
      mat2 R = turned(o);
      vec2 g = R*p.xz, gn = R*N.xz;
      /* How far the painted slopes tilt the surface: steeper where the sheet is narrow. */
      vec3 U = dx*100.; U /= max(dot(U, U), .02);
      gu = vec3(R*U.xz, U.y).xzy;
      w = vec3(g.x, p.y, g.y); n = vec3(gn.x, N.y, gn.y);
      v = uv; kind = vec2(C.x, C.y); slot = -C.x;
      dapple = 1. - shadow(vec2(w.x - w.z*.3, w.y + 1.1), 3.4)*.34; /* soft enough to work out once per point */
      gl_Position = vp * vec4(w.x, w.y*flip, w.z, 1.);
    }`;
  const PETAL_F = HEAD + COMMON + `
    precision highp sampler2DArray;
    in vec2 v; in vec3 n; in vec3 w; in vec3 gu; in vec2 kind; in float dapple; flat in float slot; out vec4 o; uniform vec3 eye; uniform float stage, spin;
    /* bake: r and g = open sky seen by the outside and the inside of a petal, b = sun that gets past the others.
       skin: two painted petals, lying flat. relief: the slope of their veins and creases, from edge to edge. */
    uniform highp sampler3D bake; uniform sampler2DArray skin, relief; uniform bool fine; /* false in the blurred reflection */
    float hash(vec3 p) { return fract(sin(dot(floor(p), vec3(12.99, 78.23, 37.72)))*43758.5453); }
    void main() {
      vec3 N = normalize(n), V = normalize(eye - w), L = normalize(SUN);
      float side = dot(N, V) < 0. ? -1. : 1.; N *= side;
      vec3 c;
      if (kind.x > 1.5) {
        /* The seed pod: seeds in rings of 1, 6 and 12, each in its own dimple, turning with the flower. */
        vec2 p = mat2(cos(spin), -sin(spin), sin(spin), cos(spin))*w.xz;
        float r = length(p), ring = r < .026 ? 0. : r < .076 ? 6. : 12., d = r, top = step(.62, v.y);
        if (ring > 0.) { float a = 6.2832/ring, th = mod(atan(p.y, p.x) + .3, a) - a*.5, R = ring < 7. ? .052 : .101; d = length(vec2(r*cos(th) - R, r*sin(th))); }
        float seed = smoothstep(.0115, .0088, d), pit = smoothstep(.022, .012, d)*(1. - seed);
        c = mix(vec3(.72,.74,.42), vec3(.86,.87,.50), smoothstep(.3, .7, v.y));
        c = mix(c, c*vec3(.62,.66,.52), pit*top); c = mix(c, vec3(.66,.72,.33)*(1.15 - .5*smoothstep(.004, .002, d)), seed*top);
        c *= .56 + .56*clamp(dot(N, L)*.55 + .45, 0., 1.)*dapple;
      } else if (kind.x > .5) {
        /* Stamens: a pale stalk, grainy gold, a cream tip. The deeper between the petals, the darker. */
        float grain = hash(vec3(v.x*5., v.y*70., kind.y*99.)), lit = clamp(dot(N, L)*.4 + .55, 0., 1.)*dapple;
        c = mix(vec3(.97,.88,.66), mix(vec3(.90,.62,.17), vec3(1.,.80,.34), .30*grain + .35*kind.y + .45*lit), smoothstep(.44, .50, v.y));
        c = mix(c, vec3(1.,.93,.70), smoothstep(.885, .95, v.y));
        c *= mix(vec3(.62,.42,.34), vec3(1.), smoothstep(.10, .72, v.y))*(.70 + .42*lit);
      } else {
        vec3 S = texture(bake, vec3((slot + (v.x*.5 + .5)*(1. - 1./TW) + .5/TW)/PETALS, (v.y*(TH - 1.) + .5)/TH, stage)).rgb;
        float sky = side > 0. ? S.r : S.g, back = side > 0. ? S.g : S.r, sun = S.b*dapple;
        /* One of two painted petals, and every third one the other way round. */
        float which = mod(slot, 2.), way = mod(slot, 3.) < .5 ? -1. : 1.;
        vec2 uv = vec2(v.x*way*.5 + .5, v.y); vec3 base = texture(skin, vec3(uv, which)).rgb;
        if (fine) N = normalize(N - gu*((texture(relief, vec3(uv, which)).r - .5)*way*ACROSS*RIDGE));
        float deep = clamp(kind.y, 0., 1.);
        base *= mix(vec3(1.), vec3(.99,.895,.905), mix(.4, 1., deep)*smoothstep(-.1, .9, v.y));
        if (kind.y < 0.) base = mix(vec3(.500,.620,.350), vec3(.690,.760,.500), smoothstep(.2, 1.2, v.y + v.x*v.x*.3))*(.55 + .45*base.g/max(base.r, .01));
        float thin = smoothstep(.0, .75, v.y) * (.62 + .38*v.x*v.x);
        float lit = dot(N, L), direct = clamp(lit*.90 + .10, 0., 1.)*sun, through = clamp(-lit*.9 + .10, 0., 1.)*sun*thin;
        /* Light that has bounced between petals comes back pinker: the deeper, the warmer. */
        vec3 air = mix(kind.y < 0. ? vec3(.50,.52,.40) : vec3(.80,.46,.48), vec3(1.), sky*(1.5 - .5*sky));
        c = base*air*mix(vec3(.91,.825,.822), vec3(.975,.918,.918), N.y*.5 + .5);
        c += base*direct*vec3(.36,.335,.315);
        c += base*vec3(1.,.70,.68)*(through*.66 + back*(1. - sky)*thin*.16);
        /* Satin: a broad, faint shine and a lighter edge where the petal turns away. */
        float graze = 1. - abs(dot(N, V));
        c += vec3(1.,.965,.94)*(pow(graze, 3.)*.13*sky + pow(max(0., dot(reflect(-L, N), V)), 14.)*.10*sun);
        c += vec3(1.,.95,.92)*smoothstep(.955, 1., abs(v.x))*.05*sky;
      }
      c = mix(c, 1. - exp(-(c - .72)/.28)*.28, step(.72, c)); /* bright petals keep their colour instead of burning out */
      c *= mix(1., smoothstep(-.35, .45, w.y), .22);
      o = vec4(c, 1.);
    }`.replace(/TW/g, '12.').replace(/TH/g, '24.').replace('PETALS', '32.')
    /* what skin.py printed for petal-relief.webp, twice over because grey runs from -0.5 to 0.5; then the height of a ridge */
    .replace('ACROSS', '104.6').replace('RIDGE', '.0064');

  /* Lily pads. The last row of points is folded down, which gives the leaf a thickness. */
  const PAD_AT = `
    /* A: x, z, radius, turn   B: notch, hue, lift, random */
    vec3 leafAt(vec4 A, vec4 B, float th, float k) {
      float r = k*A.z*(1. + .025*sin(th*3.1 + B.w*9.)*k + .009*sin(th*9. + B.w*5.)*k*k), rim = pow(k, 9.);
      vec2 d = vec2(cos(th + A.w), sin(th + A.w))*r, p = d*3.4/A.z;
      float y = .020 + B.z + rim*A.z*(.045 + .035*sin(th*2.1 + B.w*6.));
      y += A.z*k*.011*(sin(p.x*1.3 + p.y*.7 + B.w*20.) + sin(p.y*1.7 - p.x*.6 + B.w*31.)) + sin(t*.6 + B.w*6. + r*2.)*.006;
      return vec3(A.x + d.x, y, A.y + d.y);
    }`;
  const PAD_V = HEAD + COMMON + FLOOR + `
    layout(location=0) in vec2 uv; layout(location=1) in vec4 A; layout(location=2) in vec4 B; uniform mat4 vp; out vec2 v; out vec3 w; out vec3 n; out vec3 gu; out vec3 gv; out vec3 soft; out float hue; out float lip;` + PAD_AT + `
    void main() {
      float k = min(1., uv.y/.992), gap = B.x*(1. - .5*smoothstep(.75, 1., k)), th = mix(gap, 6.2832 - gap, uv.x);
      w = leafAt(A, B, th, k);
      vec3 U = leafAt(A, B, th + .03, max(k, .02)) - leafAt(A, B, th - .03, max(k, .02)), V = leafAt(A, B, th, k + .02) - leafAt(A, B, th, k - .02);
      n = normalize(cross(U, V) + vec3(0., 1e-6, 0.)); if (n.y < 0.) n = -n;
      U *= 1.5708/.06; V *= 25.; gu = U/max(dot(U, U), .01); gv = V/max(dot(V, V), .01);
      lip = step(.996, uv.y); w.y -= lip*.022; w.xz -= (w.xz - A.xy)*lip*.012;
      soft = vec3(under(w.xz), 1. - shadow(vec2(w.x, w.z*.8 + 1.), 3.)*.42); /* sky, sun and leaf shadows: soft enough to work out once per point */
      v = vec2(th/1.5708 + B.w*7., k); hue = B.y; gl_Position = vp*vec4(w, 1.);
    }`;
  const PAD_F = HEAD + `
    precision highp sampler2DArray;
    in vec2 v; in vec3 w; in vec3 n; in vec3 gu; in vec3 gv; in vec3 soft; in float hue; in float lip; out vec4 o; uniform vec3 eye; uniform sampler2D leafSkin; uniform sampler2DArray leafRelief;
    void main() {
      vec3 V = normalize(eye - w), L = normalize(vec3(-.50, .66, .56)), c = texture(leafSkin, v, -.7).rgb; /* a leaf lies flat and is seen from low down: keep it crisp */
      vec2 slope = vec2(texture(leafRelief, vec3(v, 0.), -.7).r, texture(leafRelief, vec3(v, 1.), -.7).r) - .5;
      vec3 N = normalize(normalize(n) - (gu*slope.x*ACROSS + gv*slope.y*ALONG)*RIDGE);
      c = mix(vec3(dot(c, vec3(.3,.6,.1))), c, .84)*mix(vec3(.96,.95,.98), vec3(1.10,1.08,1.08), hue);
      vec2 u = soft.xy; float dapple = soft.z;
      float sun = max(0., dot(N, L))*dapple*mix(.12, 1., u.y);
      vec3 sky = mix(vec3(.50,.47,.42), vec3(1.), u.x)*(.62 + .22*N.y);
      vec3 lit = c*(sky*.93 + sun*vec3(.80,.77,.72));
      /* Wax: a soft shine from the sun, and the pale wall at a low angle. */
      float graze = pow(1. - max(0., dot(N, V)), 4.);
      lit += vec3(1.,.97,.92)*pow(max(0., dot(N, normalize(L + V))), 26.)*.16*dapple*u.y;
      lit = mix(lit, vec3(.88,.87,.81), graze*.26*u.x);
      lit = mix(lit, vec3(.36,.31,.23), lip*.8);
      o = vec4(lit, 1.);
    }`.replace('ACROSS', '168.6').replace('ALONG', '75.2').replace('RIDGE', '.0115');

  /* Water drops on the leaves and the outer petals: small domes with a dark ring where they touch, a bright side away from the sun and a glint. */
  const DROP_V = HEAD + `uniform float t;` + BEND + PAD_AT + `
    layout(location=4) in vec4 D; out vec3 n; out vec3 w; out float ring; out vec4 shade;
    /* D: u and v on the petal (or angle and distance on the leaf), size, 1 on a leaf, 0 on the outside of a petal, -1 on the inside */
    void main() {
      vec3 p, N;
      if (D.w > .5) {
        p = leafAt(A, B, D.x, D.y); vec3 a = leafAt(A, B, D.x + .04, D.y) - p, b = leafAt(A, B, D.x, D.y + .04) - p;
        N = normalize(cross(a, b)); if (N.y < 0.) N = -N;
      } else {
        float o = opened(); vec3 q = at(D.xy, o), a = at(D.xy + vec2(.03, 0.), o) - q, b = at(D.xy + vec2(0., .02), o) - q;
        N = normalize(cross(b, a)); mat2 R = turned(o); p = vec3(R*q.xz, q.y).xzy; N = vec3(R*N.xz, N.y).xzy;
      }
      if (D.w < -.5) N = -N;
      shade = D.w > .5 ? vec4(.03, .05, .02, .36) : vec4(.52, .20, .24, .34);
      vec3 X = normalize(cross(N, vec3(.31, .17, .93))), Y = cross(N, X);
      /* rows: the dome, then a flat ring that becomes its soft shadow */
      float th = uv.x*3.14159, k = min(1., uv.y/.75), out_ = max(0., uv.y - .75)/.25, a = k*1.75;
      vec3 d = (X*cos(th) + Y*sin(th))*sin(a);
      n = normalize(d + N*cos(a)*1.1); ring = out_;
      vec3 sunny = vec3(-.50, .66, .56); vec3 slide = sunny - N*dot(sunny, N);
      w = p + D.z*(d*(1. + out_*.75) + N*(max(0., cos(a) + .18)*.80 + .04) - slide*out_*.55);
      gl_Position = vp*vec4(w, 1.);
    }`;
  const DROP_F = HEAD + `
    in vec3 n; in vec3 w; in float ring; in vec4 shade; out vec4 o; uniform vec3 eye;
    void main() {
      vec3 N = normalize(n), V = normalize(eye - w), L = normalize(vec3(-.50, .66, .56));
      if (ring > .01) { o = vec4(shade.rgb, 1.)*shade.a*pow(1. - ring, 1.6); return; }
      float f = pow(1. - max(0., dot(N, V)), 3.), glint = smoothstep(.985, .996, dot(N, normalize(L + V)));
      float far = smoothstep(.15, .95, dot(N, normalize(vec3(-L.x, .25, -L.z)))), near = smoothstep(.2, .95, dot(N, normalize(vec3(L.x, .5, L.z))));
      vec3 c = vec3(.97,.96,.93); float white = f*.55*smoothstep(-.1, .5, N.y + .25) + far*.34 + glint, dark = near*.09 + f*.16*smoothstep(.45, -.1, N.y);
      o = vec4(c*min(1., white) + shade.rgb*dark, min(1., white + dark));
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

  /* The way in: a plain wall over the whole picture with a round window in it, and the logo's arch as its rim. */
  const DOOR_F = HEAD + `
    out vec4 o; uniform vec4 hole; uniform vec4 look;
    /* hole: middle, half width (in pixels of the canvas), height for each width
       look: how far the light has spread from the middle, half the width of the rim, its strength, the gap in it at the bottom */
    void main() {
      vec2 d = gl_FragCoord.xy - hole.xy; d.y /= hole.w;
      float r = length(d), R = hole.z, wall = smoothstep(-.7, .7, r - R), cover = max(wall, smoothstep(look.x - .5, look.x, r/R));
      /* The wall is thick: its edge, up on the left where the sun is, throws a soft shadow into the window. */
      float deep = look.y*4.5, shade = smoothstep(-deep, deep*.6, length(d - vec2(.55, -.75)*deep) - R)*.42;
      float line = smoothstep(.7, -.7, abs(r - R) - look.y)*smoothstep(-.006, .006, abs(atan(d.x, -d.y)) - look.w)*look.z;
      o = mix(vec4(243., 235., 225., 255.)/255.*cover + vec4(.30, .22, .15, 1.)*shade*(1. - cover), vec4(124., 128., 101., 255.)/255., line);
    }`;

  window.LotusPond = function (canvas) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) return null;

    /* The browser builds these in the background. Asking it too early how that went would stop the page, so finish() asks later. */
    function program(vs, fs) {
      const p = gl.createProgram(), parts = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([kind, src]) => {
        const s = gl.createShader(kind);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        gl.attachShader(p, s);
        return s;
      });
      gl.linkProgram(p);
      return { p, parts, u: {} };
    }
    const P = { back: program(BACK_V, BACK_F), copy: program(BACK_V, COPY_F), petal: program(PETAL_V, PETAL_F), pad: program(PAD_V, PAD_F), drop: program(DROP_V, DROP_F), sprig: program(SPRIG_V, SPRIG_F), door: program(BACK_V, DOOR_F) };
    const parallel = gl.getExtension('KHR_parallel_shader_compile');
    function finish() {
      if (parallel && !Object.values(P).every(({ p }) => gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR))) return setTimeout(finish, 20);
      for (const it of Object.values(P)) {
        if (!gl.getProgramParameter(it.p, gl.LINK_STATUS) && !gl.isContextLost()) {
          console.warn('Lotus pond:', gl.getProgramInfoLog(it.p), ...it.parts.map((s) => gl.getShaderInfoLog(s)));
          if (api.onfail) api.onfail();
          return;
        }
        for (let i = 0, n = gl.getProgramParameter(it.p, gl.ACTIVE_UNIFORMS); i < n; i++) {
          const name = gl.getActiveUniform(it.p, i).name;
          it.u[name.replace('[0]', '')] = gl.getUniformLocation(it.p, name);
        }
      }
      arrived();
    }

    /* A sheet of (u, v) points, u across -lo..1 and v along 0..1, plus one row of numbers per copy.
       tight above 1 moves rows towards the tip, so it can be round. */
    function sheet(nu, nv, lo, copies, parts, tight = 1) {
      const pts = [], idx = [];
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pts.push(lo + ((1 - lo) * i) / nu, 1 - (1 - j / nv) ** tight);
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
      const rows = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, rows);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(copies.flat()), gl.DYNAMIC_DRAW);
      for (let k = 0; k < parts; k++) {
        gl.enableVertexAttribArray(k + 1);
        gl.vertexAttribPointer(k + 1, 4, gl.FLOAT, false, parts * 16, k * 16);
        gl.vertexAttribDivisor(k + 1, 1);
      }
      gl.bindVertexArray(null);
      return { vao, rows, n: idx.length, copies: copies.length };
    }
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const TAU = Math.PI * 2;

    /* The flower: 28 petals in one spiral from the outside in, as a real lotus grows, then gold stamens around the seed pod.
       OWN and SHAPE give each petal its own lean and outline. They were picked by trying many until no petals cut through each other. */
    const OWN = [1, 0.76, 1, 0.38, 0.75, 0.62, 0.39, 0.38, 0.24, 0.38, 0.64, 0.26, 0.39, 0.63, 0.25, 0.66, 0.63, 0.72, 0.99, 0.62, 1, 0.64, 0.96, 0.97, 0.17, 0.73, 0.05, 0.21];
    const SHAPE = [0.86, 0.67, 0.87, 0.99, 0.84, 0.41, 0.27, 0.85, 0.92, 0.54, 0.75, 0.46, 0.37, 0.89, 0.87, 0.04, 0.66, 0.81, 0.82, 1, 0.64, 0.84, 1, 0.3, 0, 0.65, 0.36, 0.54];
    const petals = OWN.map((own, i) => {
      const k = i / (OWN.length - 1), to = (a, b) => a + (b - a) * k;
      return [i * 2.39996, 1.16 + Math.min(0.08, 0.16 * k), to(0.38, 0.29), k, to(1.48, 0.85), -0.42, to(0.1, 0.136), own, -i, Math.max(0, to(0.75, 0) + ((own * 37) % 1 - 0.5) * 0.25), 0.05, SHAPE[i]];
    });
    /* four green sepals under the flower, a little ahead of the petals (order below 0) so that none is caught between them */
    for (let i = 0; i < 4; i++) petals.push([(i / 4) * TAU + 0.55, 0.72, 0.2, -0.15, 1.6, -0.3, 0.075, [0.3, 0.8, 0.15, 0.6][i], -28 - i, -1, 0.07, [0.2, 0.7, 0.45, 0.9][i]]);
    /* The gold threads stand in three rings: the inner one hugs the pod, the outer one leans towards the petals and touches neither. */
    const middle = [];
    [[40, 0.47, -0.12, 0.059, 0.142], [48, 0.67, -0.2, 0.064, 0.134], [54, 0.87, -0.3, 0.068, 0.128]].forEach(([n, lean, curl, root, low], ring) => {
      for (let i = 0; i < n; i++) middle.push([((i + (ring % 2) / 2 + (rnd() - 0.5) * 0.5) / n) * TAU, 0.342 * (0.93 + rnd() * 0.14), 0.0078, 1, lean + (rnd() - 0.5) * 0.12, curl, low, rnd(), 1, rnd(), root, 0]);
    });
    const flower = sheet(16, 28, -1, petals, 3, 1.5), rough = sheet(8, 14, -1, petals, 3, 1.6), /* the reflection is blurred: fewer points will do */
      stamens = sheet(6, 12, -1, middle, 3, 1.5), pod = [0, 1, 1, 1, 0.5, -0.5, 0, 0.5, 2, 0, 0, 0], seeds = sheet(36, 14, -1, [pod], 3);
    /* For scripts/lotus-bake, which works out the light on exactly this flower. */
    window.LotusPond.flower = { shader: PETAL_V, shots: BLOOM, petals, pod };

    const leaves = [
      [0.18, 0.12, 0.98, 2.2, 0.16, 0.5, 0, 0.3],
      [1.75, -0.75, 0.86, 0.6, 0.18, 0.7, 0, 0.7],
      [-1.62, 0.55, 0.62, 3.9, 0.15, 0.2, 0, 0.1],
      [2.35, 1.0, 0.5, 5.1, 0.2, 0.9, 0, 0.9],
      [4.9, -3.0, 0.9, 1.4, 0.14, 0.6, 0, 0.5],
      [1.5, -3.1, 0.6, 4.4, 0.17, 0.8, 0, 0.2],
      [3.6, -1.9, 0.75, 2.9, 0.16, 0.4, 0, 0.6],
    ], pads = sheet(72, 12, 0, leaves, 2, 2);

    /* Water drops, never touching each other: most on the leaves, a few on the outer petals. */
    seed = 1370828709;
    const drops = [];
    leaves.forEach((leaf, i) => {
      const mine = [];
      for (let tries = 0; tries < 400 && mine.length < [40, 26, 22, 9, 5, 4, 6][i]; tries++) {
        const th = 0.3 + rnd() * (TAU - 0.6), far = Math.sqrt(0.05 + rnd() * 0.78), size = [0.009, 0.012, 0.015, 0.019, 0.025, 0.033][Math.floor(rnd() * 5.4)] * (0.85 + rnd() * 0.3);
        const x = leaf[0] + Math.cos(th + leaf[3]) * far * leaf[2], z = leaf[1] + Math.sin(th + leaf[3]) * far * leaf[2];
        if (Math.hypot(x, z) < 0.32 || mine.some((d) => Math.hypot(d[0] - x, d[1] - z) < (d[2] + size) * 1.5)) continue;
        mine.push([x, z, size]);
        drops.push([...leaf, 0, 0, 0, 0, th, far, size, 1]);
      }
    });
    petals.slice(0, 15).forEach((petal, i) => {
      for (let j = 0; j < (i % 2 ? 2 : 1); j++) drops.push([...petal, (rnd() - 0.5) * 0.9, 0.42 + rnd() * 0.42, [0.010, 0.014, 0.019][Math.floor(rnd() * 3)], (i + j) % 2 ? 0 : -1]);
    });
    const beads = sheet(10, 8, -1, drops, 4);

    seed = 993173931;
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

    /* Pictures made beforehand, with a plain stand-in until each has loaded: the leaf shadows, the petals and leaves with their relief,
       and the light on the petals and on the water. Those last two are stacks, one layer per half step of the story. */
    const LAYERS = 17, FLAT = gl.TEXTURE_2D, STACK = gl.TEXTURE_2D_ARRAY, STORY = gl.TEXTURE_3D;
    let total = 1, got = 0;
    function arrived() { if (++got === total && api.onready) api.onready(); }
    function picture(src, unit, kind, layers, plain, round) {
      const tex = gl.createTexture(), grey = plain.length === 1, inner = grey ? gl.R8 : gl.RGB8, form = grey ? gl.RED : gl.RGB;
      const bind = () => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, tex); };
      const set = (k, v) => gl.texParameteri(kind, k, v);
      const blank = () => {
        if (kind === FLAT) gl.texImage2D(kind, 0, inner, 1, 1, 0, form, gl.UNSIGNED_BYTE, new Uint8Array(plain));
        else gl.texImage3D(kind, 0, inner, 1, 1, layers, 0, form, gl.UNSIGNED_BYTE, new Uint8Array(Array(layers).fill(plain).flat()));
      };
      total++;
      bind();
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      blank();
      set(gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      const img = new Image();
      img.onload = function () {
        bind();
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        if (kind === FLAT) gl.texImage2D(kind, 0, inner, form, gl.UNSIGNED_BYTE, img);
        else gl.texImage3D(kind, 0, inner, img.width, img.height / layers, layers, 0, form, gl.UNSIGNED_BYTE, img);
        /* A browser that can't take a stack keeps the plain stand-in: no shadows or veins, but still a flower. */
        if (kind !== FLAT && gl.getError()) blank();
        else if (kind !== STORY) {
          gl.generateMipmap(kind);
          set(gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        }
        for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) set(k, layers ? gl.CLAMP_TO_EDGE : gl.MIRRORED_REPEAT);
        if (round) set(gl.TEXTURE_WRAP_S, gl.REPEAT);
        arrived();
      };
      img.onerror = arrived;
      img.src = 'assets/' + src;
    }

    /* Two smaller pictures drawn every frame: the flower upside down for the water to reflect, and the wall and water. */
    function layer(unit, depth) {
      const tex = gl.createTexture(), box = depth && gl.createRenderbuffer(), fbo = gl.createFramebuffer();
      const it = { fbo, w: 0, h: 0, size(w, h) {
        if (w === it.w && h === it.h) return;
        it.w = w; it.h = h;
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, depth ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        if (depth) gl.generateMipmap(gl.TEXTURE_2D);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        if (depth) {
          gl.bindRenderbuffer(gl.RENDERBUFFER, box);
          gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, box);
        }
      }, /* A picture can't be read while it is being drawn, so it comes off its unit first. */
      draw() { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, null); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, it.w, it.h); },
      read() { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); if (depth) gl.generateMipmap(gl.TEXTURE_2D); } };
      return it;
    }
    const mirror = layer(1, true), back = layer(2, false);
    const UNITS = { leaf: 0, mirror: 1, pic: 2, skin: 3, bake: 4, floorMap: 5, relief: 6, leafSkin: 7, leafRelief: 8 };
    const spots = new Float32Array(leaves.flatMap((l) => [l[0], l[1], l[2], l[3]]));

    /* Ripples: x, z, start time, strength. */
    const rip = new Float32Array(32);
    let ripAt = 0, now = 0, lastTouch = null, nextDrop = 2.2;
    function ripple(x, z, amp, wait = 0) {
      rip.set([x, z, now + wait, amp], ripAt * 4);
      ripAt = (ripAt + 1) % 8;
    }

    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const smooth = (x) => x * x * (3 - 2 * x), unsmooth = (x) => 0.5 - Math.sin(Math.asin(1 - 2 * x) / 3), mix = (a, b, f) => a + (b - a) * f;

    let want = 0, pos = 0, drift = [0, 0], driftWant = [0, 0], cam = null;
    function shotAt(n, tall) {
      const S = tall ? TALL : WIDE, i = Math.max(0, Math.min(S.length - 1, Math.floor(n))), j = Math.min(S.length - 1, i + 1), f = smooth(Math.max(0, Math.min(1, n - i))), o = {};
      for (const k in S[i]) o[k] = mix(S[i][k], S[j][k], f);
      /* The flower eases in and out once between two shots, also when it goes back over several steps of its way. */
      const k = Math.min(BLOOM.length - 2, Math.floor(o.at)), g = o.at - k;
      o.open = mix(BLOOM[k].open, BLOOM[k + 1].open, g);
      o.az = mix(BLOOM[k].az, BLOOM[k + 1].az, g);
      o.lit = (k + unsmooth(g)) / (BLOOM.length - 1);
      return o;
    }
    function aim(w, h) {
      const asp = w / h, s = shotAt(pos, asp < 0.86), D = api.door;
      if (D && D.near < 1) {
        /* Seen through the window from further back: a bud, small enough to stand inside it. It turns and opens on the way in. */
        const from = { open: 0.25, az: s.az - 0.7, el: 0.09, d: (1.5 * h) / (D.r0 * D.px), ty: 0.6, x: ((D.x * D.px) / w) * 2 - 1, y: 1 - ((D.y * D.px) / h) * 2 };
        for (const k in from) s[k] = from[k] + (s[k] - from[k]) * D.near;
      }
      const el = s.el + drift[1] * 0.05, az = s.az + drift[0] * 0.09;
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
      cam = { eye, right, up, fwd, m, lens: [1 / P0, 1 / P5, s.x, s.y], open: s.open, asp, turn: az, lit: s.lit };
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
      if (prog.u.t) gl.uniform1f(prog.u.t, now);
      if (prog.u.stage) gl.uniform1f(prog.u.stage, (0.5 + cam.lit * (LAYERS - 1)) / LAYERS);
      for (const k in UNITS) if (prog.u[k]) gl.uniform1i(prog.u[k], UNITS[k]);
    }
    /* Nearest petals first, so the ones hidden behind them cost nothing. */
    const order = petals.map((p) => ({ p, d: 0 })), sorted = new Float32Array(petals.length * 12);
    function sortPetals() {
      for (const it of order) {
        const [turn, , , k, lean] = it.p, x = (cam.open - 0.4 * k) / 0.6, o = smooth(Math.max(0, Math.min(1, x))), a = 0.3 + (lean - 0.3) * o, r = 0.6 * Math.sin(a), y = 0.1 + 0.6 * Math.cos(a);
        /* turned like the shader's mat2(c, s, -s, c) */
        it.d = Math.hypot(Math.cos(turn + cam.turn) * r - cam.eye[0], y - cam.eye[1], Math.sin(turn + cam.turn) * r - cam.eye[2]);
      }
      order.sort((a, b) => a.d - b.d).forEach((it, i) => sorted.set(it.p, i * 12));
      for (const { rows } of [flower, rough]) {
        gl.bindBuffer(gl.ARRAY_BUFFER, rows);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, sorted);
      }
    }
    function petalsPass(flip) {
      const { u } = P.petal;
      light(P.petal);
      gl.uniformMatrix4fv(u.vp, false, cam.m);
      gl.uniform1f(u.open, cam.open);
      gl.uniform1f(u.spin, cam.turn);
      gl.uniform1f(u.flip, flip);
      gl.uniform1i(u.fine, flip > 0 ? 1 : 0);
      gl.uniform3fv(u.eye, [cam.eye[0], cam.eye[1] * flip, cam.eye[2]]);
      for (const part of flip < 0 ? [rough] : cam.open > 0.5 ? [flower, stamens, seeds] : [flower]) {
        gl.bindVertexArray(part.vao);
        gl.drawElementsInstanced(gl.TRIANGLES, part.n, gl.UNSIGNED_SHORT, 0, part.copies);
      }
    }

    const api = {
      onready: null,
      onfail: null,
      door: null,
      get ready() { return got === total; },
      get loaded() { return got / total; },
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
      ring() { [2.6, 2.2, 1.7].forEach((amp, i) => ripple(0, 0, amp, i * 0.42)); },
      draw(time, dt, w, h) {
        now = time;
        const k = 1 - Math.exp(-dt * 5.2);
        pos += (want - pos) * k;
        drift = drift.map((v, i) => v + (driftWant[i] - v) * (1 - Math.exp(-dt * 2.5)));
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        aim(w, h);
        if (now > nextDrop) { nextDrop = now + 4 + rnd() * 3; ripple((rnd() - 0.5) * 3.4, (rnd() - 0.3) * 2.4, 0.5); }

        mirror.size(Math.max(2, Math.round(w / 3)), Math.max(2, Math.round(h / 3)));
        back.size(Math.max(2, Math.round(w * 0.42)), Math.max(2, Math.round(h * 0.42)));

        sortPetals();
        mirror.draw();
        gl.enable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        gl.depthMask(true);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        petalsPass(-1);
        mirror.read();

        back.draw();
        gl.disable(gl.DEPTH_TEST);
        light(P.back);
        const b = P.back.u;
        gl.uniform3fv(b.eye, cam.eye); gl.uniform3fv(b.right, cam.right); gl.uniform3fv(b.up, cam.up); gl.uniform3fv(b.fwd, cam.fwd);
        gl.uniform4fv(b.lens, cam.lens); gl.uniform4fv(b.rip, rip); gl.uniform4fv(b.pads, spots);
        gl.bindVertexArray(null);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        back.read();

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, w, h);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        light(P.copy);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        gl.enable(gl.DEPTH_TEST);
        light(P.pad);
        gl.uniformMatrix4fv(P.pad.u.vp, false, cam.m);
        gl.uniform3fv(P.pad.u.eye, cam.eye);
        gl.bindVertexArray(pads.vao);
        gl.drawElementsInstanced(gl.TRIANGLES, pads.n, gl.UNSIGNED_SHORT, 0, pads.copies);
        petalsPass(1);

        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        light(P.drop);
        gl.uniformMatrix4fv(P.drop.u.vp, false, cam.m);
        gl.uniform3fv(P.drop.u.eye, cam.eye);
        gl.uniform1f(P.drop.u.open, cam.open);
        gl.uniform1f(P.drop.u.spin, cam.turn);
        gl.bindVertexArray(beads.vao);
        gl.drawElementsInstanced(gl.TRIANGLES, beads.n, gl.UNSIGNED_SHORT, 0, beads.copies);
        gl.depthMask(true);

        gl.disable(gl.DEPTH_TEST);
        const top = Math.max(0, 1 - Math.abs(pos - 0) / 0.9), end = Math.max(0, 1 - Math.abs(pos - (WIDE.length - 1)) / 0.9), show = Math.min(1, Math.max(top, end)) * (api.door ? api.door.near : 1);
        if (show > 0.01) {
          const { u } = P.sprig;
          light(P.sprig);
          gl.uniform1f(u.asp, cam.asp);
          gl.uniform1f(u.show, smooth(show));
          const small = cam.asp < 0.86;
          gl.uniform3fv(u.place, [0.05 + (1 - smooth(show)) * 0.25, 0.23 + (1 - smooth(show)) * 0.2, small ? 0.5 : 1.06]);
          gl.bindVertexArray(sprig.vao);
          gl.drawElementsInstanced(gl.TRIANGLES, sprig.n, gl.UNSIGNED_SHORT, 0, sprig.copies);
        }
        gl.bindVertexArray(null);
        if (api.door && api.door.wall) {
          const D = api.door, { u } = P.door;
          light(P.door);
          gl.uniform4f(u.hole, D.x * D.px, h - D.y * D.px, D.r * D.px, D.tall);
          gl.uniform4f(u.look, D.lit, D.rim * D.px, D.line, D.gap);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
      },
      /* Draws one frame and waits for it: how many milliseconds this device needs. */
      cost(w, h) {
        const from = performance.now();
        api.draw(now, 0, w, h);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
        return performance.now() - from;
      },
    };
    picture('leaf-shadow.webp', UNITS.leaf, FLAT, 0, [0, 0, 0]);
    picture('petal.webp', UNITS.skin, STACK, 2, [250, 214, 214]);
    picture('petal-relief.webp', UNITS.relief, STACK, 2, [128]);
    picture('leaf.webp', UNITS.leafSkin, FLAT, 1, [116, 140, 96], true);
    picture('leaf-relief.webp', UNITS.leafRelief, STACK, 2, [128], true);
    picture('petal-light.webp', UNITS.bake, STORY, LAYERS, [205, 205, 225]);
    picture('floor-light.webp', UNITS.floorMap, STORY, LAYERS, [215, 240, 0]);
    setTimeout(finish);
    return api;
  };

})();
