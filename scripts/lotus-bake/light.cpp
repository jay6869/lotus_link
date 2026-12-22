// Ray traces the light on the lotus. Reads mesh.bin, writes petals.ppm and floor.ppm (see bake.mjs and paint.py).
//   petals: r = open sky on the outside, g = open sky on the inside, b = sun that gets past the other petals
//   floor:  r = open sky, g = sun, for a square of water around the flower
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <random>
#include <string>
#include <thread>
#include <vector>
using namespace std;

struct V { float x, y, z; };
V operator+(V a, V b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
V operator-(V a, V b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
V operator*(V a, float k) { return {a.x * k, a.y * k, a.z * k}; }
float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
V cross(V a, V b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
V unit(V a) { return a * (1 / max(1e-9f, sqrtf(dot(a, a)))); }

struct Tri { V a, e1, e2; int part; };
struct Box { V lo{1e9, 1e9, 1e9}, hi{-1e9, -1e9, -1e9};
  void add(V p) { lo = {min(lo.x, p.x), min(lo.y, p.y), min(lo.z, p.z)}; hi = {max(hi.x, p.x), max(hi.y, p.y), max(hi.z, p.z)}; } };
struct Node { Box b; int from, count, right; };

struct Scene {
  vector<Tri> tris; vector<Node> nodes;
  static V mid(const Tri &t) { return t.a + (t.e1 + t.e2) * (1 / 3.f); }
  int build(int from, int to) {
    int me = nodes.size(); nodes.push_back({}); Box b, c;
    for (int i = from; i < to; i++) { auto &t = tris[i]; b.add(t.a); b.add(t.a + t.e1); b.add(t.a + t.e2); c.add(mid(t)); }
    nodes[me].b = b; nodes[me].from = from; nodes[me].count = to - from; nodes[me].right = 0;
    if (to - from <= 4) return me;
    V s = c.hi - c.lo; int axis = s.x > s.y && s.x > s.z ? 0 : s.y > s.z ? 1 : 2, half = (from + to) / 2;
    auto key = [axis](const Tri &t) { V m = mid(t); return axis == 0 ? m.x : axis == 1 ? m.y : m.z; };
    nth_element(tris.begin() + from, tris.begin() + half, tris.begin() + to, [&](const Tri &p, const Tri &q) { return key(p) < key(q); });
    build(from, half); int r = build(half, to); nodes[me].right = r; nodes[me].count = 0;
    return me;
  }
  // How much light survives: petals are thin, so each one crossed lets a little through. The seed pod lets none.
  float pass(V o, V d, float through, int pod) const {
    V inv{1 / (fabsf(d.x) < 1e-8f ? 1e-8f : d.x), 1 / (fabsf(d.y) < 1e-8f ? 1e-8f : d.y), 1 / (fabsf(d.z) < 1e-8f ? 1e-8f : d.z)};
    int stack[64], top = 0; stack[top++] = 0; float left = 1;
    while (top) {
      const Node &n = nodes[stack[--top]];
      float ax = (n.b.lo.x - o.x) * inv.x, bx = (n.b.hi.x - o.x) * inv.x, ay = (n.b.lo.y - o.y) * inv.y, by = (n.b.hi.y - o.y) * inv.y, az = (n.b.lo.z - o.z) * inv.z, bz = (n.b.hi.z - o.z) * inv.z;
      if (max({min(ax, bx), min(ay, by), min(az, bz), 0.f}) > min({max(ax, bx), max(ay, by), max(az, bz)})) continue;
      if (!n.count) { stack[top++] = n.right; stack[top++] = int(&n - &nodes[0]) + 1; continue; }
      for (int i = n.from; i < n.from + n.count; i++) {
        const Tri &t = tris[i]; V p = cross(d, t.e2); float det = dot(t.e1, p); if (fabsf(det) < 1e-12f) continue;
        V s = o - t.a; float u = dot(s, p) / det; if (u < 0 || u > 1) continue;
        V q = cross(s, t.e1); float v = dot(d, q) / det; if (v < 0 || u + v > 1) continue;
        if (dot(t.e2, q) / det < 1e-3f) continue;
        if (t.part == pod) return 0;
        left *= through; if (left < .01f) return 0;
      }
    }
    return left;
  }
};

const V SUN = unit({-.50f, .66f, .56f});
void around(V n, V &a, V &b) { a = unit(cross(fabsf(n.y) < .9f ? V{0, 1, 0} : V{1, 0, 0}, n)); b = cross(n, a); }
float radical(unsigned i) { i = (i << 16) | (i >> 16); i = ((i & 0x55555555u) << 1) | ((i & 0xAAAAAAAAu) >> 1); i = ((i & 0x33333333u) << 2) | ((i & 0xCCCCCCCCu) >> 2); i = ((i & 0x0F0F0F0Fu) << 4) | ((i & 0xF0F0F0F0u) >> 4); i = ((i & 0x00FF00FFu) << 8) | ((i & 0xFF00FF00u) >> 8); return i * 2.3283064365386963e-10f; }

float sky(const Scene &s, V p, V n, int rays, float turn, int pod) {
  V a, b; around(n, a, b); float sum = 0;
  for (int i = 0; i < rays; i++) { float r = sqrtf((i + .5f) / rays), f = 6.2831853f * (radical(i) + turn); V d = unit(a * (r * cosf(f)) + b * (r * sinf(f)) + n * sqrtf(max(0.f, 1 - r * r))); sum += s.pass(p, d, .42f, pod) * (d.y < 0 ? .55f : 1.f); } // the pond sends back about half
  return sum / rays;
}
float sun(const Scene &s, V p, int rays, float turn, int pod) {
  V a, b; around(SUN, a, b); float sum = 0; // a wide sun, so the shadows are soft
  for (int i = 0; i < rays; i++) { float r = .16f * sqrtf((i + .5f) / rays), f = 6.2831853f * (radical(i) + turn); sum += s.pass(p, unit(SUN + a * (r * cosf(f)) + b * (r * sinf(f))), .32f, pod); }
  return sum / rays;
}

int main(int argc, char **argv) {
  string dir = argv[1]; vector<float> d; { FILE *f = fopen((dir + "/mesh.bin").c_str(), "rb"); fseek(f, 0, SEEK_END); d.resize(ftell(f) / 4); rewind(f); if (fread(d.data(), 4, d.size(), f) != d.size()) return 1; fclose(f); }
  const int layers = d[0], leaves = d[1], solid = d[2], su = d[3], sv = d[4], tw = d[5], th = d[6], F = 48, pod = solid - 1;
  const int rays = argc > 2 ? atoi(argv[2]) : 160;
  const size_t each = size_t(solid) * (su + 1) * (sv + 1) * 6, tiles = size_t(leaves) * tw * th * 6;
  vector<uint8_t> petal(size_t(layers) * th * leaves * tw * 3), floor(size_t(layers) * F * F * 3);
  auto byte = [](float v) { return uint8_t(max(0.f, min(1.f, v)) * 255 + .5f); };
  atomic<int> next{0};
  auto work = [&] {
    for (int L; (L = next++) < layers;) {
      mt19937 rng(L + 1); uniform_real_distribution<float> U(0, 1);
      const float *m = &d[7 + L * (each + tiles)], *t = m + each; Scene s;
      for (int p = 0; p < solid; p++) for (int j = 0; j < sv; j++) for (int i = 0; i < su; i++) {
        auto at = [&](int x, int y) { const float *q = m + ((size_t(p) * (sv + 1) + y) * (su + 1) + x) * 6; return V{q[0], q[1], q[2]}; };
        V a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), e = at(i + 1, j + 1);
        s.tris.push_back({a, b - a, c - a, p}); s.tris.push_back({b, e - b, c - b, p});
      }
      s.build(0, s.tris.size());
      for (int p = 0; p < leaves; p++) for (int j = 0; j < th; j++) for (int i = 0; i < tw; i++) {
        const float *q = t + ((size_t(p) * th + j) * tw + i) * 6; V w{q[0], q[1], q[2]}, n = unit({q[3], q[4], q[5]});
        uint8_t *o = &petal[((size_t(L) * th + j) * leaves * tw + p * tw + i) * 3];
        o[0] = byte(sky(s, w + n * .010f, n, rays, U(rng), pod)); o[1] = byte(sky(s, w - n * .010f, n * -1.f, rays, U(rng), pod));
        o[2] = byte(sun(s, w + n * (dot(n, SUN) > 0 ? .012f : -.012f), 32, U(rng), pod));
      }
      for (int j = 0; j < F; j++) for (int i = 0; i < F; i++) {
        V w{-1.7f + 4.2f * (i + .5f) / F, .03f, -2.5f + 4.2f * (j + .5f) / F}; uint8_t *o = &floor[((size_t(L) * F + j) * F + i) * 3];
        o[0] = byte(sky(s, w, {0, 1, 0}, rays, U(rng), pod)); o[1] = byte(sun(s, w, 48, U(rng), pod)); o[2] = 0;
      }
    }
  };
  vector<thread> pool; for (unsigned i = 0; i < max(1u, thread::hardware_concurrency()); i++) pool.emplace_back(work);
  for (auto &t : pool) t.join();
  auto save = [&](const char *name, int w, int h, const vector<uint8_t> &px) { FILE *f = fopen((dir + "/" + name).c_str(), "wb"); fprintf(f, "P6\n%d %d\n255\n", w, h); fwrite(px.data(), 1, px.size(), f); fclose(f); };
  save("petals.ppm", leaves * tw, layers * th, petal); save("floor.ppm", F, layers * F, floor);
}
