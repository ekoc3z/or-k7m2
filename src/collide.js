// Ground surface lookup and 2D collision of an oriented box against walls, posts and other cars.
import { gz, HALF, X0, WX } from './common.js';

const RES = 4, S = WX * RES, SH = 2 * HALF * RES, C = 8, NC = Math.ceil(2 * HALF / C), NX = Math.ceil(WX / C);
export async function loadGround(world) {
  const [surf, houses] = await Promise.all([gz('assets/city/surface.bin.gz', Uint8Array), gz('assets/city/collide.bin.gz', Float32Array)]);
  // the basin of the Karlsbrunnen is not a house, so the city data knows no walls for it
  const FX = -16.2, FZ = -191.9, FR = 4.3, basin = []; for (let k = 0; k < 12; k++) for (const q of [k, k + 1]) basin.push(FX + FR * Math.cos(q * Math.PI / 6), FZ + FR * Math.sin(q * Math.PI / 6));
  const seg = new Float32Array(houses.length + basin.length); seg.set(houses); seg.set(basin, houses.length);
  for (let i = -18; i <= 18; i++) for (let j = -18; j <= 18; j++) if (i * i + j * j < (FR * RES) ** 2) { const k = ((HALF - FZ) * RES + j | 0) * S + ((FX - X0) * RES + i | 0); surf[k] = surf[k] & 240 | 9; }
  const at = (x, z) => { const i = (x - X0) * RES | 0, j = (HALF - z) * RES | 0; return i < 0 || j < 0 || i >= S || j >= SH ? 0 : surf[j * S + i]; };
  // walls bucketed in 8 m cells (compressed rows)
  const n = seg.length / 4, count = new Uint32Array(NX * NC + 1), visit = f => { for (let q = 0; q < n; q++) { const [a, b, c, d] = seg.subarray(q * 4, q * 4 + 4), i0 = Math.max(0, (Math.min(a, c) - .5 - X0) / C | 0), i1 = Math.min(NX - 1, (Math.max(a, c) + .5 - X0) / C | 0), j0 = Math.max(0, (Math.min(b, d) - .5 + HALF) / C | 0), j1 = Math.min(NC - 1, (Math.max(b, d) + .5 + HALF) / C | 0); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (segBox(a, b, c, d, i * C + X0 - .5, j * C - HALF - .5, C + 1)) f(i * NC + j, q); } };
  visit(k => count[k + 1]++); for (let i = 0; i < NX * NC; i++) count[i + 1] += count[i];
  const list = new Uint32Array(count[NX * NC]), fill = count.slice(); visit((k, q) => { list[fill[k]++] = q; });
  const PLAIN = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 1, 3, 4, 6, 7, 8];      // 10 and up: ground of a passage, with a house above
  world.surfaceAt = (x, z) => PLAIN[at(x, z) & 15];
  world.coverAt = (x, z) => (at(x, z) & 15) > 9;
  world.groundY = (x, z) => world.heightAt(x, z) + (at(x, z) >> 4) / 100;
  const SLAB = 1.3, HEAD = 1.9;      // thickness of a street bridge, room a body needs below it
  /** The ground for somebody at height y: under a street bridge that is the track bed. */
  world.baseY = (x, z, y) => { const d = world.deckOf(x, z); if (d) { const t = d.y(x, z); if (y < t - SLAB) return Math.min(world.land(x, z), t - .6); } return world.groundY(x, z); };
  /** Underside of the street bridge above somebody at height y, else very high. */
  world.lidY = (x, z, y) => { const d = world.deckOf(x, z); if (!d) return 1e9; const t = d.y(x, z) - SLAB; return y < t ? t : 1e9; };
  /** Where somebody going in the direction dx, dz belongs: along a bridge means on it, across means below. A height to start baseY with. */
  world.levelOf = (x, z, dx, dz) => { const d = world.deckOf(x, z); return d && Math.abs(dx * d.u[0] + dz * d.u[1]) < .8 * Math.hypot(dx, dz) ? -1e3 : 1e3; };
  /** Bridge parts in the way of feet at height y: railing, piers, and where the slope leaves too little room. */
  world.deckWall = (x, z, y) => { for (const d of world.decks) { if ((x - d.c[0]) ** 2 + (z - d.c[1]) ** 2 > 1e4) continue; const t = d.y(x, z); if (y > t + .75) continue; if (y >= t - SLAB) { for (const r of d.rails) if (near(r, x, z) < .04) return true; } else if (d.has(x, z)) { if (world.land(x, z) > t - SLAB - HEAD) return true; for (const p of d.piers) if (Math.abs(p[0] - x) < .45 && Math.abs(p[1] - z) < .45) return true; } } return false; };
  const near = (r, x, z) => { const ex = r[2] - r[0], ez = r[3] - r[1], t = Math.min(1, Math.max(0, ((x - r[0]) * ex + (z - r[1]) * ez) / (ex * ex + ez * ez + 1e-9))); return (r[0] + ex * t - x) ** 2 + (r[1] + ez * t - z) ** 2; };
  world.railRay = (x, z, dx, dz, y) => { let best = 1e9; world.rails(x + dx * 8, z + dz * 8, y, (a, b, c, d) => { const ex = c - a, ez = d - b, k = dx * ez - dz * ex; if (Math.abs(k) < 1e-9) return; const t = ((a - x) * ez - (b - z) * ex) / k, u = ((a - x) * dz - (b - z) * dx) / k; if (t > 0 && t < best && u >= 0 && u <= 1) best = t; }); return best; };
  /** Calls f for the railings near a spot at height y, like walls(). */
  world.rails = (x, z, y, f) => { for (const d of world.decks) if ((x - d.c[0]) ** 2 + (z - d.c[1]) ** 2 < 1e4 && Math.abs(d.y(x, z) + .5 - y) < 1.4) for (const r of d.rails) if (Math.abs(r[0] - x) < 9 && Math.abs(r[1] - z) < 9) f(...r); };
  world.seg = seg; world.cells = { count, list };
  /** Calls f(ax, az, bx, bz) for walls near a circle. */
  world.walls = (x, z, r, f) => {
    const i0 = Math.max(0, (x - r - X0) / C | 0), i1 = Math.min(NX - 1, (x + r - X0) / C | 0), j0 = Math.max(0, (z - r + HALF) / C | 0), j1 = Math.min(NC - 1, (z + r + HALF) / C | 0);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (let k = count[i * NC + j]; k < count[i * NC + j + 1]; k++) { const q = list[k] * 4; f(seg[q], seg[q + 1], seg[q + 2], seg[q + 3]); }
  };
  world.blocked = (x, z, r) => {
    if ((at(x, z) & 15) === 9) return true; let hit = false;
    world.walls(x, z, r, (a, b, c, d) => { if (hit) return; const ex = c - a, ez = d - b, t = Math.min(1, Math.max(0, ((x - a) * ex + (z - b) * ez) / (ex * ex + ez * ez + 1e-9))); hit = (a + ex * t - x) ** 2 + (b + ez * t - z) ** 2 < r * r; }); return hit;
  };
  /** Distance along a ray (unit dx, dz) to the first wall, at most max. */
  world.ray = (x, z, dx, dz, max) => {
    let best = max; for (let s = 0; s < max; s += C * .9) world.walls(x + dx * Math.min(max, s + C * .45), z + dz * Math.min(max, s + C * .45), C * .5, (a, b, c, d) => { const ex = c - a, ez = d - b, k = dx * ez - dz * ex; if (Math.abs(k) < 1e-9) return; const t = ((a - x) * ez - (b - z) * ex) / k, u = ((a - x) * dz - (b - z) * dx) / k; if (t > 0 && t < best && u >= 0 && u <= 1) best = t; }); return best;
  };
}
function segBox(a, b, c, d, x, y, s) { let t0 = 0, t1 = 1; for (const [p, q, lo] of [[a, c - a, x], [b, d - b, y]]) { if (Math.abs(q) < 1e-9) { if (p < lo || p > lo + s) return false; continue; } let u = (lo - p) / q, v = (lo + s - p) / q; if (u > v) [u, v] = [v, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) return false; } return true; }

/** One rigid contact: normal (nx,nz) points into the car, depth > 0. other = null for fixed things. Returns closing speed. */
export function resolve(c, px, pz, nx, nz, depth, other, e = .12, mu = .14) {
  const rx = px - c.x, rz = pz - c.z, vx = c.vx + c.w * rz, vz = c.vz - c.w * rx;      // spin w is counter-clockwise seen from above
  let ox = 0, oz = 0; const im = 1 / c.m, ii = 1 / c.I, om = other ? 1 / other.mass : 0; if (other) { ox = other.vx || 0; oz = other.vz || 0; }
  const share = im / (im + om); c.x += nx * depth * share; c.z += nz * depth * share;
  const rvx = vx - ox, rvz = vz - oz, vn = rvx * nx + rvz * nz; if (vn >= 0) return 0;
  const rn = rz * nx - rx * nz, j = -(1 + e) * vn / (im + om + rn * rn * ii), tx = -nz, tz = nx, vt = rvx * tx + rvz * tz, rt = rz * tx - rx * tz, jt = Math.max(-mu * j, Math.min(mu * j, -vt / (im + om + rt * rt * ii)));
  const ix = nx * j + tx * jt, iz = nz * j + tz * jt; c.vx += ix * im; c.vz += iz * im; c.w += (rz * ix - rx * iz) * ii;
  if (other) { other.ix = -ix * om; other.iz = -iz * om; } return -vn;
}

/** Car box against nearby walls. c: {x,z,a,hl,hw,...}. Returns the hardest closing speed. */
export function hitWalls(c, world) {
  const fx = Math.cos(c.a), fz = -Math.sin(c.a), rx = -fz, rz = fx; let hard = 0;
  const feel = (a, b, e, d) => {
    const ex = e - a, ez = d - b, L = Math.hypot(ex, ez); if (L < .02) return; const ux = ex / L, uz = ez / L; let nx = -uz, nz = ux, s = (c.x - a) * nx + (c.z - b) * nz; if (s < 0) { nx = -nx; nz = -nz; s = -s; }
    if (s > 3) return;
    let deep = 0, hx = 0, hz = 0;                                            // car corners behind the wall
    for (let k = 0; k < 4; k++) { const p = k & 1 ? c.hl : -c.hl, q = k & 2 ? c.hw : -c.hw, x = c.x + fx * p + rx * q, z = c.z + fz * p + rz * q, t = (x - a) * ux + (z - b) * uz, m = (x - a) * nx + (z - b) * nz; if (m < -deep && m > -1.6 && t > -.02 && t < L + .02) { deep = -m; hx = x; hz = z; } }
    if (deep > 0) { hard = Math.max(hard, resolve(c, hx, hz, nx, nz, deep, null)); return; }
    for (let k = 0; k < 2; k++) {                                            // wall ends inside the car
      const x = k ? e : a, z = k ? d : b, dx = x - c.x, dz = z - c.z, p = dx * fx + dz * fz, q = dx * rx + dz * rz, op = c.hl - Math.abs(p), oq = c.hw - Math.abs(q);
      if (op > 0 && oq > 0) { const side = oq < op, sx = side ? -Math.sign(q) * rx : -Math.sign(p) * fx, sz = side ? -Math.sign(q) * rz : -Math.sign(p) * fz; hard = Math.max(hard, resolve(c, x, z, sx, sz, Math.min(op, oq), null)); }
    }
  }; world.walls(c.x, c.z, 3.2, feel); world.rails(c.x, c.z, c.y, feel); return hard;
}

/** Car box against an upright post. */
export function hitPost(c, x, z, r, heavy) {
  const fx = Math.cos(c.a), fz = -Math.sin(c.a), rx = -fz, rz = fx, dx = x - c.x, dz = z - c.z, p = dx * fx + dz * fz, q = dx * rx + dz * rz, cp = Math.max(-c.hl, Math.min(c.hl, p)), cq = Math.max(-c.hw, Math.min(c.hw, q)), gx = p - cp, gq = q - cq, g = Math.hypot(gx, gq);
  if (g > r) return -1; if (!heavy) return 1;
  let np, nq, depth; if (g > 1e-4) { np = -gx / g; nq = -gq / g; depth = r - g; } else if (c.hl - Math.abs(p) < c.hw - Math.abs(q)) { np = -Math.sign(p); nq = 0; depth = c.hl - Math.abs(p) + r; } else { np = 0; nq = -Math.sign(q); depth = c.hw - Math.abs(q) + r; }
  return resolve(c, c.x + fx * cp + rx * cq, c.z + fz * cp + rz * cq, fx * np + rx * nq, fz * np + rz * nq, depth, null, .1, .3);
}

/** Two oriented boxes. o: {x,z,heading,halfL,halfW,vx,vz,mass}. Returns closing speed or -1; the push for o is left in o.ix/o.iz. */
export function hitCar(c, o) {
  const dx = o.x - c.x, dz = o.z - c.z, R = c.hl + o.halfL + .5; if (dx * dx + dz * dz > R * R) return -1;
  const A = [Math.cos(c.a), -Math.sin(c.a)], B = [Math.cos(o.heading), -Math.sin(o.heading)], ax = [A, [-A[1], A[0]], B, [-B[1], B[0]]]; let best = 1e9, nx = 0, nz = 0;
  for (const [x, z] of ax) { const ra = c.hl * Math.abs(A[0] * x + A[1] * z) + c.hw * Math.abs(-A[1] * x + A[0] * z), rb = o.halfL * Math.abs(B[0] * x + B[1] * z) + o.halfW * Math.abs(-B[1] * x + B[0] * z), d = dx * x + dz * z, ov = ra + rb - Math.abs(d); if (ov <= 0) return -1; if (ov < best) { best = ov; const s = d > 0 ? -1 : 1; nx = x * s; nz = z * s; } }
  let px = 0, pz = 0, n = 0; const add = (x, z, C, a, l, w) => { const u = (x - C.x) * a[0] + (z - C.z) * a[1], v = -(x - C.x) * a[1] + (z - C.z) * a[0]; if (Math.abs(u) <= l + .05 && Math.abs(v) <= w + .05) { px += x; pz += z; n++; } };
  for (let k = 0; k < 4; k++) { const p = k & 1 ? 1 : -1, q = k & 2 ? 1 : -1; add(c.x + A[0] * c.hl * p - A[1] * c.hw * q, c.z + A[1] * c.hl * p + A[0] * c.hw * q, o, B, o.halfL, o.halfW); add(o.x + B[0] * o.halfL * p - B[1] * o.halfW * q, o.z + B[1] * o.halfL * p + B[0] * o.halfW * q, c, A, c.hl, c.hw); }
  if (!n) { px = (c.x + o.x) / 2; pz = (c.z + o.z) / 2; n = 1; } o.ix = o.iz = 0; return resolve(c, px / n, pz / n, nx, nz, best, o, .15, .3);
}
