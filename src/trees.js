// Trees and shrubs: grown skeletons with leaf cards, one shader for bark and leaves, and a level of detail that never pops:
// cards vanish one by one with distance while the remaining ones grow, so switching to a smaller mesh changes nothing on screen.
import * as THREE from 'three';
import { U, patch, clamp, lerp } from './common.js';

const TAU = Math.PI * 2;
export const seeded = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mad = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Frees the main-memory copy of a finished shape once it is on the graphics card. */
export const slim = g => { for (const a of [...Object.values(g.attributes), g.index]) a.onUpload(function () { this.array = null; }); return g; };
export const slimTexture = t => { t.onUpdate = () => { if (t.image?.getContext) t.image.width = t.image.height = 0; t.mipmaps = []; t.image = null; }; return t; };

/** Instance lists that follow the camera: each mesh is one draw call holding only what is near enough and in view. */
export class Field {
  constructor(scene, n, move, extra) {
    this.scene = scene; this.move = move; this.n = 0; this.types = []; this.k = 1; this.low = 0; this.near = 0; this.dirty = true;
    this.X = new Float32Array(n); this.Y = new Float32Array(n); this.Z = new Float32Array(n); this.R = new Float32Array(n); this.K = new Float32Array(n); this.T = new Uint8Array(n); this.D = new Float32Array(n);
    this.M = new Float32Array(n * 16); this.I = extra ? new Float32Array(n * 4) : null; this.slot = new Int32Array(n).fill(-1); this.at = new THREE.Vector3(1e9, 0, 0); this.f = new THREE.Vector3(); this.v = new THREE.Vector3(); this.half = 0; this.atK = 1;
    this.B = new Int32Array(n); this.C = new Int32Array(n);
  }

  /** lods: [{ geo, mat, depth, far, cast, trim }]; far = last distance, cast = widest shadow cascade (half size) it is drawn into, trim = distance beyond which it throws no shadow. */
  type(lods) { this.types.push({ lods, count: 0, shadow: 0 }); return this.types.length - 1; }

  add(type, m, radius, k = 1, info) {
    const i = this.n++, e = m.elements; this.T[i] = type; this.R[i] = radius; this.K[i] = k; this.types[type].count++; this.M.set(e, i * 16); this.X[i] = e[12]; this.Y[i] = e[13]; this.Z[i] = e[14]; if (info) this.I.set(info, i * 4); return i;
  }

  build() {
    for (const t of this.types) for (const l of t.lods) {
      const g = l.geo; l.nA = l.nS = 0; if (!t.count) continue;
      if (this.I) { l.info = new THREE.InstancedBufferAttribute(new Float32Array(t.count * 4), 4); l.info.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aI', l.info); }
      const m = l.mesh = new THREE.InstancedMesh(g, l.mat, t.count); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.boundingSphere = new THREE.Sphere(); m.matrixAutoUpdate = false; m.receiveShadow = !l.mat.transparent; m.castShadow = !!l.cast; m.count = 0; m.renderOrder = l.order ?? 1; if (l.depth) m.customDepthMaterial = l.depth;
      // the shadow pass draws casters around the camera, the picture only those in view
      m.onBeforeShadow = (r, o, c, sc) => { m.count = sc.right < l.cast ? l.nS : 0; }; m.onAfterShadow = () => { m.count = l.nA; };
      t.shadow = Math.max(t.shadow, l.cast ? 55 : 0); this.scene.add(m);
    }
    return this;
  }

  /** Refills the lists after the camera has moved or turned enough. */
  update(cam) {
    const v = this.v, f = this.f; cam.getWorldPosition(v); const e = cam.matrixWorld.elements, lx = -e[8], ly = -e[9], lz = -e[10], half = Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect / cam.zoom), mv = this.move;
    if (!this.dirty && this.at.distanceToSquared(v) < this.atM * this.atM && lx * f.x + ly * f.y + lz * f.z > .994 && Math.abs(half - this.half) < .04 && Math.abs(this.k / this.atK - 1) < .03) return false;
    this.at.copy(v); this.atM = mv; f.set(lx, ly, lz); this.half = half; this.atK = this.k; this.dirty = false;
    const h = Math.hypot(lx, lz), wide = h < .9, fx = lx / h, fz = lz / h, a = Math.min(1.45, half + .2), tan = Math.tan(a), sec = 1 / Math.cos(a), { X, Y, Z, R, K, T, M, I, B, C, D, slot, types } = this, k = this.k, low = this.low * .8; let nb = 0, nc = 0, near = 0;
    for (const t of types) for (const l of t.lods) l.nA = 0;
    for (let i = 0, n = this.n; i < n; i++) {
      const dx = X[i] - v.x, dy = Y[i] - v.y, dz = Z[i] - v.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz), t = types[T[i]], L = t.lods, q = Math.max((d - mv) * K[i] * k, low); let j = 0; slot[i] = -1;
      while (j < L.length && q > L[j].far) j++; if (j === L.length) continue;
      const l = L[j], seen = wide || d < 12 + R[i] || Math.abs(dx * fz - dz * fx) < (dx * fx + dz * fz) * tan + (R[i] + mv) * sec;
      if (!seen) { if (l.cast && !l.trim && d < t.shadow + R[i]) C[nc++] = i | j << 24; continue; }
      if (j === 0 && L.length > 2) near++;
      if (l.trim && d > l.trim) { B[nb++] = i | j << 24; continue; }
      this.put(l, i, j);
    }
    for (const t of types) for (const l of t.lods) l.nS = l.nA;
    for (let s = 0; s < nb; s++) this.put(types[T[B[s] & 0xffffff]].lods[B[s] >> 24], B[s] & 0xffffff, B[s] >> 24);
    for (const t of types) for (const l of t.lods) l.nV = l.nA;
    for (let s = 0; s < nc; s++) this.put(types[T[C[s] & 0xffffff]].lods[C[s] >> 24], C[s] & 0xffffff, C[s] >> 24);
    for (const t of types) for (const l of t.lods) {
      const m = l.mesh; if (!m) continue; const all = l.nA; if (!l.trim) l.nS = all; l.nA = l.nV; m.count = l.nA; m.visible = all > 0; if (!all) continue;
      m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, all * 16); m.instanceMatrix.needsUpdate = true;
      if (I) { l.info.clearUpdateRanges(); l.info.addUpdateRange(0, all * 4); l.info.needsUpdate = true; }
    }
    this.near = near; return true;
  }

  put(l, i, j) {
    const s = l.nA++, a = l.mesh.instanceMatrix.array, M = this.M; for (let p = s * 16, q = i * 16, e = p + 16; p < e;) a[p++] = M[q++];
    if (this.I) { const b = l.info.array, I = this.I; for (let p = s * 4, q = i * 4, e = p + 4; p < e;) b[p++] = I[q++]; } this.slot[i] = s | j << 24;
  }

  /** Moves one instance now, without waiting for the next refill. */
  set(i, m) {
    const e = m.elements; this.M.set(e, i * 16); this.X[i] = e[12]; this.Y[i] = e[13]; this.Z[i] = e[14]; const s = this.slot[i]; if (s < 0) return;
    const a = this.types[this.T[i]].lods[s >> 24].mesh.instanceMatrix, k = (s & 0xffffff) * 16; a.array.set(e, k); a.addUpdateRange(k, 16); a.needsUpdate = true;
  }
}

// ---- leaf atlas: 4 x 2 cells of 512 px. r = shade (.5 neutral), g = one random number per leaf, b = wood or petal, a = shape
const S = 512, AW = S * 4, AH = S * 2;
export function leafAtlas() {
  const D = new Uint8Array(AW * AH * 4), R = seeded(77); let ox = 0, oy = 0;
  const cell = i => { ox = i % 4 * S; oy = (i >> 2) * S; };
  const put = (i, j, a, r, g, b) => { const k = ((oy + j) * AW + ox + i) * 4, o = a + D[k + 3] / 255 * (1 - a), q = a / o; D[k] += (clamp(r) * 255 - D[k]) * q; D[k + 1] += (g * 255 - D[k + 1]) * q; D[k + 2] += (b * 255 - D[k + 2]) * q; D[k + 3] = o * 255; };
  const line = (x0, y0, x1, y1, w0, w1, r, g, b) => {
    const dx = x1 - x0, dy = y1 - y0, L = dx * dx + dy * dy || 1, w = Math.max(w0, w1) + 1;
    for (let j = Math.max(2, Math.floor(Math.min(y0, y1) - w)); j <= Math.min(S - 3, Math.max(y0, y1) + w); j++) for (let i = Math.max(2, Math.floor(Math.min(x0, x1) - w)); i <= Math.min(S - 3, Math.max(x0, x1) + w); i++) {
      const t = clamp(((i - x0) * dx + (j - y0) * dy) / L), ex = i - x0 - dx * t, ey = j - y0 - dy * t, h = lerp(w0, w1, t) / 2, d = h + .5 - Math.hypot(ex, ey); if (d > 0) put(i, j, Math.min(1, d), r * (1 - .35 * (ex * .8 - ey * .6) / h), g, b);
    }
  };
  // half width of the blade at u along the midrib, both in leaf lengths
  const heart = u => .50 * Math.pow(Math.sin(Math.PI * Math.pow(clamp(u), .60)), .85) + .010 * ((u * 23) % 1), ovate = u => .33 * Math.pow(Math.sin(Math.PI * Math.pow(clamp(u), .62)), .9) + .012 * ((u * 19) % 1), laurel = u => .205 * Math.pow(Math.sin(Math.PI * clamp(u)), .75), oval = u => .29 * Math.pow(Math.sin(Math.PI * Math.pow(clamp(u), .85)), .8);
  const inside = f => (u, v) => u < 0 || u > 1 ? -1 : (f(u) - Math.abs(v)) * .85;
  const lobed = (u, v) => { const x = u - .34, a = Math.abs(Math.atan2(v, x)), r = Math.hypot(x, v), k = Math.pow(Math.abs(Math.cos(a * 3.27)), .8), top = a > 2.2 ? .16 : lerp(.27, .64 - .11 * a, k) + .018 * Math.sin(a * 41); return (top - r) * .7; };
  const leaf = (x, y, an, L, shape, sh, g, b = 0) => {
    const c = Math.cos(an), s = Math.sin(an), i0 = Math.max(2, Math.floor(x + Math.min(0, c * L) - L * .62)), i1 = Math.min(S - 3, x + Math.max(0, c * L) + L * .62), j0 = Math.max(2, Math.floor(y + Math.min(0, s * L) - L * .62)), j1 = Math.min(S - 3, y + Math.max(0, s * L) + L * .62), o = L * .07;
    for (let pass = 0; pass < 2; pass++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = i - x - (pass ? 0 : o), dy = j - y + (pass ? 0 : o), u = (dx * c + dy * s) / L, v = (-dx * s + dy * c) / L, d = shape(u, v) * L; if (d <= 0) continue;
      if (!pass) { D[((oy + j) * AW + ox + i) * 4] *= 1 - .34 * Math.min(1, d / 5); continue; }                       // shade on the leaves below
      const rib = Math.abs(v) * L < 1.1 ? .16 : 0, vein = Math.abs(((u - Math.abs(v) * .9) * 7 + 9) % 1 - .5) < .07 ? .07 : 0;
      put(i, j, Math.min(1, d), .5 * sh * (.80 + .28 * u + (v > 0 ? .07 : -.07) + rib + vein), g, b);
    }
  };
  /** A twig with side twigs, alternating leaves and an end leaf on each. */
  const spray = (i, { side, len, L, shape, gap, spread, wood = 4.5, inner = 0 }) => {
    cell(i); const bend = (R() - .5) * 70, px = t => 256 + bend * t * t, py = t => 8 + (430 - L * .55) * t, leaves = [];
    for (let k = 0; k < 10; k++) line(px(k / 10), py(k / 10), px((k + 1) / 10), py((k + 1) / 10), wood * (1 - k * .06), wood * (.94 - k * .06), .36, .5, 1);
    for (let k = 0; k <= side; k++) {
      const end = k === side, t = end ? .98 : .10 + .84 * k / side, a0 = Math.PI / 2 + (end ? 0 : (k % 2 ? 1 : -1) * (.62 + .5 * R())), l = end ? 70 : len * (1.05 - .45 * Math.abs(t - .45)) * (.85 + .3 * R()); let x = px(t), y = py(t), a = a0; const n = Math.max(2, Math.round(l / gap));
      for (let m = 0; m < n; m++) { const X = x + Math.cos(a) * l / n, Y = y + Math.sin(a) * l / n; line(x, y, X, Y, wood * .55, wood * .45, .38, .5, 1); x = X; y = Y; a += (R() - .5) * .22 + (Math.PI / 2 - a) * .06; leaves.push([x, y, a + (m % 2 ? 1 : -1) * (spread + .4 * R())]); if (m === n - 1) leaves.push([x, y, a + (R() - .5) * .4]); }
    }
    for (let k = 0; k < inner; k++) leaves.push([90 + R() * 332, 60 + R() * 330, R() * TAU]);
    for (const q of leaves) q.push(q[1] + R() * 300); leaves.sort((a, b) => a[3] - b[3]);
    for (const [x, y, a] of leaves) {
      const l = L * (.75 + .45 * R()); let an = a; if (Math.abs(x + Math.cos(an) * l - 256) > 248) an = Math.PI - an; if (y + Math.sin(an) * l > 504 || y + Math.sin(an) * l < 8) an = -an;
      line(x, y, x + Math.cos(an) * l * .16, y + Math.sin(an) * l * .16, 2, 2, .5, .5, .6); leaf(x + Math.cos(an) * l * .1, y + Math.sin(an) * l * .1, an, l, shape, .72 + .5 * R(), R());
    }
  };
  spray(0, { side: 6, len: 170, L: 128, shape: lobed, gap: 62, spread: .75, inner: 5 });
  spray(1, { side: 8, len: 175, L: 82, shape: inside(heart), gap: 42, spread: .85, inner: 14 });
  spray(2, { side: 10, len: 170, L: 50, shape: inside(ovate), gap: 25, spread: .8, wood: 3.4, inner: 26 });
  spray(4, { side: 9, len: 175, L: 60, shape: inside(oval), gap: 30, spread: .8, inner: 22 });
  spray(7, { side: 8, len: 170, L: 86, shape: inside(laurel), gap: 28, spread: .7, inner: 14 });
  // conifer: flat bough with needles on every twig
  cell(3); { const tw = [[256, 6, 256 + 20, 490, 5]]; for (let k = 0; k < 22; k++) { const t = .05 + .9 * k / 22, s = k % 2 ? 1 : -1, l = 215 * Math.pow(1 - t, .7) + 30, a = Math.PI / 2 - s * (.95 - .25 * t); tw.push([256 + 20 * t, 6 + 484 * t, 256 + 20 * t + Math.cos(a) * l, 6 + 484 * t + Math.sin(a) * l, 3]); }
    for (const [x0, y0, x1, y1, w] of tw) { const l = Math.hypot(x1 - x0, y1 - y0), a = Math.atan2(y1 - y0, x1 - x0); line(x0, y0, x1, y1, w, w * .5, .34, .5, 1); for (let d = 4; d < l; d += 3.1) { const q = d / l, s = R() < .5 ? 1 : -1, b = a + s * (.55 + .5 * R()), n = 25 * (.8 + .4 * R()) * (1.1 - .4 * q), X = lerp(x0, x1, q), Y = lerp(y0, y1, q); line(X, Y, X + Math.cos(b) * n, Y + Math.sin(b) * n, 3.4, 1.8, .33 + .34 * R(), R(), 0); } } }
  // bare twigs for winter
  cell(5); { const twig = (x, y, a, l, w, lv) => { const n = Math.max(2, Math.round(l / 26)); for (let k = 0; k < n; k++) { const X = x + Math.cos(a) * l / n, Y = y + Math.sin(a) * l / n; if (X < 6 || X > 505 || Y > 505 || Y < 4) return; line(x, y, X, Y, w, w * .93, .42 + .2 * R(), .5, 1); x = X; y = Y; w *= .93; a += (R() - .5) * .3; if (lv < 3 && k < n - 1 || lv < 3 && R() < .5) twig(x, y, a + (k % 2 ? 1 : -1) * (.5 + .45 * R()), l * (lv ? .42 : .50) * (1.15 - .6 * k / n), w * .62 + .5, lv + 1); } line(x, y, x + Math.cos(a) * 6, y + Math.sin(a) * 6, w + 2, w, .5, .5, 1); }; twig(256, 4, Math.PI / 2, 470, 6, 0); twig(256, 60, 2.2, 260, 4, 1); twig(256, 90, .95, 260, 4, 1); }
  // blossom: small leaves under five-petalled flowers
  spray(6, { side: 9, len: 170, L: 44, shape: inside(oval), gap: 44, spread: .8, inner: 10 });
  for (let k = 0; k < 170; k++) { const x = 256 + (R() - .5) * 430, y = 40 + R() * 430; if (Math.hypot((x - 256) / 230, (y - 250) / 245) > 1) continue; const r = 15 + 8 * R(), a = R() * TAU, sh = .95 + .5 * R(), g = R(); for (let p = 0; p < 5; p++) leaf(x, y, a + p * TAU / 5, r, inside(u => .36 * Math.pow(Math.sin(Math.PI * Math.pow(clamp(u), 1.3)), .6)), sh, g, 1); line(x, y, x + 1, y, 5, 5, .45, .9, .4); }

  // mip levels that keep the covered area, so distant crowns do not go thin
  const mips = [{ data: D, width: AW, height: AH }], cover = new Float64Array(8), at = (w, h, x, y) => (Math.floor(y * 2 / h)) * 4 + Math.floor(x * 4 / w);
  for (let y = 0; y < AH; y++) for (let x = 0; x < AW; x++) if (D[(y * AW + x) * 4 + 3] > 127) cover[at(AW, AH, x, y)] += 1 / (S * S);
  while (mips.at(-1).height > 2) {
    const { data: s, width: sw, height: sh } = mips.at(-1), w = sw >> 1, h = sh >> 1, d = new Uint8Array(w * h * 4), A = new Float32Array(w * h), c = w >> 2;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = (y * 2 * sw + x * 2) * 4, o = (y * w + x) * 4, a0 = s[p + 3], a1 = s[p + 7], a2 = s[p + sw * 4 + 3], a3 = s[p + sw * 4 + 7], a = a0 + a1 + a2 + a3; A[y * w + x] = a / 4;
      for (let i = 0; i < 3 && a; i++) d[o + i] = (s[p + i] * a0 + s[p + 4 + i] * a1 + s[p + sw * 4 + i] * a2 + s[p + sw * 4 + 4 + i] * a3) / a;
    }
    for (let q = 0; q < 8; q++) {
      const x0 = q % 4 * c, y0 = (q >> 2) * c; let lo = .5, hi = 6;
      for (let it = 0; it < 9; it++) { const m = (lo + hi) / 2; let n = 0; for (let y = y0; y < y0 + c; y++) for (let x = x0; x < x0 + c; x++) n += clamp((A[y * w + x] * m - 96) / 64); if (n / (c * c) > cover[q]) hi = m; else lo = m; }
      for (let y = y0; y < y0 + c; y++) for (let x = x0; x < x0 + c; x++) d[(y * w + x) * 4 + 3] = Math.min(255, A[y * w + x] * lo);
    }
    mips.push({ data: d, width: w, height: h });
  }
  for (let l = mips.length - 2; l >= 0; l--) { const { data: d, width: w, height: h } = mips[l], u = mips[l + 1]; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; if (d[o + 3] < 8) { const p = ((y >> 1) * u.width + (x >> 1)) * 4; d[o] = u.data[p]; d[o + 1] = u.data[p + 1]; d[o + 2] = u.data[p + 2]; } } }   // leaf colour bleeds outwards, no dark rims
  const t = new THREE.DataTexture(D, AW, AH); t.mipmaps = mips; t.generateMipmaps = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return slimTexture(t);
}

// ---- growing. A tree is built one unit high; the instance matrix gives it its height
const dome = t => Math.pow(Math.sin(Math.PI * Math.pow(t * .96 + .03, .72)), .62), egg = t => Math.pow(Math.max(0, 1 - Math.pow((t - .36) / (t < .36 ? .42 : .65), 2)), .62), flame = t => Math.pow(t + .02, .45) * Math.pow(1.0 - t, .55) * 1.9, vase = t => Math.pow(clamp(t * 1.25 + .12), .8) * Math.pow(Math.max(0, 1.02 - t), .42) * 1.25, mound = t => Math.sqrt(Math.max(0, 1 - Math.pow(t * .97, 2.4)));
const KINDS = [
  // leaf cell, bark, reference height, crown radius, crown base, leader height, trunk radius, attraction points, leaf cards, card size
  { kind: 0, leaf: 1, bark: 10, H: 8, rx: .30, base: .29, leader: .50, rt: .0145, n: 300, cards: 760, size: .092, prof: egg, seed: 3 },
  { kind: 0, leaf: 0, bark: 8, H: 11, rx: .37, base: .27, leader: .36, rt: .0175, n: 340, cards: 860, size: .086, prof: dome, seed: 11 },
  { kind: 0, leaf: 1, bark: 10, H: 11, rx: .29, base: .24, leader: .56, rt: .0165, n: 360, cards: 940, size: .074, prof: egg, seed: 29 },
  { kind: 0, leaf: 0, bark: 8, H: 17, rx: .36, base: .24, leader: .33, rt: .0205, n: 420, cards: 1050, size: .070, prof: dome, seed: 41 },
  { kind: 1, leaf: 2, bark: 9, H: 9.5, rx: .195, base: .20, leader: .80, rt: .0095, n: 280, cards: 780, size: .074, prof: egg, droop: .8, seed: 53 },
  { kind: 1, leaf: 2, bark: 10, H: 8.5, rx: .205, base: .18, leader: .70, rt: .0115, n: 300, cards: 800, size: .078, prof: flame, up: .7, seed: 61 },
  { kind: 1, leaf: 2, bark: 9, H: 12, rx: .17, base: .24, leader: .84, rt: .0095, n: 280, cards: 780, size: .066, prof: egg, droop: 1.1, seed: 73 },
  { kind: 2, leaf: 3, bark: 11, H: 13, rx: .19, base: .10, rt: .0125, whorls: 21, size: .088, seed: 83 },
  { kind: 2, leaf: 3, bark: 11, H: 11, rx: .235, base: .07, rt: .0135, whorls: 17, size: .105, seed: 97 },
  { kind: 3, leaf: 4, bark: 10, H: 1.9, rx: .60, base: .02, leader: .20, stems: 5, lean: 1.2, rt: .011, n: 150, cards: 420, size: .19, prof: mound, seed: 101 },
  { kind: 3, leaf: 4, bark: 10, H: 2.1, rx: .50, base: .02, leader: .24, stems: 4, lean: .9, rt: .011, n: 150, cards: 400, size: .175, prof: t => mound(t) * (.86 + .14 * Math.sin(t * 9)), seed: 113 },
  { kind: 3, leaf: 4, bark: 10, H: 6.5, rx: .37, base: .14, leader: .34, stems: 5, lean: .42, rt: .0085, n: 300, cards: 720, size: .088, prof: vase, seed: 127 },
];
/** Radius at the foot of the trunk in metres; low shrubs have none worth hitting. */
export const trunkRadius = (kind, h) => kind === 3 ? 0 : h * [.0175, .0100, .0130][kind];

function skeleton(R, o) {
  const P = [], par = [], kids = [], D = o.H < 3 ? .07 : .036, node = (x, y, z, p) => { P.push([x, y, z]); par.push(p); kids.push([]); if (p >= 0) kids[p].push(P.length - 1); return P.length - 1; }, wob = () => (R() - .5) * (o.stems ? .5 : .16);
  for (let s = 0, n = o.stems || 1; s < n; s++) {
    const a = s / n * TAU + R(), l = o.stems ? o.lean * (.5 + .8 * R()) : 0; const top = o.leader * (o.stems ? .8 + .4 * R() : 1); let dx = Math.cos(a) * l, dz = Math.sin(a) * l, x = dx * .06, z = dz * .06, p = -1;
    for (let y = -D * .5; y < top; y += D) { p = node(x, y, z, p); x += dx * D; z += dz * D; dx = dx * .97 + wob() * .5; dz = dz * .97 + wob() * .5; }
  }
  const A = []; while (A.length < o.n) { const t = R(), q = o.prof(t); if (R() > q * q + .12) continue; const r = q * o.rx * Math.pow(R(), .40), a = R() * TAU; A.push([Math.cos(a) * r, o.base + (1 - o.base) * t * .985, Math.sin(a) * r]); }
  const near = A.map(() => 0), dist = A.map(() => 1e9), kill = Math.pow(D * 1.9, 2); let from = 0;
  for (let it = 0; it < 110 && A.length; it++) {
    for (let k = 0; k < A.length; k++) for (let j = from; j < P.length; j++) { const p = P[j], q = A[k], d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; if (d < dist[k]) { dist[k] = d; near[k] = j; } }
    from = P.length; const pull = new Map();
    for (let k = A.length - 1; k >= 0; k--) { if (dist[k] < kill) { const e = A.length - 1; A[k] = A[e]; near[k] = near[e]; dist[k] = dist[e]; A.pop(); near.pop(); dist.pop(); continue; } const v = norm(mad(A[k], P[near[k]], -1)), s = pull.get(near[k]); if (s) { s[0] += v[0]; s[1] += v[1]; s[2] += v[2]; } else pull.set(near[k], v); }
    for (const [j, s] of pull) {
      const v = norm(s), q = P[j], back = par[j] >= 0 ? norm(mad(q, P[par[j]], -1)) : [0, 1, 0]; let d = norm([v[0] + back[0] * .45 + wob(), v[1] + back[1] * .45 + (o.up || .12), v[2] + back[2] * .45 + wob()]); const e = mad(q, d, D);
      if (kids[j].length < 3 && kids[j].every(c => Math.hypot(P[c][0] - e[0], P[c][1] - e[1], P[c][2] - e[2]) > D * .4)) node(...e, j);
    }
    if (from === P.length) break;
  }
  return { P, par, kids };
}

class Geo {
  constructor() { this.p = []; this.n = []; this.c = []; this.t = []; this.u = []; this.i = []; }
  v(p, n, c, rank, ty, ao, flex, rnd, u, v, keep) { this.p.push(...p); this.n.push(...n); this.c.push(...c, rank); this.t.push(ty, clamp(ao) * 255, clamp(flex) * 255, rnd * 255); this.u.push(u, v, keep); return this.p.length / 3 - 1; }
  done() {
    const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n); g.setAttribute('position', f(this.p, 3)); g.setAttribute('aCtr', f(this.c, 4)); g.setAttribute('aU', f(this.u, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.n.map(x => Math.round(clamp(x, -1, 1) * 127))), 3, true)); g.setAttribute('aT', new THREE.BufferAttribute(new Uint8Array(this.t), 4, true)); g.setIndex(this.i); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .5, 0), 1); return g;
  }
}

/** Tapered tube along a chain of points, scaled towards its axis when the detail level drops it. */
function tube(g, pts, rad, sides, rank, bark, ao, flex, ph, keep, flare) {
  let ref = Math.abs(norm(mad(pts[1], pts[0], -1))[1]) > .8 ? [1, 0, 0] : [0, 1, 0], len = 0, prev = 0;
  for (let k = 0; k < pts.length; k++) {
    const t = norm(mad(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(k - 1, 0)], -1)), b = norm(cross(t, ref)), n = cross(b, t); ref = n; if (k) len += Math.hypot(...mad(pts[k], pts[k - 1], -1));
    const base = g.p.length / 3;
    for (let s = 0; s <= sides; s++) { const a = s / sides * TAU, c = Math.cos(a), d = Math.sin(a), f = flare ? 1 + Math.exp(-Math.max(0, pts[k][1]) / .012) * (.34 + .22 * Math.cos(a * 5 + 1)) : 1, w = [n[0] * c + b[0] * d, n[1] * c + b[1] * d, n[2] * c + b[2] * d]; g.v(mad(pts[k], w, rad[k] * f), w, pts[k], rank, bark, ao(pts[k]), flex[k], ph[k], s / sides, len, keep); }
    if (k) for (let s = 0; s < sides; s++) { const p = prev + s, q = base + s; g.i.push(p, q, p + 1, p + 1, q, q + 1); }
    prev = base;
  }
}

const LEVEL = [{ keep: 1, sides: [9, 6, 4, 3], step: [1, 2, 3], min: 0 }, { keep: .30, sides: [6, 4, 3, 3], step: [2, 3, 4], min: .24 }, { keep: .07, sides: [4, 3, 3, 3], step: [5, 6, 6], min: .55 }, { keep: .028, sides: [3], step: [99], min: 2 }];
/** Four meshes of one tree, each a subset of the one before. */
export function growTree(o) {
  const R = seeded(o.seed), G = LEVEL.map(() => new Geo()), cards = [], mid = o.base + (1 - o.base) * (o.kind === 3 && o.H < 3 ? .25 : .46), ry = (1 - o.base) * .56;
  const depth = p => Math.hypot(p[0] / o.rx, (p[1] - mid) / ry, p[2] / o.rx), ao = p => p[1] < o.base * .8 ? 1 : lerp(.42, 1, clamp(depth(p) - .15));
  const limb = (pts, rad, flex, ph, root) => {
    const rk = rad[0] / o.rt, rank = root || rk > .5 ? 0 : rk > .2 ? .08 + .2 * (.5 - rk) / .3 : .32 + .5 * (1 - rk / .2);
    LEVEL.forEach((L, l) => {
      if (l && !root && rk < L.min || l > 1 && o.H < 3) return; const c = rk > .5 ? 0 : rk > .22 ? 1 : rk > .1 ? 2 : 3, st = L.step[Math.min(2, c)], id = []; for (let k = 0; k < pts.length - 1; k += st) id.push(k); id.push(pts.length - 1);
      tube(G[l], id.map(k => pts[k]), id.map(k => rad[k]), L.sides[c], rank, o.bark, ao, id.map(k => flex[k]), id.map(k => ph[k]), L.keep, root && l < 2);
    });
  };
  if (o.whorls) {                                                                    // conifer: straight stem, whorls of drooping boughs
    const st = [...Array(14).keys()].map(k => [Math.sin(k * 1.3) * .004, k / 13 * .985 - (k ? 0 : .02), Math.cos(k * 1.7) * .004]); limb(st, st.map(p => o.rt * Math.pow(1.02 - Math.max(0, p[1]), .85)), st.map(() => 0), st.map(() => 0), true);
    for (let w = 0; w < o.whorls; w++) {
      const t = (w + R() * .5) / o.whorls, y = o.base + (.965 - o.base) * t, n = 5 + (R() * 2 | 0), a0 = R() * TAU;
      for (let b = 0; b < n; b++) {
        const a = a0 + b / n * TAU + (R() - .5) * .3, l = o.rx * Math.pow(1 - t, .82) * (.82 + .3 * R()) + .018, up = lerp(-.12, .55, t * t), ph = .05 + .95 * R(), pts = [], out = [Math.cos(a), 0, Math.sin(a)];
        for (let k = 0; k <= 4; k++) { const s = k / 4; pts.push([out[0] * l * s, y + l * (up * s - .42 * s * s * (1 - t) + .22 * s * s * s), out[2] * l * s]); }
        limb(pts, pts.map((_, k) => (.0034 * (1 - t) + .0010) * (1.08 - k / 4)), pts.map((_, k) => k / 4 * .8), pts.map(() => ph), false);
        const m = Math.max(3, Math.round(l / o.size * 3.6));
        for (let k = 0; k < m; k++) { const s = (k + .7) / m, i = Math.min(3, s * 4 | 0), q = pts[i].map((v, c) => lerp(v, pts[i + 1][c], s * 4 - i)), side = k % 2 ? 1 : -1, hang = k % 5 < 2 && q[1] > o.size * 1.3; const ax = norm([out[0] - out[2] * side * (hang ? .1 : .55), hang ? -.75 : -.10 - .25 * R(), out[2] + out[0] * side * (hang ? .1 : .55)]); cards.push({ q, ax, n: hang ? norm([-out[2], .15, out[0]]) : norm([out[0] * .35 + (R() - .5) * .5, 1, out[2] * .35 + (R() - .5) * .5]), size: o.size * (.8 + .4 * R()) * (1.05 - .35 * t), flex: s * .8, ph }); }
      }
    }
    for (let k = 0; k < 22; k++) { const a = k * 2.4, y = .80 + k * .0085; cards.push({ q: [0, y, 0], ax: norm([Math.cos(a), .4 + k * .06, Math.sin(a)]), n: norm([-Math.cos(a) * .4 + Math.sin(a) * (k % 2), 1, -Math.sin(a) * .4 - Math.cos(a) * (k % 2)]), size: o.size * (1.0 - k * .018), flex: .1, ph: .3 }); }
  } else {
    const { P, par, kids } = skeleton(R, o), N = P.length, w = new Float32Array(N), big = new Int32Array(N).fill(-1), rad = new Float32Array(N), flex = new Float32Array(N), ph = new Float32Array(N), root = new Int32Array(N);
    for (let j = N - 1; j >= 0; j--) { if (!kids[j].length) w[j] = 1; else for (const c of kids[j]) { w[j] += w[c]; if (big[j] < 0 || w[c] > w[big[j]]) big[j] = c; } }
    for (let it = 0; it < 2; it++) { const Q = P.map(p => p); for (let j = 0; j < N; j++) if (par[j] >= 0 && big[j] >= 0) P[j] = P[j].map((v, c) => v * .5 + (Q[par[j]][c] + Q[big[j]][c]) * .25); }
    for (let j = 0; j < N; j++) {
      const p = par[j]; root[j] = p < 0 ? j : root[p]; const W = w[root[j]], f = w[j] / W; rad[j] = o.rt * Math.max(.05, Math.pow(f, .52)) * (p < 0 ? 1 : 1 - .18 * clamp(P[j][1]));
      flex[j] = Math.max(0, 1 - Math.sqrt(f / .14)); ph[j] = f > .14 ? 0 : p >= 0 && w[p] / W <= .14 ? ph[p] : .05 + .95 * R();
    }
    for (let j = 0; j < N; j++) {
      if (par[j] >= 0 && big[par[j]] === j) continue; const ids = par[j] >= 0 ? [par[j]] : []; for (let k = j; k >= 0; k = big[k]) ids.push(k); if (ids.length < 2) continue;
      const r = ids.map(k => Math.min(rad[k], rad[j] * 1.1)); r[r.length - 1] *= .4; limb(ids.map(k => P[k]), r, ids.map(k => flex[k]), ids.map(k => ph[k]), par[j] < 0);
    }
    // leaf cards on the thin twigs, denser towards the light
    const twig = []; for (let j = 0; j < N; j++) if (w[j] <= 3 && par[j] >= 0 && P[j][1] > o.base * .7) twig.push(j);
    for (let k = twig.length - 1; k > 0; k--) { const i = R() * (k + 1) | 0; [twig[k], twig[i]] = [twig[i], twig[k]]; }
    for (let k = 0; k < o.cards; k++) {
      const j = twig[k < twig.length ? k : R() * twig.length | 0], q = P[j], out = norm([q[0] / o.rx, (q[1] - mid) / ry, q[2] / o.rx]), d = norm(mad(q, P[par[j]], -1)), r = [R() - .5, R() - .5, R() - .5], dr = o.droop || 0;
      const ax = norm([d[0] * .7 + out[0] * .6 + r[0] * 1.5, d[1] * .7 + out[1] * .5 + r[1] * 1.3 - .12 - dr * (.5 + R()), d[2] * .7 + out[2] * .6 + r[2] * 1.5]); cards.push({ q: mad(q, r, o.size * .5), ax, n: norm([out[0] * .7 + (R() - .5) * 1.5, out[1] * .5 + .45 + (R() - .5) * 1.3, out[2] * .7 + (R() - .5) * 1.5]), size: o.size * (.78 + .44 * R()), flex: flex[j], ph: ph[j] });
    }
  }
  // order the cards so that every prefix covers the crown evenly
  const M = cards.length, few = Math.ceil(M * .36), pick = [], C = c => mad(c.q, c.ax, c.size * .42);
  for (let k = 0; k < M; k++) { let best = k + (R() * (M - k) | 0); if (k < few && k) { let bd = -1; for (let s = 0; s < 14; s++) { const i = k + (R() * (M - k) | 0), a = C(cards[i]); let d = 1e9; for (let j = Math.max(0, k - 160); j < k; j++) { const b = pick[j]; d = Math.min(d, (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2); } if (d > bd) { bd = d; best = i; } } } [cards[k], cards[best]] = [cards[best], cards[k]]; pick.push(C(cards[k])); }
  cards.forEach((c, k) => {
    const rank = (k + .5) / M, m = C(c), side = norm(cross(c.ax, c.n)), n = cross(side, c.ax), h = c.size / 2, flip = R() < .5 ? 1 : -1, tw = (R() - .5) * .3, face = dot(n, [m[0], m[1] - mid, m[2]]) < 0 ? -1 : 1, sh = lerp(.34, 1, clamp(depth(m) * 1.25 - .28)) * lerp(.74, 1, clamp((m[1] - o.base) / (1 - o.base) * 1.6));
    LEVEL.forEach((L, l) => {
      if (l && rank > L.keep * 1.15) return; const g = G[l], id = [];
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = mad(mad(mad(m, side, a * h), c.ax, b * h), n, a * b * tw * h), e = norm([p[0] / (o.rx * o.rx), (p[1] - mid) / (ry * ry), p[2] / (o.rx * o.rx)]);
        id.push(g.v(p, norm([e[0] + n[0] * face * .30, e[1] + n[1] * face * .30 + .18, e[2] + n[2] * face * .30]), m, rank, o.leaf, sh, c.flex, c.ph, (a * flip + 1) / 2, (b + 1) / 2, L.keep));
      }
      g.i.push(id[0], id[1], id[2], id[0], id[2], id[3]);
    });
  });
  return G.map(g => g.done());
}

// ---- shaders
const uEye = { value: new THREE.Vector3() }, uSeason = { value: 0 }, uLodK = { value: 1 }, uLodLow = { value: 0 };
const HEAD = /* glsl */`
attribute vec4 aCtr, aT; attribute vec3 aU; uniform vec3 uEye; uniform float uRain, uSeason, uLodK, uLodLow; flat varying vec4 vT; varying vec4 vP;
vec3 treeAt( vec3 p ) {
  mat3 M = mat3( instanceMatrix ); vec3 O = instanceMatrix[ 3 ].xyz; float H = length( M[ 1 ] ), tr = fract( sin( dot( O.xz, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ), ty = floor( aT.x * 255. + .5 );
  bool leaf = ty < 7.5, ever = ty == 3. || ( ty == 4. && tr > .55 );                          // conifers, and shrubs that keep their leaves
  float q = max( distance( uEye, O ) * pow( 10. / H, .7 ) * uLodK, uLodLow ), keep = min( aU.z, pow( 12. / max( q, 12. ), 1.156 ) );
  float g = clamp( .55 + .45 * sin( uTime * .37 + O.x * .017 ) * sin( uTime * .23 + O.z * .013 ) + .35 * sin( uTime * .9 + O.x * .05 ), .12, 1.3 ) * ( 1. + 1.3 * uRain ), ph = tr * 6.28, bp = aT.w * 40. + ph;
  if ( leaf ) {
    float rank = aCtr.w / ( ever || uSeason < .5 || uSeason > 2.5 ? 1. : uSeason < 1.5 ? .8 : mix( .75, .42, keep ) ), s = smoothstep( rank, rank * 1.14, keep * 1.14 ) * pow( keep, - .45 ); vec3 o = p - aCtr.xyz;
    p = aCtr.xyz + o * s - normalize( aCtr.xyz - vec3( 0., .55, 0. ) ) * max( 0., s - 1. ) * length( o ) * .5;
    p += normal * aU.y * sin( uTime * 7. + bp * 3. + aU.x * 2.5 ) * .0016 * g;
    float cell = ty == 4. && tr > .55 ? 7. : ty; if ( uSeason > 1.5 && uSeason < 2.5 && ! ever ) cell = 5.; if ( uSeason > 2.5 && fract( tr * 7.7 ) < .3 && ( ty == 2. || ty == 4. ) && ! ever ) cell = 6.;
    vT = vec4( cell, tr, aT.w, ever ? 1. : 0. ); vP = vec4( ( vec2( mod( cell, 4. ), floor( cell / 4. ) ) + clamp( aU.xy, .006, .994 ) ) / vec2( 4., 2. ), aT.y, aT.z );
  } else {
    float rank = max( aCtr.w, .001 ); p = aCtr.xyz + ( p - aCtr.xyz ) * smoothstep( rank, rank * 1.14, keep * 1.14 );
    vT = vec4( ty, tr, aT.w, 0. ); vP = vec4( aU.x, aU.y * H, aT.y, aT.z );
  }
  p += normalize( vec3( .8, 0., .6 ) * M ) * p.y * p.y * ( .6 + .5 * sin( uTime * 1.3 + ph + O.x * .04 ) ) * .005 * g;
  return p + vec3( sin( uTime * 2.1 + bp ), .7 * sin( uTime * 2.7 + bp * 1.7 ), cos( uTime * 1.8 + bp * 1.3 ) ) * aT.z * .0042 * g;
}`;

function treeMaterial(leaves) {
  // leaf edges use coverage from alpha; the alpha written to the picture stays 1 because the picture stores road shine there
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide, alphaTest: .5, alphaToCoverage: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
  return patch(m, 'tree', {
    vHead: HEAD, vMain: 'transformed = treeAt( transformed );',
    fHead: /* glsl */`uniform sampler2D uLeaf; uniform float uSeason; flat varying vec4 vT; varying vec4 vP; vec3 gTrans = vec3( 0. ), gTilt = vec3( 0. ); float gRough = .8, gBump = 0.;
      const vec3 LA[ 8 ] = vec3[ 8 ]( vec3( .075, .120, .026 ), vec3( .055, .105, .020 ), vec3( .078, .125, .026 ), vec3( .020, .046, .021 ), vec3( .050, .092, .020 ), vec3( .075, .055, .042 ), vec3( .090, .140, .030 ), vec3( .026, .062, .017 ) );
      const vec3 LB[ 8 ] = vec3[ 8 ]( vec3( .130, .180, .042 ), vec3( .115, .170, .034 ), vec3( .150, .195, .048 ), vec3( .048, .082, .034 ), vec3( .100, .150, .034 ), vec3( .110, .085, .065 ), vec3( .140, .190, .050 ), vec3( .062, .110, .028 ) );`,
    color: /* glsl */`
      bool leaf = vT.x < 7.5; float tr = vT.y, tr2 = fract( tr * 57.31 ), tr3 = fract( tr * 131.7 ), dist = length( cameraPosition - vW ), near = 1. - smoothstep( 16., 42., dist ); vec3 dX = dFdx( vW ), dY = dFdy( vW ), wn0 = normalize( ( vec4( vNormal, 0. ) * viewMatrix ).xyz );
      if ( leaf ) {
        vec4 t = texture2D( uLeaf, vP.xy ); vec3 gn = cross( dX, dY ); float eo = abs( dot( gn, cameraPosition - vW ) ) / max( length( gn ) * dist, 1e-12 );
        float a = t.a * mix( 1., smoothstep( .04, .28, eo ), near );                          // cards seen edge-on fade out
        vec3 c = mix( LA[ int( vT.x ) ], LB[ int( vT.x ) ], t.g ) * vec3( .80 + .44 * tr2, 1., 1.15 - .5 * tr2 ) * ( .84 + .32 * tr3 ); vec3 lit = vec3( 1.5, 1.7, .7 );
        if ( uSeason > .5 && uSeason < 1.5 && vT.w < .5 ) { vec3 au = tr2 < .38 ? vec3( .47, .29, .035 ) : tr2 < .66 ? vec3( .43, .15, .025 ) : tr2 < .9 ? vec3( .25, .090, .030 ) : c; c = mix( c, au * ( .65 + .6 * t.g ), smoothstep( 0., .45, t.g + tr3 * .9 - .35 ) ); lit = vec3( 1.5, 1.35, 1. ); }
        if ( uSeason > 2.5 && vT.w < .5 ) c *= vec3( 1.45, 1.35, 1.1 );
        if ( vT.x == 6. ) { c = mix( c, tr2 < .5 ? vec3( .74, .68, .66 ) : vec3( .70, .37, .45 ), t.b ); lit = vec3( 1.1 ); } else c = mix( c, vec3( .095, .072, .050 ), t.b );
        if ( vT.x == 5. ) lit = vec3( 0. ); c *= t.r * 2. * mix( 1., .72, uWet );
        float sn = uSnow * smoothstep( - .05, .55, wn0.y + ( noise( vW.xz * 2.3 + vW.y ) - .5 ) * 1.1 ) * ( vT.x == 5. ? .75 : .92 ); c = mix( c, vec3( .80, .83, .88 ), sn ); gSnow = sn;
        gTrans = c * lit * ( 1. - sn ); gTilt = ( fract( t.g * vec3( 17.3, 31.7, 53.1 ) ) - .5 ) * .75 * near; gRough = mix( mix( .60, .34, uWet ), .85, sn ); gAO = vP.z; diffuseColor = vec4( c, a ); gEmit = gTrans * uFogSky * ( .09 + .16 * vP.z );      // sky light through the leaves
      } else {
        float m = abs( vP.x * 2. - 1. ), v = vP.y, thin = vP.w, nb = 1. - smoothstep( 14., 34., dist ), s0 = tr * 40.; vec3 c;
        if ( vT.x == 8. ) {                                                                   // plane: flaking patches
          float n1 = noise( vec2( m * 4.6 + s0, v * 2.4 ) ), n2 = noise( vec2( m * 6.5 + 9., v * 3.3 + s0 ) ); c = mix( vec3( .27, .26, .165 ), vec3( .50, .46, .34 ), smoothstep( .47, .53, n1 ) ); float d = smoothstep( .55, .61, n2 ); c = mix( c, vec3( .150, .130, .090 ), d ); gBump = ( d + smoothstep( .47, .53, n1 ) * - .6 ) * .004;
        } else if ( vT.x == 9. ) {                                                            // birch: white with dark bands
          float l = smoothstep( .62, .70, noise( vec2( m * 2.6 + s0, v * 24. ) ) ); c = mix( vec3( .64, .62, .57 ), vec3( .055, .048, .042 ), l * .9 ); c = mix( c, vec3( .075, .065, .055 ), smoothstep( .45, .62, noise( vec2( m * 9. + s0, v * 2.6 ) ) + .5 - v * .45 ) ); c = mix( c, vec3( .11, .068, .052 ), smoothstep( .25, .6, thin ) ); gBump = - l * .003;
        } else {                                                                              // furrowed bark
          float f = smoothstep( .28, .64, noise( vec2( m * 15. + noise( vec2( m * 3. + s0, v * 2.2 ) ) * 3. + s0, v * 3.4 ) ) ); c = vT.x == 11. ? mix( vec3( .060, .038, .027 ), vec3( .170, .108, .075 ), f ) : mix( vec3( .052, .044, .036 ), vec3( .165, .145, .118 ), f ); gBump = f * .012 * ( 1. - thin );
        }
        c = mix( c, vec3( .085, .110, .040 ), .4 * smoothstep( .2, .9, - wn0.z ) * smoothstep( .4, .7, noise( vec2( m * 5., v * 1.7 + s0 ) ) ) ); c *= mix( .62, 1., smoothstep( 0., .5, v + .2 * m ) ) * mix( 1., .6, uWet );
        float sn = uSnow * smoothstep( .25, .7, wn0.y + ( noise( vW.xz * 3. ) - .5 ) * .5 ); c = mix( c, vec3( .80, .83, .88 ), sn ); gSnow = sn; gBump *= nb * ( 1. - sn ); gRough = mix( .92, .5, uWet * ( 1. - sn ) ); gAO = vP.z; diffuseColor = vec4( c, 1. );
      }`,
    rough: 'roughnessFactor = gRough;',
    normal: /* glsl */`if ( leaf ) normal = normalize( normalize( vNormal ) + gTilt ); else {
        vec3 r1 = cross( dY, wn0 ), r2 = cross( wn0, dX ); float det = dot( dX, r1 ); vec3 nw = normalize( max( abs( det ), 1e-12 ) * wn0 - sign( det ) * ( dFdx( gBump ) * r1 + dFdy( gBump ) * r2 ) ); normal = normalize( ( viewMatrix * vec4( nw, 0. ) ).xyz ); }`,
    after: /* glsl */`
      #if NUM_DIR_LIGHTS > 0
        if ( leaf ) { float bk = max( 0., dot( normalize( vW - cameraPosition ), uSunDir ) ); gl_FragColor.rgb += gTrans * directionalLights[ 0 ].color * sunShadow * ( .045 + .30 * bk * bk * bk ) * gAO; }
      #endif
      gRefl = 1. - diffuseColor.a;`,
  }, { uLeaf: { value: leaves }, uEye, uSeason, uLodK, uLodLow });
}

function depthMaterial(leaves) {
  const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, alphaTest: .5 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uTime: U.uTime, uRain: U.uRain, uLeaf: { value: leaves }, uEye, uSeason, uLodK, uLodLow });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime;\n${HEAD}`).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = treeAt( transformed );');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uLeaf; flat varying vec4 vT; varying vec4 vP;').replace('#include <map_fragment>', 'if ( vT.x < 7.5 ) diffuseColor.a = texture2D( uLeaf, vP.xy ).a;');
  };
  m.customProgramCacheKey = () => 'treeDepth'; return m;
}

export function buildTrees(scene, world) {
  const leaves = leafAtlas(), mat = treeMaterial(leaves), depth = depthMaterial(leaves), rows = world.props.trees, F = new Field(scene, rows.length, 6);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), far = [[], [], [], []];
  const meshes = KINDS.map(growTree); KINDS.forEach((k, i) => F.type(meshes[i].map((geo, l) => ({ geo, mat, depth, far: [36, 126, 280, k.H < 3 ? 1250 : 1e9][l], cast: l < 3 ? 130 : 0, trim: l === 2 ? 185 : 0 }))));
  for (const [x, z, h, kind] of rows) {
    const h0 = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1, h1 = h0 * 97.31 % 1, h2 = h0 * 331.7 % 1; let v;
    if (kind === 0) v = h < 9.2 ? (h1 < .65 ? 0 : 1) : h < 14 ? (h1 < .5 ? 1 : 2) : h1 < .7 ? 3 : 2; else if (kind === 1) v = h > 11 ? (h1 < .6 ? 6 : 5) : h1 < .45 ? 4 : 5; else if (kind === 2) v = h1 < .55 ? 7 : 8; else v = h > 3.2 ? 11 : h1 < .5 ? 9 : 10;
    const o = KINDS[v]; let w = .92 + .2 * h2; for (const f of [1, .8, .62]) { w = (.92 + .2 * h2) * f; if (!world.blocked(x, z, o.rx * h * w * .85)) break; }      // crowns stop at house walls
    m4.compose(p.set(x, world.groundY(x, z) - .04, z), q.setFromEuler(eu.set((h1 - .5) * .06, h2 * TAU, (h0 - .5) * .06)), s.set(h * w, h, h * w)); F.add(v, m4, h * .5, Math.pow(10 / h, .7));
    if (h > 3) far[kind].push(m4.clone());
  }
  F.build();
  // the widest cascade is redrawn only every 70 m: every tree goes in, in its simplest form
  far.forEach((list, kind) => {
    const n = list.length; if (!n) return; const m = new THREE.InstancedMesh(meshes[[2, 5, 7, 11][kind]][3].clone(), mat, n); list.forEach((x, i) => m.setMatrixAt(i, x));
    m.customDepthMaterial = depth; m.castShadow = true; m.frustumCulled = false; m.boundingSphere = new THREE.Sphere(); slim(m.geometry); m.matrixAutoUpdate = false; m.count = 0; m.renderOrder = 1; m.onBeforeShadow = (r, o, c, sc) => { m.count = sc.right > 300 ? n : 0; }; m.onAfterShadow = () => { m.count = 0; }; scene.add(m);
  });
  meshes.flat().forEach(slim); meshes.length = far.length = 0;
  return {
    field: F,
    update(dt, camera, state) {
      F.move = 6 + Math.min(14, (state?.high || 0) * .3); camera.getWorldPosition(uEye.value); // at flying speed the leaves of near trees would sprout in front of your eyes: they stay as sparse as distant ones until you slow down
      const want = 200 * clamp(((state?.fast || 0) - 22) / 40) * clamp(((state?.high || 0) - 5) / 15), low = uLodLow.value += clamp(want - uLodLow.value, -70 * dt, 260 * dt); if (Math.abs(low - F.low) > 8 || low !== F.low && (low === want)) { F.low = low; F.dirty = true; }
      if (low < 20) F.k = lerp(F.k, clamp(F.atK * Math.sqrt(F.near / 34), 1, 2), Math.min(1, dt * .6)); uLodK.value = F.k; F.update(camera);     // a wood simplifies sooner than a street
    },
    season(name) { uSeason.value = Math.max(0, ['summer', 'autumn', 'winter', 'spring'].indexOf(name)); },
  };
}
