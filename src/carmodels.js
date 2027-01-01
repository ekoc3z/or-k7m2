// Car bodies made in code: a smooth solid per type (bonnet, raked screen, tumblehome, shoulder, arches), skinned with a grid,
// and drawn on with distance-field masks (glass, shut lines, lamps, grille, plates), so one material and one draw serve a whole type.
// Car space: x forward, y up, z right, origin on the ground in the middle of the car.
import * as THREE from 'three';
import { U, patch, clamp, lerp, smooth } from './common.js';

export const HATCH = 0, SALOON = 1, ESTATE = 2, SUV = 3, VAN = 4, BUS = 5;
// Lengths along the car are measured from the nose. nose/tail: height -> set-back; deck: bonnet, belt, boot; roof: centre line.
// screen/rear: [foot, height, head, height]; fa = front axle, R wheel, Ra arch, glass: window edges along the side.
const SPEC = [
  { L: 4.28, hw: .893, H: 1.462, fa: .86, wb: 2.62, R: .318, Ra: .37, sill: .19, belt: .935, spokes: 5,
    nose: [[.14, .16], [.24, .05], [.40, .004], [.54, 0], [.66, .018], [.76, .06], [.86, .18], [1, .4]], tail: [[.14, .16], [.27, .05], [.44, .004], [.60, .006], [.70, .05], [.86, .075], [1.02, .11]],
    deck: [[0, .70], [.10, .775], [.30, .832], [.60, .885], [.95, .93], [1.22, .952], [1.6, .925], [3.3, .955], [4.28, .965]], screen: [1.08, .945, 2.06, 1.40],
    roof: [[1.5, 1.345], [2.06, 1.425], [2.5, 1.46], [3.05, 1.448], [3.5, 1.405], [3.95, 1.335], [4.3, 1.27]], rear: [3.90, 1.315, 4.15, .985], b: 2.42, c: [3.30, 3.42], q: [3.50, 3.74], inset: .098, tum: .30 },
  { L: 4.72, hw: .915, H: 1.442, fa: .84, wb: 2.85, R: .328, Ra: .38, sill: .185, belt: .93, spokes: 10,
    nose: [[.14, .17], [.24, .055], [.40, .005], [.54, 0], [.65, .018], [.74, .06], [.84, .18], [1, .4]], tail: [[.14, .17], [.27, .055], [.46, .004], [.64, .008], [.78, .04], [.94, .06], [1.1, .13]],
    deck: [[0, .68], [.10, .755], [.35, .82], [.70, .872], [1.05, .915], [1.38, .942], [1.8, .915], [3.5, .955], [4.05, 1.0], [4.5, 1.005], [4.72, .985]], screen: [1.24, .93, 2.26, 1.375],
    roof: [[1.7, 1.32], [2.26, 1.405], [2.7, 1.44], [3.15, 1.425], [3.6, 1.355], [4.0, 1.26]], rear: [3.40, 1.372, 4.12, 1.005], b: 2.60, c: [3.36, 3.48], q: null, inset: .10, tum: .32 },
  { L: 4.77, hw: .915, H: 1.468, fa: .85, wb: 2.84, R: .328, Ra: .38, sill: .19, belt: .935, spokes: 7, rails: true,
    nose: [[.14, .17], [.24, .055], [.40, .005], [.54, 0], [.65, .018], [.74, .06], [.84, .18], [1, .4]], tail: [[.14, .16], [.27, .05], [.45, .004], [.62, .006], [.74, .04], [.90, .065], [1.05, .10]],
    deck: [[0, .69], [.10, .76], [.35, .825], [.70, .878], [1.05, .92], [1.34, .947], [1.8, .92], [3.5, .955], [4.77, .985]], screen: [1.20, .935, 2.20, 1.395],
    roof: [[1.7, 1.345], [2.2, 1.425], [2.65, 1.466], [3.3, 1.458], [3.9, 1.425], [4.4, 1.365], [4.8, 1.30]], rear: [4.24, 1.36, 4.62, 1.0], b: 2.56, c: [3.40, 3.52], q: [3.60, 4.20], inset: .10, tum: .30 },
  { L: 4.46, hw: .927, H: 1.655, fa: .87, wb: 2.67, R: .352, Ra: .412, sill: .26, belt: 1.075, spokes: 5, rails: true, clad: true,
    nose: [[.18, .16], [.30, .045], [.48, .004], [.70, 0], [.84, .018], [.94, .06], [1.03, .17], [1.2, .4]], tail: [[.18, .15], [.33, .045], [.52, .004], [.74, .008], [.86, .045], [1.02, .07], [1.2, .11]],
    deck: [[0, .87], [.10, .94], [.30, .995], [.70, 1.042], [1.05, 1.07], [1.30, 1.085], [1.7, 1.065], [3.4, 1.095], [4.46, 1.115]], screen: [1.12, 1.08, 1.98, 1.575],
    roof: [[1.5, 1.52], [1.98, 1.605], [2.45, 1.652], [3.1, 1.642], [3.7, 1.60], [4.15, 1.54], [4.5, 1.48]], rear: [3.98, 1.53, 4.30, 1.125], b: 2.44, c: [3.32, 3.44], q: [3.52, 3.86], inset: .10, tum: .27 },
  { L: 5.30, hw: .99, H: 1.975, fa: .95, wb: 3.10, R: .345, Ra: .405, sill: .23, belt: 1.12, spokes: 6,
    nose: [[.16, .15], [.28, .045], [.45, .004], [.66, 0], [.82, .03], [.93, .08], [1.05, .2], [1.3, .5]], tail: [[.16, .12], [.30, .04], [.48, .004], [.62, .012], [.80, .03], [2, .035]],
    deck: [[0, .86], [.10, .945], [.30, 1.03], [.58, 1.105], [.85, 1.145], [1.2, 1.13], [5.3, 1.13]], screen: [.74, 1.13, 1.56, 1.83],
    roof: [[1.2, 1.80], [1.56, 1.885], [2.05, 1.955], [3.0, 1.975], [4.5, 1.965], [5.3, 1.935]], rear: [5.18, 1.94, 5.235, 1.13], b: 2.18, c: null, q: null, inset: .045, tum: .115, rg: .16 },
  { L: 12.0, hw: 1.275, H: 3.02, fa: 2.72, wb: 5.95, R: .478, Ra: .56, sill: .31, belt: 2.55, spokes: 0, box: true,
    nose: [[.25, .10], [.40, .02], [.60, 0], [1.1, .015], [1.9, .09], [2.6, .19], [3.02, .27]], tail: [[.25, .08], [.45, .01], [1.2, 0], [2.4, .05], [3.0, .13]], deck: [[0, 3.0], [1, 3.02], [11, 3.02], [12, 2.98]], tum: .02 },
];
/** Outer sizes for collisions and driving: rear/front axle positions are car-space x. */
export const DIMS = SPEC.map(s => ({ halfL: s.L / 2, halfW: s.hw, height: s.H, axleF: s.L / 2 - s.fa, axleR: s.L / 2 - s.fa - s.wb, wheelR: s.R, mass: [1300, 1550, 1600, 1700, 2100, 12000][SPEC.indexOf(s)], belt: s.belt }));

/** Monotone cubic through points. */
function curve(p) {
  const n = p.length, d = [], m = new Float64Array(n);
  for (let i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]));
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]);
  m[0] = d[0]; m[n - 1] = d[n - 2];
  return x => {
    if (x <= p[0][0]) return p[0][1] + m[0] * (x - p[0][0]); if (x >= p[n - 1][0]) return p[n - 1][1] + m[n - 1] * (x - p[n - 1][0]);
    let i = 0; while (x > p[i + 1][0]) i++;
    const h = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / h, a = 1 - t;
    return a * a * ((1 + 2 * t) * p[i][1] + t * h * m[i]) + t * t * ((3 - 2 * t) * p[i + 1][1] - a * h * m[i + 1]);
  };
}
const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * .25; };
const smin = (a, b, k) => -smax(-a, -b, k);

/** Signed "inside is negative" function of the body; s from the nose, y up, z sideways. */
function solid(c) {
  const nose = curve(c.nose), tail = curve(c.tail), deck = curve(c.deck), hw = c.hw, L = c.L, ra = c.fa + c.wb;
  if (c.box) return {
    f: (s, y, z) => { z = Math.abs(z); const q = z / hw, w = hw - .035 * smooth(.9, .3, y) - c.tum * Math.max(0, y - 1); return smax(smax(z - w, y - deck(s) + .05 * q * q, .34), smax(nose(y) + .20 * q ** 5 - s, s - (L - tail(y) - .13 * q ** 6), .02), .16); },
    side: () => hw - .06, roofEdge: s => deck(s) - .2,
  };
  const roof = curve(c.roof), [cs, cy, hs, hy] = c.screen, [rs, ry, bs, by] = c.rear, kS = (hs - cs) / (hy - cy), kR = (bs - rs) / (ry - by), nS = 1 / Math.hypot(1, kS), nR = 1 / Math.hypot(1, kR), rg = c.rg ?? .13;
  const plan = curve([[0, hw - .085], [.45, hw - .03], [1.1, hw - .006], [L * .45, hw], [L - 1.2, hw - .008], [L - .5, hw - .032], [L, hw - .075]]), up = c.belt - .935;
  const body = curve([[.10, -.10], [.17, -.066], [.26, -.026], [.38, -.013], [.50, -.004], [.62 + up * .6, 0], [.72 + up * .8, -.004], [.80 + up, -.016], [.90 + up, -.052], [1.02 + up, -.11]]);
  const flare = (s, y) => { let a = 0; for (const x of [c.fa, ra]) { const r = Math.hypot(s - x, y - c.R) - c.Ra; a = Math.max(a, .016 * smooth(.13, .02, r)); } return a; };
  const base = curve([[cs, hw - c.inset - .05], [hs, hw - c.inset], [L * .62, hw - c.inset - .004], [L, hw - c.inset - (c.rg ? .012 : .10)]]);
  const side = (s, y) => { const h = Math.max(0, y - c.belt); return base(s) - c.tum * h - .13 * h * h; };
  const screen = (y, z) => { const v = Math.max(y, cy); return cs + (v - cy) * kS - .035 * Math.sin(clamp((v - cy) / (hy - cy)) * 3.14) + .17 * Math.pow(z / .68, 2.3); };
  const back = (y, z) => { const v = Math.max(y, by); return bs - (v - by) * kR - (c.rg ? .03 : .11) * Math.pow(z / .66, 2.6); };
  return {
    side, screen, back, roofEdge: s => roof(s) - .062,
    f: (s, y, z) => {
      z = Math.abs(z); const q = z / hw;
      const low = smax(smax(z - plan(s) - body(y) - flare(s, y) + .012 * smooth(.30, .38, y) * smooth(.62, .50, y) * smooth(.0, .3, Math.abs(s - c.fa) - c.Ra) * smooth(.0, .3, Math.abs(s - ra) - c.Ra), y - deck(s) + .045 * q * q, .045), smax((nose(y) + .27 * Math.pow(q, 3.5) - s), s - (L - tail(y) - .17 * Math.pow(q, 4)), .01), .055);
      if (y < c.belt - .16) return low;
      const top = smax(smax(z - side(s, y), y - roof(s) + .10 * z * z, rg), smax((screen(y, z) - s) * nS, (s - back(y, z)) * nR, .02), .075);
      return smin(low, top, .03);
    },
  };
}

const LOD = [
  { fan: [0, 14, 28, 41, 53, 64, 77, 90], arch: 9, mid: [.10, .22, .34, .46, .58, .70, .82, .92], side: [0, .10, .24, .42, .60, .78, .90, 1], top: 14, wheel: 18 },
  { fan: [0, 38, 66, 90], arch: 3, mid: [.30, .62], side: [0, .5, 1], top: 5, wheel: 10 },
  { fan: [0, 50, 90], arch: 0, mid: [.25, .5, .75], side: [0, 1], top: 4, wheel: 6 },
];
// part codes carried by every vertex, plus 16 * type
const BODY = 0, TYRE = 1, RIM = 2, DARK = 3, PAINT = 4, MIRROR = 5, TRIM = 6, DISC = 7;

function build(type, lod, out) {
  const c = SPEC[type], Q = LOD[lod], S = solid(c), X = c.L / 2, ra = c.fa + c.wb, pF = c.fa - c.Ra - .035, pR = ra + c.Ra + .035, y0 = c.box ? 1.2 : .50, far = Math.max(c.L, 6);
  const vert = (p, n, part, w) => { const l = Math.hypot(...n) || 1; out.p.push(...p); out.n.push(n[0] / l, n[1] / l, n[2] / l); out.a.push(part + 16 * type, w ? w[0] : 0, w ? w[1] : 0, w ? w[2] : 0); return out.p.length / 3 - 1; };
  const tri = (a, b, d) => { if (a !== b && b !== d && a !== d) out.i.push(a, b, d); };
  // columns: [pivot along the car, azimuth, lower edge, kind]
  const cols = [], arc = x => {
    if (!Q.arch) return; cols.push([x - c.Ra, 90, c.sill], [x - c.Ra, 90, c.R]);
    for (let i = 1; i <= Q.arch; i++) { const t = Math.PI * (1 - i / (Q.arch + 1)); cols.push([x + c.Ra * Math.cos(t), 90, c.R + c.Ra * Math.sin(t)]); }
    cols.push([x + c.Ra, 90, c.R], [x + c.Ra, 90, c.sill]);
  };
  for (const a of Q.fan) cols.push([pF, a, c.sill]); arc(c.fa);
  const m0 = c.fa + (Q.arch ? c.Ra : 0), m1 = ra - (Q.arch ? c.Ra : 0), mid = c.box && lod < 2 ? [...Q.mid, ...Q.mid.map(v => v / 2 + .5)].sort() : Q.mid;
  for (const t of mid) cols.push([lerp(m0, m1, t), 90, c.sill]); arc(ra);
  for (const a of [...Q.fan].reverse()) cols.push([pR, 180 - a, c.sill]);
  const eps = .004, grad = (s, y, z) => [-(S.f(s + eps, y, z) - S.f(s - eps, y, z)), S.f(s, y + eps, z) - S.f(s, y - eps, z), S.f(s, y, z + eps) - S.f(s, y, z - eps)];
  const rows = [], NS = 46;
  for (const [ps, az, low] of cols) {
    const ca = -Math.cos(az * Math.PI / 180), sa = Math.sin(az * Math.PI / 180);
    const hit = th => { const k = Math.cos(th), v = Math.sin(th); let a = 0, b = far; for (let i = 0; i < 17; i++) { const r = (a + b) / 2; if (S.f(ps + ca * k * r, y0 + v * r, sa * k * r) > 0) b = r; else a = r; } return (a + b) / 2; };
    const P = []; for (let i = 0; i <= NS; i++) { const th = lerp(c.box ? -.95 : -.82, Math.PI / 2, i / NS), r = hit(th); P.push([r * Math.cos(th), y0 + r * Math.sin(th), th]); }
    // the side runs up to the belt (bonnet edge at the nose); the rest is spread where the surface turns most
    const sh = Math.min(c.belt - .02, curve(c.deck)(clamp(ps + ca * .30, 0, c.L)) - .055), at = y => { let i = 0; while (i < NS - 1 && P[i + 1][1] < y) i++; const t = clamp((y - P[i][1]) / (P[i + 1][1] - P[i][1] + 1e-9)); return lerp(P[i][2], P[i + 1][2], t); };
    const th = Q.side.map(t => at(lerp(low, sh, t))), W = [0]; let i0 = 0; while (P[i0][2] <= th.at(-1)) i0++;
    const T = [[P[i0][0], P[i0][1], th.at(-1)], ...P.slice(i0)]; { const r = hit(T[0][2]); T[0][0] = r * Math.cos(T[0][2]); T[0][1] = y0 + r * Math.sin(T[0][2]); }
    for (let i = 1; i < T.length; i++) {
      const dx = T[i][0] - T[i - 1][0], dy = T[i][1] - T[i - 1][1], a0 = i > 1 ? Math.atan2(T[i - 1][1] - T[i - 2][1], T[i - 1][0] - T[i - 2][0]) : Math.atan2(dy, dx); let da = Math.abs(Math.atan2(dy, dx) - a0); if (da > Math.PI) da = 2 * Math.PI - da;
      W.push(W[i - 1] + Math.hypot(dx, dy) + .22 * da * (c.box ? 2 : 1));
    }
    for (let k = 1; k <= Q.top; k++) { const w = W.at(-1) * k / Q.top; let i = 1; while (i < W.length - 1 && W[i] < w) i++; th.push(lerp(T[i - 1][2], T[i][2], (w - W[i - 1]) / (W[i] - W[i - 1] + 1e-9))); }
    rows.push(th.map((t, k) => { const last = k === th.length - 1, r = hit(last ? Math.PI / 2 : t), kx = last ? 0 : Math.cos(t) * r; return [ps + ca * kx, y0 + (last ? r : Math.sin(t) * r), sa * kx]; }));
  }
  for (const side of [1, -1]) {
    const id = rows.map((r, i) => r.map(([s, y, z]) => { const n = grad(s, y, z); if (z < 1e-4 && cols[i][1] === 90) n[2] = 0; return vert([X - s, y, side * z], [n[0], n[1], side * n[2]], BODY); }));
    for (let i = 0; i + 1 < id.length; i++) {
      if (cols[i][0] === cols[i + 1][0] && cols[i][1] === cols[i + 1][1]) continue;
      for (let k = 0; k + 1 < id[i].length; k++) { const [a, b, d, e] = [id[i][k], id[i + 1][k], id[i + 1][k + 1], id[i][k + 1]]; if (side > 0) { tri(a, d, b); tri(a, e, d); } else { tri(a, b, d); tri(a, d, e); } }
    }
    // floor and wheel wells: a dark strip from the lower edge to the centre line
    const edge = rows.map((r, i) => { const [s, y, z] = r[0], w = Math.abs(s - c.fa) < c.Ra + .001 ? c.fa : Math.abs(s - ra) < c.Ra + .001 ? ra : 0, n = w && y > c.sill + .01 ? [-(w - s), c.R - y, 0] : [0, -1, 0]; return [vert([X - s, y, side * z], n, DARK), vert([X - s, y, 0], n, DARK)]; });
    for (let i = 0; i + 1 < edge.length; i++) { const [a, b] = edge[i], [d, e] = edge[i + 1]; if (side > 0) { tri(a, d, e); tri(a, e, b); } else { tri(a, e, d); tri(a, b, e); } }
  }

  // ---- wheels, turned around their axles in the vertex shader
  const n = Q.wheel, R = c.R, rr = c.box ? R * .60 : R * .70, half = c.box ? .15 : .108;
  for (const sx of [c.fa, ra]) for (const side of [1, -1]) {
    const w = [X - sx, R, side * (c.hw - half - .022)], o = side * half;
    const lathe = (prof, part, seg = n) => {        // prof: [radius, z out, normal r, normal z]
      const g = prof.map(([r, z, a, b]) => Array.from({ length: seg + 1 }, (_, i) => { const t = i / seg * 2 * Math.PI, C = Math.cos(t), N = Math.sin(t); return vert([w[0] + r * C, w[1] + r * N, w[2] + o * z], [a * C, a * N, b * side], part, w); }));
      for (let k = 0; k + 1 < g.length; k++) for (let i = 0; i < seg; i++) { const [a, b, d, e] = [g[k][i], g[k][i + 1], g[k + 1][i + 1], g[k + 1][i]]; if (side > 0) { tri(a, b, d); tri(a, d, e); } else { tri(a, d, b); tri(a, e, d); } }
    };
    if (lod === 2) { lathe([[R, .98, 0, 1], [0, .98, 0, 1]], DISC); continue; }
    if (lod === 1) { lathe([[R, -.9, 1, 0], [R, .75, 1, .2], [R * .93, 1, .5, 1]], TYRE); lathe([[R * .93, 1, 0, 1], [0, .9, 0, 1]], DISC); continue; }
    lathe([[R * .88, -1.02, .3, -1], [R, -.62, 1, -.2], [R, .62, 1, .2], [R * .97, .86, .75, .7], [R * .86, 1.04, .1, 1], [rr, .93, -.2, 1]], TYRE);
    lathe([[rr, .93, .2, 1], [rr - .012, .92, -.5, .8], [rr - .03, .70, -1, .3], [rr - .035, -.2, -1, 0]], RIM);
    lathe([[rr - .02, -.18, 0, 1], [0, -.18, 0, 1]], DARK);
    if (c.box) { lathe([[rr - .03, .55, .2, 1], [rr * .55, .30, .5, 1], [rr * .45, .62, .8, .6], [0, .66, 0, 1]], RIM, 14); continue; }
    lathe([[.062, .60, 1, .2], [.055, .70, .4, 1], [0, .72, 0, 1]], RIM, 10);
    const arms = c.spokes === 5 ? 10 : c.spokes, pair = c.spokes === 5 ? .20 : 0, wd = { 5: .017, 6: .034, 7: .026, 10: .016 }[c.spokes];
    for (let i = 0; i < arms; i++) {
      const t0 = pair ? Math.floor(i / 2) / 5 * 2 * Math.PI + (i % 2 ? pair : -pair) * .5 : i / arms * 2 * Math.PI, t1 = pair ? Math.floor(i / 2) / 5 * 2 * Math.PI + (i % 2 ? pair : -pair) * 1.5 : t0, st = [[.045, t0, wd * 1.25, .66], [.6 * rr, lerp(t0, t1, .6), wd, .76], [rr - .012, t1, wd * 1.1, .90]];
      const pt = ([r, t, h, z], u, dz, nr) => { const C = Math.cos(t), N = Math.sin(t); return vert([w[0] + r * C - u * h * N, w[1] + r * N + u * h * C, w[2] + o * (z - dz)], [-nr * N, nr * C, side * (1 - Math.abs(nr) * .75)], RIM, w); };
      const g = st.map(s => [pt(s, -1.35, .42, -1), pt(s, -1, 0, -.5), pt(s, 1, 0, .5), pt(s, 1.35, .42, 1)]);
      for (let k = 0; k < 2; k++) for (let j = 0; j < 3; j++) { const [a, b, d, e] = [g[k][j], g[k + 1][j], g[k + 1][j + 1], g[k][j + 1]]; if (side > 0) { tri(a, b, d); tri(a, d, e); } else { tri(a, d, b); tri(a, e, d); } }
    }
  }
  if (lod === 2) return;

  // ---- things that stick out
  const blob = (at, half, part, nu, nv, e = .5, bend) => {        // rounded box (superellipsoid)
    const sg = (v, k) => Math.sign(v) * Math.abs(v) ** k, g = [];
    for (let j = 0; j <= nv; j++) { const a = (j / nv - .5) * Math.PI, r = []; for (let i = 0; i <= nu; i++) { const b = i / nu * 2 * Math.PI, u = [sg(Math.cos(a), e) * sg(Math.cos(b), e), sg(Math.sin(a), e), sg(Math.cos(a), e) * sg(Math.sin(b), e)], N = [sg(Math.cos(a), 2 - e) * sg(Math.cos(b), 2 - e) / half[0], sg(Math.sin(a), 2 - e) / half[1], sg(Math.cos(a), 2 - e) * sg(Math.sin(b), 2 - e) / half[2]], q = u.map((v, k) => at[k] + v * half[k]); if (bend) bend(q, u); r.push(vert(q, N, part)); } g.push(r); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { tri(g[j][i], g[j + 1][i + 1], g[j][i + 1]); tri(g[j][i], g[j + 1][i], g[j + 1][i + 1]); }
  };
  const hi = lod === 0;
  for (const side of [1, -1]) {
    if (c.box) {
      blob([X + .16, 2.18, side * 1.36], [.07, .24, .10], TRIM, hi ? 10 : 5, hi ? 6 : 3); blob([X - .02, 2.46, side * 1.30], [.19, .03, .035], TRIM, hi ? 6 : 4, 2, .7); continue;
    }
    const s = c.screen[0] + (type === VAN ? .52 : .47), y = c.belt + (type === VAN ? .17 : .075), z = S.side(s, y) + .135, big = type === VAN ? 1.45 : type === SUV ? 1.12 : 1;
    blob([X - s, y, side * z], [.058, .066 * big, .112], PAINT, hi ? 12 : 6, hi ? 8 : 3, .62, (q, u) => { q[0] -= .03 * (u[2] * side > 0 ? u[2] * side : 0); q[1] += .012 * u[2] * side; });
    if (hi) {
      blob([X - s + .012, y - .055 * big, side * (z - .12)], [.026, .018, .075], DARK, 6, 4, .8);
      const q = [X - s - .0585, y]; const a = [[-.085, -.045], [.075, -.05], [.09, .045], [-.075, .05]].map(([u, v]) => vert([q[0] - .012 * Math.max(0, u / .09), q[1] + v * big, side * (z + u)], [-1, 0, 0], MIRROR)); if (side > 0) { tri(a[0], a[1], a[2]); tri(a[0], a[2], a[3]); } else { tri(a[0], a[2], a[1]); tri(a[0], a[3], a[2]); }
      if (type !== VAN) blob([-X + .10, .235 + (type === SUV ? .06 : 0), side * (type === ESTATE || type === SALOON ? .56 : .52)], [.10, .028, .045], TRIM, 8, 4, .7);
    }
    if (c.rails) {                    // roof rails follow the roof line
      const a = c.screen[2] + .10, b = c.rear[0] - .05, k = hi ? 8 : 3, g = [];
      for (let i = 0; i <= k; i++) { const s1 = lerp(a, b, i / k), h = Math.min(1, Math.min(i, k - i) * (hi ? 1 : 2)) * .034, z1 = S.side(s1, S.roofEdge(s1) - .05) - .055, y1 = S.roofEdge(s1) - .012 + h; g.push([[-.013, -.004 - h, -1, 0], [-.012, .008, -.6, .8], [.012, .008, .6, .8], [.013, -.004 - h, 1, 0]].map(([u, v, nz, ny]) => vert([X - s1, y1 + v, side * (z1 + u)], [0, ny, side * nz], TRIM))); }
      for (let i = 0; i < k; i++) for (let j = 0; j < 3; j++) { const [p, q, r, t] = [g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]]; if (side > 0) { tri(p, q, r); tri(p, r, t); } else { tri(p, r, q); tri(p, t, r); } }
    }
  }
  if (hi && !c.box && type !== VAN) { const s = c.rear[0] - .16, y = S.roofEdge(s) + .062; blob([X - s, y + .012, 0], [.075, .036, .016], PAINT, 8, 5, .9, (q, u) => { if (u[1] > 0) q[0] -= .035 * u[1]; }); }
  if (c.box) blob([1.2, 3.08, 0], [1.5, .11, .72], PAINT, hi ? 12 : 6, hi ? 6 : 3, .4);          // roof unit
}

// ---------------------------------------------------------------- masks: signed distances in metres, one byte each
const TW = 512, TH = 128, RANGE = .16, NLAY = 26;
const TEXTS = ['33 VAALS', '3A UNIKLINIK', '51 BUSHOF', '7 RONHEIDE', '25 STOLBERG', '45 BRAND', '73 CAMPUS', '2 PREUSWALD'];
const FONT = { A: '7E1111117E', B: '7F49494936', C: '3E41414122', D: '7F4141221C', E: '7F49494941', F: '7F09090901', G: '3E4149497A', H: '7F0808087F', I: '00417F4100', J: '2040413F01', K: '7F08142241', L: '7F40404040', M: '7F020C027F', N: '7F0408107F', O: '3E4141413E', P: '7F09090906', Q: '3E4151215E', R: '7F09192946', S: '4649494931', T: '01017F0101', U: '3F4040403F', V: '1F2040201F', W: '3F4038403F', X: '6314081463', Y: '0708700807', Z: '6151494543',
  0: '3E5149453E', 1: '00427F4000', 2: '4261514946', 3: '2141454B31', 4: '1814127F10', 5: '2745454539', 6: '3C4A494930', 7: '0171090503', 8: '3649494936', 9: '064949291E' };

function masks() {
  const D = new Uint8Array(TW * TH * 4 * NLAY).fill(255), dim = SPEC.map(c => [c.L + .1, c.H + .1, c.hw + .2]);
  let type, view; const scale = () => { const [l, h, w] = dim[type]; return view === 0 ? [l, h, l / 2] : view === 1 ? [l, w, l / 2] : [w, h, 0]; };      // width, height, offset of the map
  const put = (ch, pts, r, closed) => {
    const [w, h] = scale(), lay = (type * 4 + view) * TW * TH; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; const m = RANGE / 2 + Math.max(0, r);
    for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const i0 = Math.max(0, ((x0 - m) / w * TW | 0) - 1), i1 = Math.min(TW - 1, ((x1 + m) / w * TW | 0) + 1), j0 = Math.max(0, ((y0 - m) / h * TH | 0) - 1), j1 = Math.min(TH - 1, ((y1 + m) / h * TH | 0) + 1), n = pts.length;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = (i + .5) / TW * w, y = (j + .5) / TH * h; let d2 = 1e9, inside = false;
      for (let a = closed ? n - 1 : 0, b = closed ? 0 : 1; b < n; a = b++) {
        const ax = pts[a][0], ay = pts[a][1], ex = pts[b][0] - ax, ey = pts[b][1] - ay, t = clamp(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey + 1e-12)), px = x - ax - ex * t, py = y - ay - ey * t; d2 = Math.min(d2, px * px + py * py);
        if (closed && (ay > y) !== (ay + ey > y) && x < ax + (y - ay) / ey * ex) inside = !inside;
      }
      const d = (inside ? -1 : 1) * Math.sqrt(d2) - r, k = (lay + j * TW + i) * 4 + ch; D[k] = Math.min(D[k], Math.round(clamp(.5 + d / RANGE) * 255));
    }
  };
  const inset = (p, r) => p.map((v, i) => {              // so that rounding by r gives back the drawn outline
    const a = p[(i + p.length - 1) % p.length], b = p[(i + 1) % p.length], area = p.reduce((s, q, k) => { const t = p[(k + 1) % p.length]; return s + q[0] * t[1] - t[0] * q[1]; }, 0), g = Math.sign(area);
    const n = (u, w) => { const l = Math.hypot(w[0] - u[0], w[1] - u[1]) || 1; return [-(w[1] - u[1]) / l * g, (w[0] - u[0]) / l * g]; }, n0 = n(a, v), n1 = n(v, b), k = r / Math.max(.35, 1 + n0[0] * n1[0] + n0[1] * n1[1]); return [v[0] + (n0[0] + n1[0]) * k, v[1] + (n0[1] + n1[1]) * k];
  });
  const on = (t, v) => { type = t; view = v; };
  const off = p => { const [, , o] = scale(); const c = SPEC[type]; return view < 2 ? p.map(([s, y]) => [c.L / 2 - s + o, y]) : p; };         // drawings use the distance from the nose
  const area = (ch, p, r = .02) => put(ch, inset(off(p), r), r, true), line = (ch, p, w = .0032) => put(ch, off(p), w, false);
  const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const [R, G, B, A] = [0, 1, 2, 3];

  for (const t of [HATCH, SALOON, ESTATE, SUV, VAN]) {
    const c = SPEC[t], S = solid(c), L = c.L, hw = c.hw, ra = c.fa + c.wb, bl = c.belt + .012, pillar = y => S.screen(y, S.side(1.6, y)) + .075, top = s => S.roofEdge(s) - .072, up = c.belt - .935, van = t === VAN;
    // --- side: glass, frames, doors, handles
    on(t, 0);
    const yA = s => { let lo = bl, hi = 2; for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (pillar(m) < s) lo = m; else hi = m; } return lo; };
    const pane = (s0, s1, s2 = s1) => { const p = [[s0, bl]]; const n = 5; for (let i = 0; i <= n; i++) { const s = lerp(s0, s2, i / n); p.push([s, top(s)]); } p.push([s1, bl]); return p; };
    const front = [[pillar(bl) + .10, bl], [pillar(bl + .07), bl + .07]]; for (let i = 1; i <= 7; i++) { const s = lerp(pillar(bl + .07), c.b - .045, i / 7); front.push([s, Math.min(yA(s), top(s))]); } front.push([c.b - .045, bl]);
    area(R, front, .025); const last = van ? c.b : c.q ? c.q[1] : c.c[1];
    if (!van) {
      area(R, pane(c.b + .045, c.c[1], c.c[0]), .025);
      if (c.q) { const [a, b] = c.q, d = t === ESTATE ? .16 : .13; area(R, t === HATCH ? [[a - .03, bl + .01], [a - .14, top(a - .14)], [a - .02, top(a - .02) - .01], [b, bl + .10], [b - .02, bl + .04]] : [[a, bl + .005], [a - .10, top(a - .1)], [b - d, top(b - d)], [b, bl + .06], [b - .05, bl + .015]], .025); }
      const f = [[pillar(bl) + .06, bl - .014], [pillar(bl + .07) - .02, bl + .06]]; for (let i = 1; i <= 9; i++) { const s = lerp(pillar(bl + .07), c.c[0] + .02, i / 9); f.push([s, Math.min(yA(s) + .012, top(s) + .012)]); } f.push([c.c[1] + .02, bl - .014]); area(G, f, .03);        // gloss black round the doors' glass
    }
    const d0 = c.screen[0] + .10, yb = c.sill + .075, b2 = c.b + .01;
    line(G, [[pillar(bl + .02) - .02, bl], [d0, bl - .10], [d0 + .03, .45], [d0 + .09, yb], [b2 - .03, yb], [b2, .45], [b2, bl], [b2, bl + .05]]);
    if (!van) line(G, [[c.c[1] + .05, bl - .02], [ra - c.Ra * .72, c.R + c.Ra * .92], [ra - c.Ra - .07, c.R + .12], [ra - c.Ra - .09, yb], [b2, yb]]);
    else { line(G, [[b2, bl + .7], [b2, yb], [b2 + 1.12, yb], [b2 + 1.12, top(3.3) + .02], [b2, top(2.3) + .02]]); line(G, [[b2, 1.02], [L - .25, 1.02]], .009); area(R, rect(b2 + .13, bl + .03, b2 + 1.0, top(3) - .03), .05); area(R, rect(b2 + 1.26, bl + .03, L - .36, top(4) - .03), .05); }
    for (const s of van ? [c.b - .22, c.b + .16] : [c.b - .25, c.c[1] - .20]) area(B, rect(s - .11, .805 + up, s + .11, .838 + up), .016);
    if (c.clad) { for (const x of [c.fa, ra]) { const p = []; for (let i = 0; i <= 14; i++) { const a = Math.PI * i / 14; p.push([x + (c.Ra + .055) * Math.cos(a), c.R + (c.Ra + .055) * Math.sin(a)]); } area(G, [...p, [x - c.Ra - .055, .1], [x + c.Ra + .055, .1]], .01); } area(G, rect(.35, 0, L - .35, c.sill + .115), .01); }
    else area(G, rect(.6, -.1, L - .6, c.sill + .028), .005);
    line(G, [[ra + .24, .80 + up], [ra + .24, .94 + up], [ra + .40, .94 + up], [ra + .40, .80 + up], [ra + .24, .80 + up]].map(([s, y]) => [s, y - .06]), .0022);
    // where the lamps may wrap round the corner
    area(A, [[-.2, 0], [.50, 0], [.62, .9], [.40, 2.2], [-.2, 2.2]], .01); area(A, van ? [[L + .2, 0], [L - .11, 0], [L - .11, 2.2], [L + .2, 2.2]] : [[L + .2, 0], [L - .42, 0], [L - .30, 2.2], [L + .2, 2.2]], .01);
    // --- top: windscreen, rear window, bonnet and boot lines, wipers
    on(t, 1);
    const [cs, cy, hs, hy] = c.screen, w0 = [], w1 = []; for (let i = 0; i <= 6; i++) { const y = lerp(cy + .035, hy - .015, i / 6), z = S.side(1.6, y) - .085; w0.push([S.screen(y, z) - .004, z]); } for (let i = 6; i >= 0; i--) w1.push([S.screen(lerp(cy, hy, 1) - .015, i / 6 * .6) - .012, i / 6 * (w0.at(-1)[1] - .02)]);
    const base = []; for (let i = 0; i <= 6; i++) base.push([S.screen(cy + .035, i / 6 * (w0[0][1] - .03)) + .01, i / 6 * (w0[0][1] - .03)]);
    area(R, [[base[0][0], -.2], ...base, ...w0, ...w1, [w1.at(-1)[0], -.2]], .03);
    area(G, [[base[0][0] - .115, -.2], ...base.map(([s, z]) => [s - .115 + z * .05, z]), [w0[0][0] + .02, w0[0][1] + .05], ...w0.map(([s, z]) => [s, z + .035]), ...w1.map(([s, z]) => [s + .03, z]), [w1.at(-1)[0] + .03, -.2]], .02);
    const rz = hw - .165; line(G, [[nose0(c) + .02, 0], [nose0(c) + .05, .35], [nose0(c) + .16, rz - .06], [.55, rz], [base[6][0] - .10, rz - .005]], .0036);
    const wipe = z => [S.screen(cy + .10, z) - .004, z]; line(G, [[base[1][0] - .03, .06], wipe(.24), [S.screen(cy + .14, .48), .48]], .009);
    if (t === SALOON) {
      const [rs, ry, bs, by] = c.rear, g = [], e = []; for (let i = 0; i <= 6; i++) { const y = lerp(by + .03, ry - .02, i / 6), z = S.side(3.8, y) - .10; g.push([S.back(y, z) - .0, z]); e.push([S.back(ry - .02, (6 - i) / 6 * g.at(-1)[1]) + .012, 0]); }
      const bb = []; for (let i = 0; i <= 5; i++) bb.push([S.back(by + .03, i / 5 * (g[0][1] - .02)) - .008, i / 5 * (g[0][1] - .02)]); const hd = []; for (let i = 5; i >= 0; i--) hd.push([S.back(ry - .02, i / 5 * (g[6][1] - .02)) + .012, i / 5 * (g[6][1] - .02)]);
      area(R, [[bb[0][0], -.2], ...bb, ...g, ...hd, [hd.at(-1)[0], -.2]], .03);
      line(G, [[bs + .035, 0], [bs + .02, .5], [bs - .02, hw - .20], [L - .16, hw - .19]], .0034);
    }
    if (t === SUV || t === ESTATE) area(R, [[hs + .22, -.2], [hs + .22, .40], [c.rear[0] - .55, .40], [c.rear[0] - .55, -.2]], .05);             // glass roof
    // --- front
    on(t, 2); const y1 = .64 + up * .95;
    const lampF = [[[.47, y1 - .015], [.50, y1 + .05], [.70, y1 + .088], [.96, y1 + .125], [.96, y1 - .01], [.80, y1 - .045], [.60, y1 - .04]], [[.40, y1 - .02], [.42, y1 + .045], [.66, y1 + .07], [.97, y1 + .11], [.97, y1 + .02], [.78, y1 - .035]], [[.44, y1 - .02], [.45, y1 + .05], [.70, y1 + .078], [.97, y1 + .12], [.97, y1 + .01], [.80, y1 - .04]], [[.50, y1 - .02], [.52, y1 + .075], [.74, y1 + .10], [.98, y1 + .125], [.98, y1 - .02], [.76, y1 - .05]], [[.62, y1 - .06], [.62, y1 + .07], [.80, y1 + .13], [1.02, y1 + .16], [1.02, y1 - .06]]][t];
    area(R, lampF, .018);
    area(G, [[[-.2, y1 - .02], [.45, y1 - .012], [.48, y1 + .045], [-.2, y1 + .032]], [[-.2, y1 - .10], [.30, y1 - .10], [.37, y1 + .045], [-.2, y1 + .05]], [[-.2, y1 - .07], [.33, y1 - .07], [.42, y1 + .045], [-.2, y1 + .05]], [[-.2, y1 - .08], [.42, y1 - .06], [.50, y1 + .065], [-.2, y1 + .065]], [[-.2, y1 - .04], [.60, y1 - .04], [.60, y1 + .05], [-.2, y1 + .05]]][t], .022);
    area(G, [[-.2, .235 + up * .5], [.50, .235 + up * .5], [.56, .30 + up * .6], [.46, .425 + up * .75], [-.2, .425 + up * .75]], .03); area(G, [[.62, .27 + up * .5], [.78, .30 + up * .5], [.80, .43 + up * .7], [.66, .38 + up * .7]], .02);
    area(G, rect(-.2, -.1, 1.2, c.sill + (c.clad ? .09 : .028)), .005); area(B, rect(-.26, .44 + up * .72, .26, .55 + up * .72), .006);
    // --- rear
    on(t, 3); const y2 = [.80, .82, .80, .93, .93][t], out = hw + .1;
    area(R, [[[.52, y2 - .065], [.50, y2 + .055], [out, y2 + .085], [out, y2 - .075]], [[.40, y2 - .035], [.40, y2 + .045], [out, y2 + .075], [out, y2 - .055], [.66, y2 - .06]], [[.45, y2 - .045], [.45, y2 + .045], [out, y2 + .085], [out, y2 - .065]], [[.44, y2 - .04], [.44, y2 + .045], [out, y2 + .085], [out, y2 - .08]], [[hw - .115, .72], [hw - .115, 1.14], [out, 1.14], [out, .72]]][t], .02);
    if (t === SUV || t === ESTATE) area(R, rect(-.2, y2 - .008, .46, y2 + .012), .004);
    const [, ry, , by] = c.rear;
    if (t !== SALOON) {
      const g = van ? rect(-.2, 1.20, .78, 1.76) : [[-.2, by + .045], [S.side(4, by) - .10, by + .045], [S.side(4, by + .15) - .075, by + .15], [S.side(4, ry - .06) - .085, ry - .062], [-.2, ry - .045]]; area(A, g, .035); area(G, g.map(([z, y], i) => [z + (z > 0 ? .028 : 0), y + (i < 2 ? -.02 : i > 2 ? .02 : 0)]), .04);
      line(G, van ? [[0, .42], [0, 1.88]] : [[-.1, .50 + up], [.50, .50 + up], [.55, .60 + up], [.56, y2 - .05]]); if (van) line(G, [[hw - .135, 1.85], [hw - .135, .42], [-.1, .42]]);
      area(R, van ? rect(-.2, 1.835, .16, 1.862) : rect(-.2, ry - .028, .17, ry - .014), .004);                  // high brake lamp
    } else { line(G, [[-.1, .55], [.60, .55], [.66, .62], [.66, y2 - .05]]); area(R, rect(-.2, 1.012, .15, 1.026), .004); }
    area(B, t === HATCH || t === SALOON ? rect(-.26, .60, .26, .71) : van ? rect(-.26, .56, .26, .67) : rect(-.26, .62 + up, .26, .73 + up), .006);
    area(G, [[-.2, -.1], [out, -.1], [out, c.sill + .02], [.72, c.sill + .06 + (c.clad ? .08 : 0)], [.55, c.sill + .14 + (c.clad ? .08 : 0)], [-.2, c.sill + .14 + (c.clad ? .08 : 0)]], .02);
  }
  { // city bus
    const c = SPEC[BUS], L = c.L; on(BUS, 0); const w = [.30, 1.72, 3.35, 4.95, 6.62, 8.25, 9.75, 10.95];
    for (let i = 0; i + 1 < w.length; i++) area(R, rect(w[i] + .02, i ? 1.03 : 1.12, w[i + 1] - .02, 2.42), .05); area(G, rect(.24, .98, 11.0, 2.47), .06);
    for (const s of [.42, 5.02]) { area(A, rect(s, .42, s + .60, 2.36), .05); area(A, rect(s + .64, .42, s + 1.24, 2.36), .05); }              // doors, kerb side only
    area(B, rect(.1, .93, L - .1, .965), .005); area(G, rect(0, -.1, L, c.sill + .04), .005); for (const s of [3.8, 4.7, 7.3, 9.9, 10.9]) line(G, [[s, .34], [s, .93]], .004); line(G, [[.2, 2.56], [L - .2, 2.56]], .004);
    on(BUS, 2); area(A, [[-.2, .98], [1.16, 1.02], [1.17, 2.46], [-.2, 2.46]], .06); area(G, [[-.2, .93], [1.21, .97], [1.22, 2.88], [-.2, 2.88]], .08); area(R, [[.72, .55], [.74, .72], [1.18, .80], [1.20, .60]], .04); area(G, rect(-.2, .36, .60, .50), .02); area(B, rect(-.26, .56, .26, .67), .006); line(G, [[-.2, .84], [1.3, .86]]);
    on(BUS, 3); area(A, rect(-.2, 1.55, .92, 2.35), .06); area(G, rect(-.2, 1.5, .98, 2.75), .07); area(R, rect(1.03, .70, 1.17, 1.30), .03); area(R, rect(-.2, 2.80, .2, 2.83), .004); area(G, rect(-.2, .62, .85, 1.12), .03); area(B, rect(-.26, 1.24, .26, 1.35), .006);
    on(BUS, 1); area(G, rect(3, .55, 9, .62), .02);
  }
  // letters for plates (9 x 4 cells) and destinations (8 rows)
  const dot = (lay, x, y, w, h) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (i < TW && j < TH) D.fill(0, ((lay * TH + j) * TW + i) * 4, ((lay * TH + j) * TW + i) * 4 + 4); };
  const bits = (ch, cb) => { const f = FONT[ch]; if (f) for (let u = 0; u < 5; u++) { const b = parseInt(f.slice(u * 2, u * 2 + 2), 16); for (let v = 0; v < 7; v++) if (b >> v & 1) cb(u, 6 - v); } };
  [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'].forEach((ch, k) => bits(ch, (u, v) => dot(24, (k % 9) * 56 + 8 + u * 8, (k / 9 | 0) * 32 + 2 + v * 4, 8, 4)));
  TEXTS.forEach((s, r) => [...s].forEach((ch, k) => bits(ch, (u, v) => dot(25, (k * 6 + u) * 6 + 2, r * 16 + 1 + v * 2, 5, 2))));
  const t = new THREE.DataArrayTexture(D, TW, TH, NLAY); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; t.onUpdate = () => { t.image.data = null; }; return t;          // the GPU has it: free the copy
}
const nose0 = c => curve(c.nose)(curve(c.deck)(.12));

// ---------------------------------------------------------------- material
const BITS = { LIGHTS: 1, BRAKE: 2, LEFT: 4, RIGHT: 8, DRIVER: 16, CLEAN: 32 };
export { BITS };
let MAT = null;
export function carMaterial() {
  if (MAT) return MAT;
  const seat = SPEC.map(c => c.box ? new THREE.Vector4(5.0, -5.5, 1.35, 2.6) : new THREE.Vector4(c.L / 2 - c.b + .06, c.c ? c.L / 2 - c.c[1] + .10 : -9, c.belt, c.H - .06));
  MAT = patch(new THREE.MeshPhysicalMaterial({ roughness: .5, metalness: 0, clearcoat: 1, clearcoatRoughness: .03, envMapIntensity: 1 }), 'car', {
    vHead: `attribute vec4 aP, iCol, iSt; flat varying vec4 vCol, vSt; flat varying int vPart, vType; varying vec3 vL, vNl, vE; flat varying vec3 vRt;`,
    vNormal: /* glsl */`
      int code = int( aP.x + .5 ); vPart = code & 15; vType = code >> 4; vCol = iCol; vSt = iSt;
      vec3 objectNormal = normal; bool wheel = aP.z > 0.0; float cs = cos( iSt.y ), sn = sin( iSt.y ), cd = 1.0, sd = 0.0;
      if ( aP.y > 0.0 ) { cd = cos( iSt.x ); sd = sin( iSt.x ); }
      mat3 turn = mat3( cd, 0.0, - sd, 0.0, 1.0, 0.0, sd, 0.0, cd ) * mat3( cs, - sn, 0.0, sn, cs, 0.0, 0.0, 0.0, 1.0 );
      if ( wheel ) objectNormal = turn * normal;`,
    vMain: /* glsl */`
      vL = position; vNl = normal;
      if ( wheel ) { transformed = aP.yzw + turn * ( position - aP.yzw ); vL -= aP.yzw; } else transformed.y += iSt.w * position.x;
      #ifdef USE_INSTANCING
        mat4 carM = modelMatrix * instanceMatrix;
      #else
        mat4 carM = modelMatrix;
      #endif
      vE = ( cameraPosition - ( carM * vec4( transformed, 1.0 ) ).xyz ) * mat3( carM ); vRt = mat3( carM )[ 2 ];`,
    fHead: /* glsl */`
      flat varying vec4 vCol, vSt; flat varying int vPart, vType; varying vec3 vL, vNl, vE; flat varying vec3 vRt;
      uniform highp sampler2DArray uMask; uniform vec4 uDim[ 6 ], uSeat[ 6 ];
      float gRough = .5, gMetal = 0.0, gCoat = 0.0;
      bool has( float b ) { return mod( floor( vSt.z / b ), 2.0 ) > .5; }
      float glyph( float k, vec2 q, float px ) { return textureLod( uMask, vec3( ( vec2( mod( k, 9.0 ), floor( k / 9.0 ) ) + clamp( q, 0.0, 1.0 ) ) * vec2( 56.0 / 512.0, .25 ), 24.0 ), log2( px / .002 ) ).r; }
      // seats, people and the far windows, seen through the glass
      vec3 cabin( vec3 p, vec3 d, vec4 k, bool bus, vec3 amb ) {
        float w = bus ? 1.2 : .74, best = 1e3; vec3 c = amb * .10; vec3 inv = 1.0 / ( d + vec3( 1e-5 ) );
        float tz = ( ( d.z > 0.0 ? w : - w ) - p.z ) * inv.z, ty = ( ( d.y > 0.0 ? k.w : bus ? .5 : .3 ) - p.y ) * inv.y; vec3 e = p + d * min( tz, ty );
        if ( tz < ty && e.y > k.z ) c = amb * .55; else if ( d.y > 0.0 && ty < tz ) c = amb * .22;                       // out through the other side, or the head lining
        if ( ! bus ) {
          for ( int i = 0; i < 2; i ++ ) {
            float x = i == 0 ? k.x : k.y, t = ( x - p.x ) * inv.x; if ( t < 0.0 || t > min( min( tz, ty ), best ) ) continue;
            vec3 q = p + d * t; float z = abs( q.z ) - .37, y = q.y - k.z;
            float seat = max( length( max( vec2( abs( z ) - .17, y - .02 ), 0.0 ) ) - .05, - 1.0 ), rest = length( max( abs( vec2( z, y - .20 ) ) - vec2( .08, .05 ), 0.0 ) ) - .04;
            float s = min( seat, rest ); vec3 sc = mix( vec3( .035 ), vec3( .10, .085, .07 ), step( .7, fract( vCol.w * 5.3 ) ) );
            if ( s < 0.0 ) { best = t; c = sc * amb * 1.4; }
            if ( i == 0 && has( 16.0 ) && q.z < 0.0 ) {
              float head = length( vec2( z, ( y - .27 ) * .82 ) ) - .092, body = length( max( vec2( abs( z ) - .13, y - .05 ), 0.0 ) ) - .09;
              if ( head < 0.0 ) { best = t; c = mix( vec3( .30, .19, .13 ), vec3( .06, .045, .035 ), smoothstep( .0, .02, y - .255 + d.x * .06 ) ) * amb; } else if ( body < 0.0 ) { best = t; c = mix( vec3( .05, .07, .12 ), vec3( .16, .12, .10 ), fract( vCol.w * 9.1 ) ) * amb; }
            }
          }
        } else {
          float t = ( ( d.z > 0.0 ? .55 : - .55 ) - p.z ) * inv.z; t = t < 0.0 ? tz * .8 : t; vec3 q = p + d * t; float cell = floor( q.x / .82 ), f = fract( q.x / .82 ), y = q.y - 1.05;
          if ( t < min( ty, tz ) && y < .42 && f > .25 && f < .72 && y < .42 - .3 * abs( f - .48 ) ) c = vec3( .05, .07, .16 ) * amb * 1.3;
          else if ( t < min( ty, tz ) && hash( vec2( cell, vCol.w * 91.0 ) ) > .5 && y < .70 ) {
            float x = ( f - .5 ) * .82; if ( length( vec2( x, ( y - .56 ) * .85 ) ) < .095 ) c = mix( vec3( .20, .13, .09 ), vec3( .05, .04, .03 ), smoothstep( .57, .60, y ) ) * amb; else if ( length( max( vec2( abs( x ) - .12, y - .38 ), 0.0 ) ) < .08 ) c = mix( vec3( .05, .06, .09 ), vec3( .20, .10, .07 ), hash( vec2( cell, 3.0 ) ) ) * amb;
          }
          else if ( abs( fract( q.x / 1.64 ) - .5 ) < .012 ) c = vec3( .55, .42, .05 ) * amb;
        }
        return c;
      }`,
    color: /* glsl */`
      vec3 p = vL, nl = normalize( vNl ); float ax = abs( p.z ); vec4 D = uDim[ vType ];
      bool front = p.x > 0.0, bus = vType == 5; float lay = float( vType * 4 );
      vec4 mS = texture( uMask, vec3( p.x / D.x + .5, p.y / D.y, lay ) ), mT = texture( uMask, vec3( p.x / D.x + .5, ax / D.z, lay + 1.0 ) ), mE = texture( uMask, vec3( ax / D.z, p.y / D.y, lay + ( front ? 2.0 : 3.0 ) ) );
      mS = ( mS - .5 ) * ${RANGE}; mT = ( mT - .5 ) * ${RANGE}; mE = ( mE - .5 ) * ${RANGE};
      float px = clamp( length( fwidth( p ) ) * .6, .0016, .06 ), dist = length( vE );
      #define COV( d ) clamp( .5 - ( d ) / px, 0.0, 1.0 )
      vec3 c = vCol.rgb, V = vE / dist; float seed = fract( vCol.w ), metallic = step( 1.0, vCol.w ), glass = 0.0, dirt = noise( p.xy * 5.0 + seed * 40.0 );
      bool lights = has( 1.0 ), brake = has( 2.0 ); float blink = step( .5, fract( uTime * 1.45 + seed ) );
      bool turnL = has( 4.0 ), turnR = has( 8.0 ), turning = ( p.z < 0.0 ? turnL : turnR ) && blink > .5;
      vec3 around = uFogSky * .8;
      #if NUM_DIR_LIGHTS > 0
        around += directionalLights[ 0 ].color * .06;
      #endif
      if ( vPart == 0 || vPart == 4 ) {
        gCoat = 1.0; gRough = mix( .55, .42, metallic ); gMetal = metallic * .45;
        if ( bus && p.y > .95 ) c = vec3( .62, .62, .60 );
        if ( vPart == 0 ) {
          float up = step( .18, nl.y ), end = smoothstep( .28, .42, abs( nl.x ) ), sd = smoothstep( .15, .3, abs( nl.z ) );
          float dg = min( min( mS.r, bus && p.z > 0.0 ? mS.a : 1.0 ), min( up > .5 ? mT.r : 1.0, abs( nl.x ) > .2 ? mE.a : 1.0 ) );
          glass = COV( dg );
          float dd = min( sd > .5 ? mS.g : .08, min( up > .5 ? mT.g : .08, end > .5 ? mE.g : .08 ) ), dark = COV( dd - .002 );
          gAO *= mix( .72, 1.0, smoothstep( 0.0, .022, dd ) );
          float h = sd * smoothstep( .02, .0, mS.b ); if ( ! bus && h > 0.0 ) c *= mix( 1.0, mix( .35, 1.12, COV( mS.b ) ), h ); if ( bus ) c = mix( c, vec3( .5 ), COV( mS.b ) * sd );
          c = mix( c, vec3( .018 ), dark ); gCoat *= 1.0 - dark * .8; gRough = mix( gRough, .5, dark ); gMetal *= 1.0 - dark;
          if ( front && end > .5 && mE.g < - .012 ) c *= .35 + 1.1 * step( .3, fract( p.y * 60.0 ) );          // grille bars
          // number plate: AC (Aachen), two letters, three figures
          float pl = COV( mE.b ) * end;
          if ( pl > 0.0 ) {
            vec2 q = vec2( ( front ? - p.z : p.z ) / .52, ( p.y - ( front ? floor( D.w ) / 1000.0 : fract( D.w ) * 10.0 ) ) / .11 ) + .5;
            vec3 pc = vec3( .80, .80, .76 ); if ( q.x < .075 ) pc = vec3( .01, .05, .36 ); if ( mE.b > - .005 ) pc = vec3( .02 );
            float x = ( q.x - .10 ) / .088, i = floor( x ), k = - 1.0; float h1 = hash( vec2( seed * 77.0, 1.3 ) ), h2 = hash( vec2( seed * 31.0, 7.7 ) );
            if ( i == 0.0 ) k = 0.0; else if ( i == 1.0 ) k = 2.0; else if ( i == 3.0 ) k = floor( h1 * 25.9 ); else if ( i == 4.0 ) k = floor( fract( h1 * 17.0 ) * 25.9 ); else if ( i > 5.5 && i < 9.5 ) k = 26.0 + floor( fract( h2 * pow( 10.0, i - 5.0 ) ) * 9.99 );
            if ( k >= 0.0 ) pc = mix( vec3( .015 ), pc, smoothstep( .35, .65, glyph( k, vec2( fract( x ), ( q.y - .5 ) * 1.18 + .5 ), px ) ) );
            c = mix( c, pc, pl ); gCoat *= 1.0 - pl; gRough = mix( gRough, .4, pl ); gMetal *= 1.0 - pl; if ( ! front && lights ) gEmit += pc * pl * .10 * uNight;
          }
          // lamps
          float dl = bus ? ( abs( nl.x ) > .25 || abs( p.x ) > D.x * .5 - .45 ? mE.r : .08 ) : max( mE.r, mS.a ); float lamp = COV( dl ) * step( nl.y, .93 );
          if ( lamp > 0.0 ) {
            vec2 q = vec2( ax, p.y ); float in1 = - dl; vec3 lc, em = vec3( 0.0 );
            if ( front ) {
              float strip = smoothstep( .0075, .0035, abs( in1 - .013 ) ) * ( vType == 0 || vType == 3 ? step( p.y, uSeat[ vType ].z - .285 + ax * .06 - .045 ) : step( uSeat[ vType ].z - .285 + ax * .06 - .045, p.y ) );
              float lens = smoothstep( .036, .031, min( length( vec2( ax - ( D.z - .42 ), p.y - uSeat[ vType ].z + .285 ) ), length( vec2( ax - ( D.z - .315 ), p.y - uSeat[ vType ].z + .272 ) ) ) );
              if ( bus ) lens = smoothstep( .075, .068, min( length( vec2( ax - .86, p.y - .66 ) ), length( vec2( ax - 1.05, p.y - .70 ) ) ) );
              lc = mix( vec3( .035 ) + .025 * step( .5, fract( q.x * 30.0 + q.y * 12.0 ) ), vec3( .55 ), strip ); lc = mix( lc, vec3( .34, .36, .40 ), lens );
              em = vec3( 1.0, .97, .92 ) * ( strip * ( lights ? 4.5 : 0.0 ) + lens * ( lights ? mix( .7, 16.0, uNight ) : 0.0 ) );
              if ( turning ) em = vec3( 1.0, .36, .02 ) * strip * 9.0;
            } else {
              float band = smoothstep( .010, .004, abs( in1 - .017 ) ), inner = smoothstep( .02, .03, in1 ); bool high = ax < .3 && ! ( p.y < uSeat[ vType ].z );
              lc = mix( vec3( .30, .008, .010 ), vec3( .16, .004, .006 ), inner ) * ( .8 + .4 * step( .5, fract( q.x * 45.0 ) ) ); float amber = bus ? step( 1.08, p.y ) : step( D.z - .47, ax ) * inner;
              if ( ! high && lights ) em += vec3( 1.0, .018, .012 ) * ( band + .12 ) * mix( 1.6, 3.4, uNight );
              if ( brake ) em += vec3( 1.0, .022, .014 ) * ( high ? 9.0 : ( 3.5 + 6.0 * inner ) );
              if ( turning && ! high ) em = mix( em, vec3( 1.0, .32, .01 ) * 9.0, amber );
            }
            c = mix( c, lc, lamp ); gRough = mix( gRough, .25, lamp ); gMetal = mix( gMetal, 0.0, lamp ); gCoat = max( gCoat, lamp ); gEmit += em * lamp;
          }
          if ( glass > 0.0 ) {
            float tint = bus ? .75 : vType == 0 || vType == 1 ? .70 : front || p.x > uSeat[ vType ].x - .12 ? .70 : .22;
            float t = seed < .25 ? tint * .5 : tint; if ( p.x > uSeat[ vType ].x ) t = tint;
            vec3 amb = around * ( .55 + .45 * smoothstep( .3, .9, uSunDir.y ) ) + lampAt( vW, vec3( 0.0, 1.0, 0.0 ), vGround ) * .16; if ( bus ) amb += vec3( 1.0, .93, .80 ) * mix( .10, .85, uNight ) * float( lights );
            vec3 q = dist < 70.0 ? cabin( p, - V, uSeat[ vType ], bus, amb ) : amb * .14;
            c = mix( c, vec3( .004 ), glass ); gEmit += q * t * glass; gRough = mix( gRough, .1, glass ); gCoat = mix( gCoat, 1.0, glass ); gMetal *= 1.0 - glass;
          }
          if ( bus && front && p.y > 2.52 && p.y < 2.82 && ax < .95 && end > .5 ) { vec2 q = vec2( .5 - p.z / 1.9, ( p.y - 2.52 ) / .3 ); q.y = ( q.y - .5 ) * 1.25 + .5; if ( q.y > 0.0 && q.y < 1.0 ) { float r = floor( seed * 7.99 ), on = 1.0 - texture( uMask, vec3( q.x, ( r + clamp( q.y, .02, .98 ) ) / 8.0, 25.0 ) ).r; gEmit += vec3( 1.0, .42, .03 ) * on * mix( 3.2, 1.6, uNight ); } }
          c = mix( c, vec3( .075, .068, .060 ), ( 1.0 - glass ) * smoothstep( .62, .16, p.y ) * smoothstep( .25, .8, dirt ) * .55 );             // road dirt
        }
      } else if ( vPart == 1 ) { c = vec3( .017 ); gRough = .88; }
      else if ( vPart == 2 ) { c = mix( vec3( .33 ), vec3( .05 ), step( .72, fract( seed * 7.7 ) ) ); gMetal = .75; gRough = .32; gCoat = .3; }
      else if ( vPart == 3 ) { c = vec3( .012 ); gRough = .9; gAO = .5; }
      else if ( vPart == 5 ) { c = vec3( .02 ); gCoat = 1.0; gRough = .1; }
      else if ( vPart == 6 ) { c = vec3( .16 ); gMetal = .6; gRough = .4; }
      else if ( vPart == 7 ) {              // flat wheel for the distant models: tyre, rim and spokes drawn on
        float r = length( p.xy ) / ( bus ? .478 : .328 ), a = atan( p.y, p.x ), rim = smoothstep( .70, .66, r ), sp = bus ? step( r, .45 ) : smoothstep( .1, .25, cos( a * 5.0 ) * .5 + .5 - r * .35 );
        c = mix( vec3( .017 ), mix( vec3( .015 ), vec3( .30 ), max( sp, smoothstep( .60, .64, r ) ) ), rim ); gRough = mix( .88, .4, rim * sp );
      }
      // rain film and snow
      float cap = smoothstep( .35, .75, nl.y ) * ( vPart == 0 || vPart == 4 ? 1.0 : 0.0 ) * ( has( 32.0 ) ? .35 : 1.0 ), sn = smoothstep( 1.0 - cap * uSnow * 1.2, 1.25 - cap * uSnow * 1.05, fbm( p.xz * 2.3 + seed * 30.0 ) * .8 + .15 ) * step( .01, uSnow * cap );
      c = mix( c, vec3( .80, .83, .88 ), sn ); gCoat *= 1.0 - sn; gRough = mix( gRough, .85, sn ); gMetal *= 1.0 - sn; gEmit *= 1.0 - sn * .9; gSnow = sn;
      if ( vPart != 0 && vPart != 4 ) gRough = mix( gRough, gRough * .6, uWet );
      gAO *= mix( .55, 1.0, smoothstep( .05, .55, vPart == 0 || vPart == 4 ? p.y : .5 ) );
      diffuseColor.rgb = c;`,
    rough: 'roughnessFactor = gRough; float clearcoat = gCoat, clearcoatRoughness = .025 + .05 * uWet * ( 1.0 - glass );',
    normal: /* glsl */`
      metalnessFactor = gMetal;
      if ( vPart == 0 && ! bus && dist < 60.0 ) {            // pressed lines: shoulder, sill and bonnet
        float sd = smoothstep( .75, .95, abs( nl.z ) ) * smoothstep( .10, .40, D.x * .5 - .15 - abs( p.x ) ), t1 = p.y - ( uSeat[ vType ].z - .150 - .012 * p.x ), t2 = p.y - .385 - ( uSeat[ vType ].z - .935 ) * .7;
        float dy = sd * ( - .30 * exp( min( t1, 0.0 ) / .045 ) * smoothstep( .004, - .004, t1 ) + .10 * exp( - max( t1, 0.0 ) / .03 ) * smoothstep( - .004, .004, t1 ) + .26 * exp( - max( t2, 0.0 ) / .05 ) * smoothstep( - .006, .006, t2 ) );
        float bn = smoothstep( .80, .92, nl.y ) * step( uSeat[ vType ].x + .55, p.x ) * smoothstep( .02, .2, D.x * .5 - .2 - p.x ), t3 = ax - ( .50 + .10 * ( D.x * .5 - p.x - 1.0 ) ), dz = bn * .16 * exp( - max( t3, 0.0 ) / .09 ) * smoothstep( - .006, .006, t3 );
        normal = normalize( normal + mat3( viewMatrix ) * ( vec3( 0.0, dy, 0.0 ) + vRt * dz * sign( p.z ) ) * ( 1.0 - glass ) );
      }
      if ( gCoat > .01 ) {                  // houses and the road in the reflections, the sky only above the roofs
        vec3 nw = normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz ), vw = normalize( cameraPosition - vW ), r = reflect( - vw, nw ); vec4 vs = texture2D( uVis, mapUv( vW ) );
        float hz = sqrt( clamp( 1.0 - vs.r, 0.0, .96 ) ), n1 = noise( r.xz * 7.0 + floor( vW.xz * .02 ) * 5.0 ); hz *= .72 + .62 * n1;
        float hit = 1.0 - smoothstep( hz - .05, hz + .05, r.y ), k = .04 + .96 * pow( 1.0 - max( 0.0, dot( nw, vw ) ), 5.0 );
        vec3 wall = around * mix( .20, .42, noise( r.xz * 23.0 + r.y * 9.0 ) ) + vec3( 1.0, .66, .36 ) * uLit * uNight * .16 * smoothstep( .60, .72, noise( r.xz * 34.0 + r.y * 41.0 ) );
        vec3 at = vW + r * min( 9.0, max( .3, vW.y - vGround ) / max( .02, - r.y ) ), road = around * .11 + lampAt( at, vec3( 0.0, 1.0, 0.0 ), at.y ) * .10;
        gEmit += gCoat * k * hit * mix( wall, road, smoothstep( .02, - .06, r.y ) ); clearcoat *= 1.0 - hit;
      }`,
  }, { uMask: { value: masks() }, uSeat: { value: seat }, uDim: { value: SPEC.map((c, t) => new THREE.Vector4(c.L + .1, c.H + .1, c.hw + .2, plateY(c, t))) } });
  return MAT;
}
// centre height of both number plates in one float: front in mm before the point, rear / 10 after it
const plateY = (c, t) => { const up = c.belt - .935, f = t === BUS ? .615 : .495 + up * .72, r = [.655, .655, .675 + up, .675 + up, .615, 1.295][t]; return Math.round(f * 1000) + r / 10; };

// ---------------------------------------------------------------- geometry and instancing
const GEO = [];
/** Shared buffers of one type with the index ranges of its three levels (about 6k, 700 and 200 triangles). */
export function carGeometry(type) {
  if (GEO[type]) return GEO[type];
  const o = { p: [], n: [], a: [], i: [] }, ranges = [];
  for (let l = 0; l < 3; l++) { const s = o.i.length; build(type, l, o); ranges.push([s, o.i.length - s]); }
  const nv = o.p.length / 3, n8 = new Int8Array(nv * 4); for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) n8[i * 4 + k] = Math.round(clamp(o.n[i * 3 + k], -1, 1) * 127);
  const free = a => a.onUpload(function () { this.array = null; }), nb = free(new THREE.InterleavedBuffer(n8, 4));
  return GEO[type] = { ranges, position: free(new THREE.BufferAttribute(new Float32Array(o.p), 3)), normal: new THREE.InterleavedBufferAttribute(nb, 3, 0, true), aP: free(new THREE.BufferAttribute(new Float32Array(o.a), 4)), index: free(new THREE.BufferAttribute(new Uint16Array(o.i), 1)) };
}

/** One draw call for up to `cap` cars of a type at a level of detail. Fill with setCar(), then set mesh.count. */
// All cars of all types share one buffer: one upload a frame instead of one for every type, distance and attribute (that was a third of the whole CPU time).
const pool = new THREE.InstancedInterleavedBuffer(new Float32Array(2600 * 24), 24).setUsage(THREE.DynamicDrawUsage); let taken = 0;
export function carMesh(type, lod, cap, shadow = true) {
  const s = carGeometry(type), g = new THREE.BufferGeometry(), at = taken * 24, part = (n, o) => new THREE.InterleavedBufferAttribute(pool, n, at + o), col = part(4, 16), st = part(4, 20); taken += cap; if (taken > pool.count) throw new Error('car buffer too small');
  g.setAttribute('position', s.position); g.setAttribute('normal', s.normal); g.setAttribute('aP', s.aP); g.setIndex(s.index); g.setAttribute('iCol', col); g.setAttribute('iSt', st); g.setDrawRange(...s.ranges[lod]);
  const m = new THREE.InstancedMesh(g, carMaterial(), 1); m.instanceMatrix = part(16, 0); m.boundingSphere = g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  m.count = 0; m.frustumCulled = false; m.matrixAutoUpdate = false; m.castShadow = shadow; m.receiveShadow = true; m.userData = { type, lod, at, cap };
  // shadows come from the next simpler model
  m.onBeforeShadow = () => { g.setDrawRange(...s.ranges[Math.min(2, lod + 1)]); }; m.onAfterShadow = () => { g.setDrawRange(...s.ranges[lod]); };
  return m;
}
/** heading: maths angle seen from above, pitch: nose up, roll: right side down. col = [r, g, b linear, seed 0..1 (+1 = metallic)] */
export function setCar(m, i, x, y, z, heading, pitch, roll, col, steer = 0, spin = 0, code = 0, dip = 0) {
  const a = pool.array, o = m.userData.at + i * 24, ch = Math.cos(heading), sh = Math.sin(heading), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  a[o] = ch * cp; a[o + 1] = sp; a[o + 2] = -sh * cp; a[o + 3] = 0;                                       // forward
  a[o + 4] = -ch * sp * cr + sh * sr; a[o + 5] = cp * cr; a[o + 6] = sh * sp * cr + ch * sr; a[o + 7] = 0;   // up
  a[o + 8] = sh * cr + ch * sp * sr; a[o + 9] = -cp * sr; a[o + 10] = ch * cr - sh * sp * sr; a[o + 11] = 0;  // right
  a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1;
  a[o + 16] = col[0]; a[o + 17] = col[1]; a[o + 18] = col[2]; a[o + 19] = col[3]; a[o + 20] = steer; a[o + 21] = spin; a[o + 22] = code; a[o + 23] = dip;
}
/** Marks instances [from, to) for upload. */
export function flushCars(m, from, to) {
  if (to > from) { if (pool.updateRanges.length > 60) { pool.clearUpdateRanges(); pool.addUpdateRange(0, pool.array.length); } else pool.addUpdateRange(m.userData.at + from * 24, (to - from) * 24); pool.needsUpdate = true; }
  m.count = to; m.visible = to > 0;
}

// what stands on German streets: mostly black, grey and white [sRGB, weight, metallic]
const PAINTS = [[0x0b0c0e, 19, 1], [0x050506, 8, 0], [0x3a3e43, 12, 1], [0x6b6f73, 9, 1], [0x9a9ea2, 9, 1], [0xe4e4e0, 17, 0], [0xc9ccce, 4, 1], [0x14233f, 6, 1], [0x1d4a86, 4, 1], [0x6f8ba6, 2, 1], [0x8f1218, 4, 0], [0x5a0f16, 2, 1], [0x223329, 2, 1], [0x4a4036, 2, 1], [0xb9a98c, 1.5, 1], [0xc7541a, .8, 1], [0xd9b41c, .5, 0]];
const total = PAINTS.reduce((s, p) => s + p[1], 0), tmp = new THREE.Color();
/** r in 0..1 picks the paint, seed drives plates, rims and trim. */
export function carColor(r, seed, type, out = []) {
  let k = r * total, i = 0; if (type === VAN && r > .45) i = 5; else while (k > PAINTS[i][1] && i < PAINTS.length - 1) k -= PAINTS[i++][1];
  tmp.setHex(type === BUS ? 0x9c1019 : PAINTS[i][0]); out[0] = tmp.r; out[1] = tmp.g; out[2] = tmp.b; out[3] = Math.min(.999, Math.max(.001, seed)) + (type !== BUS && PAINTS[i][2] ? 1 : 0); return out;
}
