// Works out the light on the homepage's lotus and writes website/assets/petal-light.webp and floor-light.webp.
// The petals' and leaves' own pictures come from skin.py.
// See README.md in this folder.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

const here = import.meta.dirname, site = path.join(here, '../../website'), out = mkdtempSync(path.join(tmpdir(), 'lotus-'));
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM ?? import.meta.url)('playwright-core');

// The browser bends the petals with the page's own shader, so the light always fits the flower that is drawn.
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
await page.setContent('<canvas></canvas>');
await page.addScriptTag({ content: readFileSync(path.join(site, 'scene.js'), 'utf8') });
const mesh = await page.evaluate(() => {
  const LAYERS = 17, SHEET = [14, 22], TILE = [12, 24];
  if (!window.LotusPond(document.querySelector('canvas'))) throw new Error('This browser has no WebGL2');
  const { shader, shots, petals, pod } = window.LotusPond.flower;
  const gl = document.createElement('canvas').getContext('webgl2'), prog = gl.createProgram();
  for (const [kind, src] of [[gl.VERTEX_SHADER, shader], [gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float; out vec4 o; void main() { o = vec4(1.); }']]) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s);
  }
  gl.transformFeedbackVaryings(prog, ['w', 'n'], gl.INTERLEAVED_ATTRIBS);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  gl.enable(gl.RASTERIZER_DISCARD);
  gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, gl.createTransformFeedback());
  const U = (k) => gl.getUniformLocation(prog, k);
  gl.uniform1f(U('t'), 0); gl.uniform1f(U('flip'), 1);
  function bend(uv, copy) {
    const n = uv.length / 2, from = gl.createBuffer(), to = gl.createBuffer(), got = new Float32Array(n * 6);
    gl.bindBuffer(gl.ARRAY_BUFFER, from);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uv), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    for (let k = 0; k < 3; k++) gl.vertexAttrib4fv(k + 1, copy.slice(k * 4, k * 4 + 4));
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, to);
    gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER, got.byteLength, gl.STREAM_READ);
    gl.beginTransformFeedback(gl.POINTS); gl.drawArrays(gl.POINTS, 0, n); gl.endTransformFeedback();
    gl.getBufferSubData(gl.TRANSFORM_FEEDBACK_BUFFER, 0, got);
    gl.deleteBuffer(from); gl.deleteBuffer(to);
    return got;
  }
  const sheet = [], tile = [];
  for (let j = 0; j <= SHEET[1]; j++) for (let i = 0; i <= SHEET[0]; i++) sheet.push((2 * i) / SHEET[0] - 1, 1 - (1 - j / SHEET[1]) ** 1.6);
  for (let j = 0; j < TILE[1]; j++) for (let i = 0; i < TILE[0]; i++) tile.push(((2 * i) / (TILE[0] - 1) - 1) * 0.96, 0.01 + (j / (TILE[1] - 1)) * 0.95);
  const solid = [...petals, pod], all = [LAYERS, petals.length, solid.length, ...SHEET, ...TILE];
  for (let k = 0; k < LAYERS; k++) {
    const at = (k / (LAYERS - 1)) * (shots.length - 1), i = Math.min(shots.length - 2, Math.floor(at)), f = at - i, e = f * f * (3 - 2 * f);
    const mix = (key) => shots[i][key] + (shots[i + 1][key] - shots[i][key]) * e;
    gl.uniform1f(U('open'), mix('open')); gl.uniform1f(U('spin'), mix('az'));
    for (const p of solid) all.push(...bend(sheet, p));
    for (const p of petals) all.push(...bend(tile, p));
  }
  let bytes = '';
  const raw = new Uint8Array(new Float32Array(all).buffer);
  for (let i = 0; i < raw.length; i += 32768) bytes += String.fromCharCode(...raw.subarray(i, i + 32768));
  return btoa(bytes);
});
await browser.close();
writeFileSync(path.join(out, 'mesh.bin'), Buffer.from(mesh, 'base64'));

execFileSync('g++', ['-O3', '-march=native', '-pthread', '-o', path.join(out, 'light'), path.join(here, 'light.cpp')], { stdio: 'inherit' });
execFileSync(path.join(out, 'light'), [out, process.argv[2] ?? '160'], { stdio: 'inherit' });
execFileSync(process.env.PYTHON ?? 'python3', [path.join(here, 'paint.py'), out, path.join(site, 'assets')], { stdio: 'inherit' });
