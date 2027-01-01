// A clothed body as one soft surface: simple shapes melt into each other, a fine net is laid over them, and every point of the net knows its bones.
import { clamp, lerp, smooth } from './common.js';

const { sin, cos, abs, sqrt, min, max, atan2, exp, ceil } = Math;
/** Joint heights and half widths of a person, 1.90 m tall: legs are half of that, the hands hang to the middle of the thigh. */
export const MAN = { hip: 1.005, knee: .545, sho: 1.488, elb: 1.185, wri: .930, sz: .179, ez: .205, hz: .095 };
const LIFT = .62, OPEN = .16;      // arms and legs stand off this far while the net is laid, or sleeve and chest and the two legs would melt together

const egg = (x, y, z, cx, cy, cz, a, b, c) => { x = (x - cx) / a; y = (y - cy) / b; z = (z - cz) / c; const k = sqrt(x * x + y * y + z * z); x /= a; y /= b; z /= c; return k * (k - 1) / (sqrt(x * x + y * y + z * z) || 1e-6); };
const rod = (x, y, z, A, B) => { const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2]; x -= A[0]; y -= A[1]; z -= A[2]; const t = clamp((x * ux + y * uy + z * uz) / (ux * ux + uy * uy + uz * uz)); x -= ux * t; y -= uy * t; z -= uz * t; return sqrt(x * x + y * y + z * z) - lerp(A[3], B[3], t); };
const melt = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * .25; }, cut = (a, b, k) => -melt(-a, -b, k), bump = (x, w) => exp(-((x / w) ** 2));
const limb = (T, k) => (x, y, z) => { let d = rod(x, y, z, T[0], T[1]); for (let i = 1; i + 1 < T.length; i++) d = melt(d, rod(x, y, z, T[i], T[i + 1]), k); return d; };
/** From the pose of the net to hanging arms or closed legs, right side. */
const fold = (y, z, py, pz, a) => { const c = cos(a), s = sin(a); y -= py; z -= pz; return [py + y * c - z * s, pz + y * s + z * c]; };
/** Folds of cloth: narrow ridges that run slantwise and fade out part of the way round a limb. */
const crest = x => (.5 + .5 * sin(x)) ** 3, creases = (y, a) => crest(y * 66 + 2.3 * sin(a - .7) + .9 * sin(a * 2 + y * 11)) * smooth(-.5, .6, sin(a + y * 9 + 1.3)) + .8 * crest(y * 49 - 2.9 * sin(a + 1.1)) * smooth(-.4, .7, sin(a * 2 - y * 7)) - .30;

/** What covers chest and arms. o: loose, slim, hem (height), hood, coat (a skirt down to the hem), open (half angle of an open front). */
export function jacket(o) {
  const M = MAN, L = o.loose ?? .010, w = o.slim ?? 1, hem = o.hem ?? .93;
  const trunk = (x, y, z) => {
    let d = egg(x, y, z, .004, 1.335, 0, .110, .215, .150 * w); d = melt(d, egg(x, y, z, .052, 1.400, .074 * w, .060, .070, .082), .05); d = melt(d, egg(x, y, z, -.056, 1.420, .078 * w, .058, .105, .084), .05); d = melt(d, egg(x, y, z, -.012, 1.315, .092 * w, .080, .135, .058), .05);
    d = melt(d, egg(x, y, z, .006, 1.115, 0, .104, .170, .134 * w * (o.waist ?? 1)), .08); d = melt(d, rod(x, y, z, [-.020, 1.590, .026, .047], [-.008, 1.494, .146, .046]), .06); d = melt(d, egg(x, y, z, -.004, .975, 0, .126, .135, .168), .08);
    if (o.coat) { const r = sqrt((x / .84) ** 2 + z * z) * .9 - lerp(.166, .206, clamp((1.02 - y) / .26)) * .9; d = melt(d, cut(r, y - 1.03, .04), .05); }
    return cut(cut(d - L, hem - y, .012), y - 1.588, .02);
  };
  const H = [[.074, 1.535, .040, .014], [.050, 1.560, .078, .020], [-.004, 1.582, .104, .026], [-.066, 1.586, .096, .032], [-.112, 1.575, .058, .036], [-.128, 1.566, 0, .038]], ring = limb(H, .01), hood = o.hood ? (x, y, z) => melt(ring(x, y, z), egg(x, y, z, -.134, 1.500, 0, .040, .100, .098), .045) : null;
  const sleeve0 = limb([[0, M.sho - .008, M.sz, .047], [.002, 1.345, M.sz + .013, .045], [0, M.elb, M.ez, .039], [.006, M.elb - .10, M.ez + .002, .039], [.010, M.wri, M.ez + .004, .031]], .02), sleeve = (x, y, z) => cut(melt(melt(sleeve0(x, y, z), egg(x, y, z, .002, 1.450, M.sz + .003, .054, .078, .045), .03), egg(x, y, z, .008, 1.345, M.sz + .012, .044, .085, .038), .03) - L * 1.1, M.wri + .014 - y, .008);
  const parts = (x, y, z) => { z = abs(z); const q = fold(y, z, M.sho, M.sz, LIFT); return [trunk(x, y, z), sleeve(x, ...q), q, hood ? hood(x, y, z) : 9]; };
  const soft = (x, y, z) => { const [t, a, , h] = parts(x, y, z), d = melt(t, a, .045); return h < .1 ? melt(d, h, .036) : d; };
  const wrinkle = (x, y, z) => {
    const s = z < 0 ? 2.1 : 0, [t, a, q, h] = parts(x, y, z); const flat = smooth(.004, .030, abs(h - min(t, a))); if (h < min(t, a)) return .003 * flat * sin(y * 70 + 9 * abs(z)) * bump(x + .13, .07);
    if (a < t) { const e = atan2(q[1] - lerp(M.sz, M.ez, clamp((M.sho - q[0]) / .31)), x); return creases(q[0] + s, e + s) * (.0008 + .0048 * bump(q[0] - M.elb, .06) + .0046 * bump(q[0] - M.wri - .08, .05) + .0024 * bump(q[0] - 1.40, .06)) * smooth(M.wri + .01, M.wri + .04, q[0]); }
    const e = atan2(z, x), dip = o.open ? .009 * smooth(o.open + .03, o.open - .02, abs(e)) : 0; return (creases(y + s * .3, e) * (.0010 + .0042 * bump(y - 1.08, .07) + .0024 * bump(y - .99, .05)) + .0035 * sin(y * 60 + abs(z) * 46) * bump(y - 1.36, .09) * smooth(.09, .15, abs(z))) * flat - dip;
  };
  const weigh = (x, y, z) => {
    const [t, a, q] = parts(x, y, z), S = z < 0 ? 'L' : 'R', e = smooth(-.035, .035, t - a) * smooth(-.06, .11, M.sho - q[0]), f = smooth(M.elb + .055, M.elb - .055, q[0]), up = (1 - e) * (1 - e), on = e * e, low = smooth(1.22, .96, y), W = [];
    const c = smooth(o.coat ? 1.0 : 1.04, hem, y) * (o.coat ? .85 : .62) * smooth(0, .07, abs(z)); // behind, a short jacket hangs on the seat of the trousers
    const b = o.coat ? 0 : smooth(1.07, hem + .03, y) * smooth(.05, -.05, x), e2 = smooth(-.10, .12, MAN.hip - y) * smooth(-.012, .030, abs(z));
    W.push(['chest', up * (1 - low)], ['hips', up * low * lerp(1 - c, (1 - e2) * (1 - e2), b)], ['but' + S, up * low * lerp(c, 2 * e2 * (1 - e2), b)], ['leg' + S, up * low * b * e2 * e2], ['cap' + S, 2 * e * (1 - e)], ['arm' + S, on * (1 - f) * (1 - f)], ['elb' + S, on * 2 * f * (1 - f)], ['fore' + S, on * f * f]); return W;
  };
  /** The point of the coat at height y, seen from angle a; out = how far in front of it. */
  const on = (y, a, out = 0) => { let r = .02, s = .03; const c = cos(a), n = sin(a); for (let i = 0; i < 34; i++) { if (trunk(r * c, y, abs(r * n)) < 0) r += s; else { r -= s; s *= .5; r += s; } } return [(r + out) * c, y, (r + out) * n]; };
  return { soft, wrinkle, weigh, on, pose: ARMS, box: [-.20, .20, hem - .03, 1.66, .64] };
}

/** Trousers. o: loose, hemr (radius at the ankle), slim. */
export function trousers(o = {}) {
  const M = MAN, L = o.loose ?? .006, r = o.hemr ?? .050, h = M.hz, top = o.top ?? .93, thin = y => .024 * smooth(top - .005, top + .05, y);
  const leg0 = limb([[.002, .955, h, .090], [.010, .80, h + .004, .082], [.010, .65, h + .002, .066], [.008, M.knee, h, .058], [-.010, .42, h, .056], [-.012, .25, h, lerp(.046, r, .6)], [-.006, .12, h, r]], .03), leg = (x, y, z) => cut(melt(melt(melt(leg0(x, y, z), egg(x, y, z, .030, .79, h + .008, .062, .17, .060), .03), egg(x, y, z, -.029, .415, h, .040, .11, .043), .03), egg(x, y, z, .026, M.knee + .005, h, .040, .050, .042), .02) - L + thin(y), .118 - y, .008);
  const seat = (x, y, z) => cut(melt(egg(x, y, z, -.002, .985, 0, .110, .115, .152), egg(x, y, z, -.048, .950, .068, .080, .092, .078), .04) - L + thin(y), y - 1.05, .01);
  const parts = (x, y, z) => { z = abs(z); const q = fold(y, z, M.hip, M.hz, OPEN); return [seat(x, y, z), leg(x, ...q), q]; }, soft = (x, y, z) => { const [s, l] = parts(x, y, z); return melt(s, l, .035); };
  const wrinkle = (x, y, z) => { const s = z < 0 ? 1.7 : 0, [, , q] = parts(x, y, z), e = atan2(q[1] - h, x); return creases(q[0] * .9 + s, e + s) * (.0006 + .0046 * bump(q[0] - M.knee + .02, .07) + (o.calm ? .0034 : .0062) * bump(q[0] - .18, .055) + .0034 * bump(q[0] - .87, .05)) * smooth(.115, .14, q[0]); };
  const weigh = (x, y, z) => { const [, , q] = parts(x, y, z), S = z < 0 ? 'L' : 'R', e = smooth(-.10, .12, M.hip - q[0]) * smooth(-.012, .030, abs(z)), f = smooth(M.knee + .065, M.knee - .065, q[0]), on = e * e; return [['hips', (1 - e) * (1 - e)], ['but' + S, 2 * e * (1 - e)], ['leg' + S, on * (1 - f) * (1 - f)], ['kne' + S, on * 2 * f * (1 - f)], ['shin' + S, on * f * f]]; };
  return { soft, wrinkle, weigh, pose: LEGS, box: [-.18, .18, .09, 1.08, .36] };
}

/** How each bone stands while the net is laid: [height and width of the joint, angle], right side. */
const ARMS = { cap: [MAN.sho, MAN.sz, LIFT / 2], arm: [MAN.sho, MAN.sz, LIFT], elb: [MAN.sho, MAN.sz, LIFT], fore: [MAN.sho, MAN.sz, LIFT] }, LEGS = { but: [MAN.hip, MAN.hz, OPEN / 2], leg: [MAN.hip, MAN.hz, OPEN], kne: [MAN.hip, MAN.hz, OPEN], shin: [MAN.hip, MAN.hz, OPEN] };

/** Lays the net (cells of h metres) and hands every point to put(x, y, z, normal, bones, shade), every triangle to tri(a, b, c). */
export function weave(g, put, tri, h = .0125) {
  const [x0, x1, y0, y1, zz] = g.box, nx = ceil((x1 - x0) / h / 4) * 4 + 1, ny = ceil((y1 - y0) / h / 4) * 4 + 1, n2 = ceil(zz / h / 4) * 4, nz = n2 * 2, V = new Float32Array(nx * ny * nz), id = (i, j, k) => (k * ny + j) * nx + i, Z = k => (k - n2 + .5) * h, f = g.soft;
  // the right half only, the left is its mirror; blocks far from the surface are filled with one value
  for (let K = 0; K < n2; K += 4) for (let J = 0; J < ny; J += 4) for (let I = 0; I < nx; I += 4) {
    const d = f(x0 + (I + 1.5) * h, y0 + (J + 1.5) * h, (K + 2) * h), far = abs(d) > h * 5; for (let k = K; k < K + 4; k++) for (let j = J; j < min(ny, J + 4); j++) for (let i = I; i < min(nx, I + 4); i++) V[id(i, j, n2 + k)] = V[id(i, j, n2 - 1 - k)] = far ? d : f(x0 + i * h, y0 + j * h, (k + .5) * h);
  }
  const ix = new Int32Array(V.length).fill(-1), F = (x, y, z) => f(x, y, z) - g.wrinkle(x, y, z), E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]], v = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let m = 0; for (let c = 0; c < 8; c++) { v[c] = V[id(i + (c & 1), j + (c >> 1 & 1), k + (c >> 2))]; if (v[c] < 0) m |= 1 << c; } if (!m || m === 255) continue;
    let x = 0, y = 0, z = 0, n = 0; for (const [a, b] of E) if ((m >> a & 1) !== (m >> b & 1)) { const t = v[a] / (v[a] - v[b]); x += lerp(a & 1, b & 1, t); y += lerp(a >> 1 & 1, b >> 1 & 1, t); z += lerp(a >> 2, b >> 2, t); n++; }
    x = x0 + (i + x / n) * h; y = y0 + (j + y / n) * h; z = Z(k + z / n); let gx, gy, gz, l, mid; const e = .002, slope = () => { const a = F(x + e, y - e, z - e), b = F(x - e, y - e, z + e), c = F(x - e, y + e, z - e), d = F(x + e, y + e, z + e); gx = a - b - c + d; gy = c - a - b + d; gz = b - a - c + d; l = sqrt(gx * gx + gy * gy + gz * gz) || 1e-9; mid = (a + b + c + d) / 4; };
    slope(); { const d = clamp(mid * 4 * e / l, -h, h) / l; x -= gx * d; y -= gy * d; z -= gz * d; } slope(); { const d = clamp(mid * 4 * e / l, -h, h) / l; x -= gx * d; y -= gy * d; z -= gz * d; } gx /= l; gy /= l; gz /= l;
    const shade = clamp(.40 + .30 * f(x + gx * .03, y + gy * .03, z + gz * .03) / .03 + .34 * f(x + gx * .08, y + gy * .08, z + gz * .08) / .08, .52, 1);
    // back to hanging arms and closed legs: undo what the bones at this point would do
    let W = g.weigh(x, y, z).filter(b => b[1] > .004).sort((a, b) => b[1] - a[1]).slice(0, 4); const sum = W.reduce((s, b) => s + b[1], 0), s = z < 0 ? -1 : 1, zr = z * s; let a = 0, b = 0, ty = 0, tz = 0; W = W.map(([name, w]) => [name, w / sum]);
    for (const [name, w] of W) { const P = g.pose[name.slice(0, -1)], c = P ? cos(P[2]) : 1, n = P ? sin(P[2]) : 0; a += w * c; b += w * n; if (P) { ty += w * (P[0] - P[0] * c - P[1] * n); tz += w * (P[1] + P[0] * n - P[1] * c); } }
    const D = a * a + b * b, Y = y - ty, Q = zr - tz, ny_ = a * gy - b * gz * s, nz_ = b * gy + a * gz * s, nl = sqrt(gx * gx + ny_ * ny_ + nz_ * nz_); ix[id(i, j, k)] = put(x, (a * Y - b * Q) / D, s * (b * Y + a * Q) / D, [gx / nl, ny_ / nl, s * nz_ / nl], W, shade);
  }
  const quad = (a, b, c, d, flip) => { if (flip) { tri(a, c, b); tri(a, d, c); } else { tri(a, b, c); tri(a, c, d); } };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const o = V[id(i, j, k)] < 0; if (o !== V[id(i + 1, j, k)] < 0) quad(ix[id(i, j - 1, k - 1)], ix[id(i, j, k - 1)], ix[id(i, j, k)], ix[id(i, j - 1, k)], !o); if (o !== V[id(i, j + 1, k)] < 0) quad(ix[id(i - 1, j, k - 1)], ix[id(i - 1, j, k)], ix[id(i, j, k)], ix[id(i, j, k - 1)], !o); if (o !== V[id(i, j, k + 1)] < 0) quad(ix[id(i - 1, j - 1, k)], ix[id(i, j - 1, k)], ix[id(i, j, k)], ix[id(i - 1, j, k)], !o); }
}
