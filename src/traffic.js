// Moving traffic and parked cars. Lanes are laid out once from the street graph around the parked cars; drivers follow them,
// keep their distance (IDM), book a junction before entering it, and stop for anything that stands in their path.
import * as THREE from 'three';
import { U, GLSL, BEND, HALF, X0, WX, GROUND, rand, clamp } from './common.js';
import { signal } from './signals.js';
import { DIMS, BITS, HATCH, SALOON, ESTATE, SUV, VAN, BUS, carMesh, setCar, flushCars, carColor } from './carmodels.js';

const MAX = 48, REACH = 350, LANE = 3.15, isRoad = c => c >= 6 && c <= 8;
const pickType = r => r < .36 ? HATCH : r < .50 ? SALOON : r < .70 ? ESTATE : r < .91 ? SUV : VAN;

/** Overlap of two cars, each seen as three discs along its axis. Returns depth, leaves the direction a -> b in hitX, hitZ. */
let hitX = 0, hitZ = 0;
function touch(ax, az, ah, al, aw, bx, bz, bh, bl, bw) {
  const R = al + bl + .5; if ((bx - ax) ** 2 + (bz - az) ** 2 > R * R) return 0;
  const ca = Math.cos(ah), sa = -Math.sin(ah), cb = Math.cos(bh), sb = -Math.sin(bh); let best = 0;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const dx = bx + cb * j * (bl - bw) - ax - ca * i * (al - aw), dz = bz + sb * j * (bl - bw) - az - sa * i * (al - aw), d = Math.hypot(dx, dz) || .01, q = aw + bw - d; if (q > best) { best = q; hitX = dx / d; hitZ = dz / d; }
  }
  return best;
}

// ================================================================ thrown cars: up, over and back on their wheels
export const landed = [];                                                      // [x, z, speed] of cars that came down, for sound and dust
const TOSS = 13, TAU = Math.PI * 2, rise = r => Math.abs(Math.sin(r / 2)) * 1.45;
function toss(s, up) { s.up = Math.min(17, Math.max(0, s.up) + up); const T = 2 * s.up / TOSS + (s.h > 0 ? s.h / s.up : 0), left = Math.atan2(Math.sin(s.r), Math.cos(s.r)); s.r = left; s.vr = ((s.up > 6.5 ? (s.up > 13 ? 2 : 1) * (Math.random() < .5 ? -1 : 1) * TAU : 0) - left) / T; }
function lift(s, dt) {
  if (!(s.h > 0 || s.up > 0)) return false; s.up -= TOSS * dt; s.h += s.up * dt; s.r += s.vr * dt; if (s.h > 0) return true;
  const v = -s.up; s.h = 0; s.r = s.vr = 0; s.up = v > 5 ? v * .24 : 0; landed.push([s, v]); return s.up > 0;
}

// ================================================================ parked cars
function buildParked(world) {
  // the real streets are parked full, which leaves no room to drive for fun: keep two in five, and none around the start
  const src = world.props.cars.filter(([x, z, , q]) => q % 101 < 41 && (x - 120) ** 2 + (z - 716) ** 2 > 8100), n = src.length, F = () => new Float32Array(n), X = F(), Z = F(), Y = F(), H = F(), P = F(), R = F(), C = F(), S = F(), T = new Uint8Array(n);
  const CS = 25, NC = Math.ceil(2 * HALF / CS), NX = Math.ceil(WX / CS), head = new Int32Array(NX * NC).fill(-1), next = new Int32Array(n), cell = new Int32Array(n), ci = v => clamp((v + HALF) / CS | 0, 0, NC - 1), cx = v => clamp((v - X0) / CS | 0, 0, NX - 1);
  const link = i => { const k = cell[i] = cx(X[i]) * NC + ci(Z[i]); next[i] = head[k]; head[k] = i; };
  const unlink = i => { let k = head[cell[i]]; if (k === i) { head[cell[i]] = next[i]; return; } while (next[k] !== i) k = next[k]; next[k] = next[i]; };
  const settle = i => {
    const fx = Math.cos(H[i]), fz = -Math.sin(H[i]), y = Y[i] ? Y[i] + .5 : world.levelOf(X[i], Z[i], fx, fz), g = (x, z) => world.baseY(x, z, y), a = g(X[i] + fx * 1.35, Z[i] + fz * 1.35), b = g(X[i] - fx * 1.35, Z[i] - fz * 1.35), l = g(X[i] + fz * .75, Z[i] - fx * .75), r = g(X[i] - fz * .75, Z[i] + fx * .75);
    Y[i] = (a + b + l + r) / 4; P[i] = Math.atan2(a - b, 2.7); R[i] = Math.atan2(l - r, 1.5);
  };
  for (let i = 0; i < n; i++) { const [x, z, h, q] = src[i]; X[i] = x; Z[i] = z; H[i] = h; T[i] = pickType(q % 997 / 997); C[i] = q % 1009 / 1009; S[i] = q % 911 / 911; link(i); settle(i); }
  const slides = Array.from({ length: 24 }, () => ({ i: -1, vx: 0, vz: 0, w: 0, h: 0, up: 0, r: 0, vr: 0 })), moved = [], tmp = [];
  const self = {
    n, X, Z, Y, H, P, R, C, S, T, moved, dirty: true, head, next, NC, NX, CS,
    near(x, z, r, out) {
      out.length = 0; const r2 = r * r;
      for (let a = cx(x - r); a <= cx(x + r); a++) for (let b = ci(z - r); b <= ci(z + r); b++) for (let i = head[a * NC + b]; i >= 0; i = next[i]) if ((X[i] - x) ** 2 + (Z[i] - z) ** 2 < r2) out.push(i);
      return out;
    },
    get(i, out) { const d = DIMS[T[i]]; out.x = X[i]; out.z = Z[i]; out.y = Y[i] || world.groundY(X[i], Z[i]); out.heading = H[i]; out.halfL = d.halfL; out.halfW = d.halfW; out.vx = out.vz = 0; for (const s of slides) if (s.i === i) { out.vx = s.vx; out.vz = s.vz; } return out; },
    hide(i) { unlink(i); X[i] = Z[i] = 1e5; }, held: new Set(),
    slide: i => slides.find(q => q.i === i),
    take(i) { const s = slides.find(q => q.i === i); if (s) s.i = -1; self.held.add(i); },
    put(i, x, y, z, h, p, r) { unlink(i); X[i] = x; Y[i] = y; Z[i] = z; H[i] = h; P[i] = p; R[i] = r; link(i); self.dirty = true; },
    give(i, vx, vz, up, spin) { self.held.delete(i); const s = slides.find(q => q.i < 0), g = world.baseY(X[i], Z[i], Y[i]); self.dirty = true; if (!s) { Y[i] = g; settle(i); return; } Object.assign(s, { i, vx, vz, w: spin, up, h: Math.max(.01, Y[i] - g), r: 0, vr: 0 }); if (!moved.includes(i)) { moved.push(i); if (moved.length > 80) moved.shift(); } },
    push(i, ix, iz, spin, up = 0) { if (self.held.has(i)) return;
      let s = slides.find(q => q.i === i) || slides.find(q => q.i < 0); if (!s) return; if (s.i < 0) { s.i = i; s.vx = s.vz = s.w = s.h = s.up = s.r = s.vr = 0; }
      s.vx = clamp(s.vx + ix, -14, 14); s.vz = clamp(s.vz + iz, -14, 14); s.w = clamp(s.w + spin, -4, 4); if (up) toss(s, up); if (!moved.includes(i)) { moved.push(i); if (moved.length > 80) moved.shift(); }
    },
    update(dt) {
      for (const s of slides) {
        const i = s.i; if (i < 0) continue; const air = lift(s, dt), v = Math.hypot(s.vx, s.vz), k = air ? 1 : Math.max(0, 1 - 7.5 * dt / Math.max(v, .01)), d = DIMS[T[i]];
        s.vx *= k; s.vz *= k; if (!air) s.w *= Math.exp(-3.5 * dt); const x = X[i] + s.vx * dt, z = Z[i] + s.vz * dt;
        if (world.blocked(x, z, .95)) { s.vx *= -.2; s.vz *= -.2; } else { unlink(i); X[i] = x; Z[i] = z; H[i] += s.w * dt; link(i); }
        if (s.h < 1.2) self.near(X[i], Z[i], 6.5, tmp); else tmp.length = 0;                            // shove the neighbours along
        for (const j of tmp) if (j !== i) { const e = DIMS[T[j]], q = touch(X[i], Z[i], H[i], d.halfL, d.halfW, X[j], Z[j], H[j], e.halfL, e.halfW), u = s.vx * hitX + s.vz * hitZ; if (q > .02 && u > .15) { self.push(j, hitX * u * .55, hitZ * u * .55, 0); s.vx -= hitX * u * .7; s.vz -= hitZ * u * .7; } }
        settle(i); Y[i] += s.h + rise(s.r); R[i] += s.r; self.dirty = true; if (v < .12 && !air) s.i = -1;
      }
    },
  };
  return self;
}

// ================================================================ lanes
function buildNet(world, parked) {
  const { nodes: N, edges: E, axis } = world.graph, use = new Uint8Array(N.length), inside = n => Math.abs(N[n][0]) < 988 && Math.abs(N[n][1]) < 988, exit = new Set(), segs = [], at = new Map();
  for (const [ids] of E) ids.forEach((n, i) => { use[n] += i && i < ids.length - 1 ? 2 : 1; });
  for (const [ids, one, n, w, v, pr] of E) {
    let cur = []; const flush = () => { if (cur.length > 1) segs.push({ ids: cur, one, n, w, v: Math.max(v, 10) / 3.6, pr, a: cur[0], b: cur.at(-1), fwd: null, bwd: null }); cur = []; };
    ids.forEach((q, i) => { if (!inside(q)) { if (cur.length) exit.add(cur.at(-1)); flush(); return; } if (i && !inside(ids[i - 1])) exit.add(q); cur.push(q); if (use[q] > 2 && cur.length > 1) { flush(); cur = [q]; } }); flush();
  }
  // centre line, tangents and the free strip between parked cars and kerbs
  const near = [], one3 = {}, strips = (g, clear) => {                      // clear: parked cars reaching closer than this to the middle of a main road are taken away
    const { m, B } = g, free = g.free = new Uint8Array((m + 1) * B);
    for (let i = 0; i <= m; i++) {
      const x = g.c[i * 2], z = g.c[i * 2 + 1], tx = g.t[i * 2], tz = g.t[i * 2 + 1];
      for (let k = 0; k < B; k++) { const o = (k - (B - 1) / 2) * .2; free[i * B + k] = isRoad(world.surfaceAt(x - tz * o, z + tx * o)) || world.levelOf(x, z, tx, tz) < 0 ? 1 : 0; }     // o > 0 is right of the drawing direction
      for (const j of parked.near(x, z, g.w / 2 + 5, near)) {
        parked.get(j, one3); const dx = one3.x - x, dz = one3.z - z, along = dx * tx + dz * tz, side = -dx * tz + dz * tx, ch = Math.cos(one3.heading) * tx - Math.sin(one3.heading) * tz, sh = Math.sqrt(Math.max(0, 1 - ch * ch)), es = Math.abs(ch) * one3.halfL + sh * one3.halfW, eo = sh * one3.halfL + Math.abs(ch) * one3.halfW;
        if (Math.abs(along) < es + 2) { if (Math.abs(side) - eo < clear) { parked.hide(j); continue; } for (let k = Math.max(0, Math.ceil((side - eo) / .2 + (B - 1) / 2)); k <= Math.min(B - 1, Math.floor((side + eo) / .2 + (B - 1) / 2)); k++) free[i * B + k] = 0; }
      }
    }
  };
  for (const g of segs) {
    const p = g.ids.map(i => N[i]), cum = [0]; for (let i = 1; i < p.length; i++) cum.push(cum[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    const L = g.len = cum.at(-1), m = g.m = Math.max(2, Math.ceil(L / 2.5)), pt = s => { s = clamp(s, 0, L); let i = 0; while (i < p.length - 2 && cum[i + 1] < s) i++; const t = (s - cum[i]) / (cum[i + 1] - cum[i] || 1); return [p[i][0] + (p[i + 1][0] - p[i][0]) * t, p[i][1] + (p[i + 1][1] - p[i][1]) * t]; };
    g.c = new Float32Array((m + 1) * 2); g.t = new Float32Array((m + 1) * 2); g.B = Math.ceil((g.w + 1.2) / .2);
    for (let i = 0; i <= m; i++) { const s = L * i / m, [x, z] = pt(s), a = pt(s - 2.2), b = pt(s + 2.2), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; g.c[i * 2] = x; g.c[i * 2 + 1] = z; g.t[i * 2] = (b[0] - a[0]) / l; g.t[i * 2 + 1] = (b[1] - a[1]) / l; }
    for (const n of [g.a, g.b]) { if (!at.has(n)) at.set(n, []); at.get(n).push(g); }
  }
  // offset profile of one lane: nearest free strip to the wished offset, then relaxed like a string between the obstacles
  const profile = (g, want) => {
    const { m, B, free } = g, o = new Float32Array(m + 1), lo = new Float32Array(m + 1), hi = new Float32Array(m + 1), mid = (B - 1) / 2; let bad = 0, last = want;
    for (let i = 0; i <= m; i++) {
      let hit = -1; const w = clamp(want * .7 + last * .3, -mid * .2, mid * .2);
      for (const c of g.one ? [6, 5] : [5]) {
        const ok = k => { if (k < c || k > B - 1 - c) return false; for (let q = k - c; q <= k + c; q++) if (!free[i * B + q]) return false; return true; }, k0 = Math.round(w / .2 + mid);
        for (let d = 0; d < B && hit < 0; d++) { if (ok(k0 + d)) hit = k0 + d; else if (ok(k0 - d)) hit = k0 - d; } if (hit < 0) continue;
        let a = hit, b = hit; while (ok(a - 1)) a--; while (ok(b + 1)) b++; lo[i] = (a - mid) * .2; hi[i] = (b - mid) * .2; break;
      }
      if (hit < 0) { bad++; o[i] = lo[i] = hi[i] = last; } else o[i] = last = (hit - mid) * .2;
    }
    for (let k = 0; k < 40; k++) for (let i = 0; i <= m; i++) o[i] = clamp(.02 * want + .98 * (o[i] * .4 + .3 * (o[Math.max(0, i - 1)] + o[Math.min(m, i + 1)])), lo[i], hi[i]);
    return { o, bad: bad / (m + 1) };
  };
  const wish = (g, dir) => {                 // right-hand offsets of a direction's lanes, nearest the kerb first
    const n = g.one ? g.n : dir > 0 ? Math.floor(g.n / 2) : Math.ceil(g.n / 2), w = Math.min(LANE, (g.w - .3) / Math.max(g.n, g.one ? 1 : 2)), out = [];
    for (let j = 0; j < Math.min(3, Math.max(1, n)); j++) out.push(((Math.max(g.n, g.one ? 1 : 2) - 1) / 2 - j) * w); return out;
  };
  const make = (g, dir, want) => {                                          // in drawing direction coordinates; lanes squeezed onto each other count once
    const out = []; for (const w of want) { const p = profile(g, w * dir); if (p.bad < .2 && !out.some(q => p.o.some((v, i) => i && i < g.m && Math.abs(v - q.o[i]) < 2.3))) out.push(p); } return out;
  };
  const lay = g => {
    const k = g.pr >= 2 ? 3 : 1;
    g.fwd = make(g, 1, wish(g, 1)); if (g.one) { g.bwd = []; return !g.fwd.length; } g.bwd = make(g, -1, wish(g, -1));
    g.gap = 9; for (const f of g.fwd) for (const b of g.bwd) for (let i = k; i <= g.m - k; i++) g.gap = Math.min(g.gap, f.o[i] - b.o[i]); return !g.fwd.length || !g.bwd.length || g.n < 2 || g.gap < 2.1;
  };
  const narrow = [];
  for (const g of segs) {
    strips(g, 0); let tight = lay(g); if (tight && g.pr >= 2) { strips(g, g.n > 2 ? 3.6 : 2.3); tight = lay(g); }
    if (tight) { const c = make(g, 1, [0]); g.fwd = c; g.bwd = c.length && !g.one ? make(g, -1, [0]) : []; if (g.bwd.length) narrow.push(g); }
  }
  // two-way streets too tight to meet in are driven one way only, chosen so that everything stays reachable
  const seen = new Map(), reach = (from, to, skip, dir) => {
    seen.clear(); const q = [from]; seen.set(from, 1);
    for (let i = 0; i < q.length; i++) { if (q[i] === to) return true; for (const g of at.get(q[i]) || []) { if (g.fwd.length && g.a === q[i] && !(g === skip && dir > 0) && !seen.has(g.b)) { seen.set(g.b, 1); q.push(g.b); } if (g.bwd.length && g.b === q[i] && !(g === skip && dir < 0) && !seen.has(g.a)) { seen.set(g.a, 1); q.push(g.a); } } }
    return false;
  };
  for (const g of narrow) { const d = rand() < .5 ? 1 : -1; let done = false; for (const e of [d, -d]) if (!done && (e > 0 ? reach(g.a, g.b, g, 1) : reach(g.b, g.a, g, -1))) { if (e > 0) g.fwd = []; else g.bwd = []; done = true; } if (!done) g.fwd = g.bwd = []; }

  // ---- links: lanes between junctions, connectors across them
  const links = [], finish = (l, pts) => {
    const n = l.n = pts.length / 2, cum = l.cum = new Float32Array(n), vm = l.vm = new Float32Array(n); l.p = Float32Array.from(pts);
    for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]); l.len = cum[n - 1];
    const dir = i => Math.atan2(pts[i * 2 + 1] - pts[i * 2 - 1], pts[i * 2] - pts[i * 2 - 2]);
    for (let i = 0; i < n; i++) { let v = l.v; if (i > 0 && i < n - 1) { let a = Math.abs(dir(i + 1) - dir(i)); if (a > Math.PI) a = 2 * Math.PI - a; v = Math.min(v, Math.max(2.4, Math.sqrt(2.1 * (cum[i + 1] - cum[i - 1]) / 2 / Math.max(a, 1e-4)))); } vm[i] = v; }
    for (let i = n - 2; i >= 0; i--) vm[i] = Math.min(vm[i], Math.sqrt(vm[i + 1] ** 2 + 3.4 * (cum[i + 1] - cum[i])));
    l.a0 = dir(1); l.a1 = dir(n - 1); l.out = []; l.cars = []; l.id = links.length; links.push(l); return l;
  };
  const away = (g, n) => { const s = g.a === n, k = Math.min(g.m, Math.max(1, Math.round(6 / (g.len / g.m)))), i = s ? 0 : g.m, j = s ? k : g.m - k, x = g.c[j * 2] - g.c[i * 2], z = g.c[j * 2 + 1] - g.c[i * 2 + 1], l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
  const setback = (g, n) => {
    const all = at.get(n); if (all.length < 2) return .5; if (all.length === 2) return 5; const u = away(g, n); let s = 2;
    for (const h of all) if (h !== g) { const v = away(h, n), c = u[0] * v[0] + u[1] * v[1], k = Math.max(.42, Math.abs(u[0] * v[1] - u[1] * v[0])); if (c > -.93) s = Math.max(s, (h.w / 2 + g.w / 2 * c) / k + 1.6); } return Math.min(s, 15);
  };
  const ins = new Map(), outs = new Map(), add = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
  for (const g of segs) {
    let s0 = setback(g, g.a), s1 = setback(g, g.b); const room = Math.max(g.len * .35, g.len - 4); if (s0 + s1 > room) { const k = room / (s0 + s1); s0 *= k; s1 *= k; }
    for (const [dir, list] of [[1, g.fwd], [-1, g.bwd]]) list.forEach((pr, j) => {
      const m = g.m, q = []; for (let i = 0; i <= m; i++) { const o = pr.o[i]; q.push(g.c[i * 2] - g.t[i * 2 + 1] * o, g.c[i * 2 + 1] + g.t[i * 2] * o); }
      for (let k = 0; k < 4; k++) for (let i = 1, px = q[0], pz = q[1]; i < m; i++) { const x = q[i * 2], z = q[i * 2 + 1]; q[i * 2] = .5 * x + .25 * (px + q[i * 2 + 2]); q[i * 2 + 1] = .5 * z + .25 * (pz + q[i * 2 + 3]); px = x; pz = z; }
      const c = [0]; for (let i = 1; i <= m; i++) c.push(c[i - 1] + Math.hypot(q[i * 2] - q[i * 2 - 2], q[i * 2 + 1] - q[i * 2 - 1])); const a = s0, b = Math.max(s0 + 1, c[m] - s1), P = s => { let i = 0; while (i < m - 1 && c[i + 1] < s) i++; const t = clamp((s - c[i]) / (c[i + 1] - c[i] || 1)); return [q[i * 2] + (q[i * 2 + 2] - q[i * 2]) * t, q[i * 2 + 1] + (q[i * 2 + 3] - q[i * 2 + 1]) * t]; };
      let pts = [...P(a)]; for (let i = 1; i < m; i++) if (c[i] > a + .5 && c[i] < b - .5) pts.push(q[i * 2], q[i * 2 + 1]); pts.push(...P(b)); if (dir < 0) { const r = []; for (let i = pts.length - 2; i >= 0; i -= 2) r.push(pts[i], pts[i + 1]); pts = r; }
      const from = dir > 0 ? g.a : g.b, to = dir > 0 ? g.b : g.a, l = finish({ lane: true, v: g.v, pr: g.pr, seg: g, dir, j, of: list.length, from, to, exit: exit.has(to) && at.get(to).length < 2, stops: [], claim: 0, sweep: [], bus: (g.pr >= 2 || g.pr && g.w > 8.3) && (g.one ? g.w >= 5 : g.gap > 2.4), back: dir > 0 ? s0 : s1 }, pts); add(ins, to, l); add(outs, from, l);
    });
  }
  const turnOf = (a, b) => { let t = a - b; while (t > Math.PI) t -= 2 * Math.PI; while (t < -Math.PI) t += 2 * Math.PI; return t; };            // > 0 left, as z points south
  for (const [n, list] of ins) for (const a of list) {
    const to = (outs.get(n) || []).filter(b => b.seg !== a.seg && Math.abs(turnOf(a.a1, b.a0)) < 2.65), join = at.get(n).length === 2; let pick = to.filter(b => { const t = turnOf(a.a1, b.a0); if (join || Math.abs(t) < .6) return b.j === Math.min(a.j, b.of - 1); return t < 0 ? a.j === 0 && b.j === 0 : a.j === a.of - 1 && b.j === b.of - 1; });
    if (!pick.length) pick = to.filter(b => b.j === Math.min(a.j, b.of - 1));
    for (const b of pick) {
      const x0 = a.p.at(-2), z0 = a.p.at(-1), x3 = b.p[0], z3 = b.p[1], d = Math.hypot(x3 - x0, z3 - z0), h = d * .39, x1 = x0 + Math.cos(a.a1) * h, z1 = z0 + Math.sin(a.a1) * h, x2 = x3 - Math.cos(b.a0) * h, z2 = z3 - Math.sin(b.a0) * h, m = Math.max(2, Math.ceil(d / 1.4)), pts = [];
      for (let i = 0; i <= m; i++) { const t = i / m, u = 1 - t, k0 = u * u * u, k1 = 3 * u * u * t, k2 = 3 * u * t * t, k3 = t * t * t; pts.push(k0 * x0 + k1 * x1 + k2 * x2 + k3 * x3, k0 * z0 + k1 * z1 + k2 * z2 + k3 * z3); }
      const c = finish({ lane: false, v: Math.min(a.v, b.v), pr: a.pr, from: a, to: b, turn: turnOf(a.a1, b.a0), hold: 0, ticket: null, conf: [], join }, pts); c.out.push(b); a.out.push(c); c.bus = a.bus && b.bus && Math.min(...c.vm) > 2.9;
    }
  }
  for (let go = true; go;) { go = false; for (const l of links) if (l.lane && !l.dead) { l.out = l.out.filter(c => !c.to.dead); if (!l.out.length && !l.exit) l.dead = go = true; if (l.bus && !l.exit && !l.out.some(c => c.bus && c.to.bus)) { l.bus = false; go = true; } } }
  // which connectors cross or merge
  const hash = new Map(), key = (x, z) => (x / 3 | 0) * 4096 + (z / 3 | 0), conn = links.filter(l => !l.lane && !l.to.dead && !l.from.dead);
  for (const c of conn) for (let i = 0; i < c.n; i++) add(hash, key(c.p[i * 2] + 3000, c.p[i * 2 + 1] + 3000), [c, i]);
  for (const c of conn) { const s = new Set(); for (let i = 0; i < c.n; i++) { const x = c.p[i * 2], z = c.p[i * 2 + 1]; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [d, k] of hash.get(key(x + 3000 + a * 3, z + 3000 + b * 3)) || []) if (d.from !== c.from && !s.has(d) && (d.p[k * 2] - x) ** 2 + (d.p[k * 2 + 1] - z) ** 2 < (Math.cos(c.a0 - d.a0) < -.9 && Math.cos(c.a1 - d.a1) < -.9 ? c.bus || d.bus ? 6.2 : 3.8 : c.bus || d.bus ? 7 : 4.8)) s.add(d); } c.conf = [...s]; }
  for (const c of conn) if (c.bus) { c.sweep = []; for (const e of ins.get(c.to.from)) if (e !== c.from && !e.dead) for (const i of [e.n * 2 - 2, Math.max(0, e.n * 2 - 6)]) if (!c.sweep.includes(e)) for (let k = 0; k < c.n; k++) if ((c.p[k * 2] - e.p[i]) ** 2 + (c.p[k * 2 + 1] - e.p[i + 1]) ** 2 < 8) { c.sweep.push(e); e.sweep.push(c); break; } }   // a turning bus cuts across the end of these lanes

  // ---- stop lines: wherever a signal head faces the lane
  const lanes = links.filter(l => l.lane && !l.dead), lh = new Map(); for (const l of lanes) for (let i = 0; i < l.n - 1; i++) add(lh, key(l.p[i * 2] + 3000, l.p[i * 2 + 1] + 3000), [l, i]);
  const stop = (l, s, id) => { const back = l.from !== undefined && at.get(l.from).length > 2 ? s + l.back : 99, ahead = l.len - s; if (back < 16 && (back < ahead || l.len < 9)) return; if (!l.stops.some(q => Math.abs(q.s - s) < 12)) l.stops.push({ s: Math.min(s, l.len), id }); };
  for (const [x, z, h, id] of world.props.signal || []) {
    const dx = -Math.cos(h), dz = Math.sin(h), best = new Map(); let bs = null, bd = 99;
    for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) for (const [l, i] of lh.get(key(x + 3000 + a * 3, z + 3000 + b * 3)) || []) {
      const px = l.p[i * 2], pz = l.p[i * 2 + 1], ex = l.p[i * 2 + 2] - px, ez = l.p[i * 2 + 3] - pz, L = Math.hypot(ex, ez) || 1; if ((ex * dx + ez * dz) / L < .8) continue;
      const t = ((x - px) * dx + (z - pz) * dz) / ((ex * dx + ez * dz) || 1), last = i === l.n - 2; if (t < (i ? 0 : -.3) || t > (last ? 1 + 9 / L : 1)) continue; const side = (px + ex * t - x) * dz - (pz + ez * t - z) * dx; if (side < .2 || side > 15) continue;
      const q = best.get(l); if (!q || side < q[1]) best.set(l, [l.cum[i] + clamp(t) * L, side]); if (side < bd) { bd = side; bs = l; }
    }
    for (const [l, [s]] of best) if (l.seg === bs.seg && l.dir === bs.dir) stop(l, s, id);
  }
  for (const l of lanes) l.seg.ids.forEach(n => {                         // signal nodes without a head of their own
    const c = N[n][2]; if (c < 0) return; let bi = 0, bd = 1e9; for (let i = 0; i < l.n; i++) { const d = (l.p[i * 2] - N[n][0]) ** 2 + (l.p[i * 2 + 1] - N[n][1]) ** 2; if (d < bd) { bd = d; bi = i; } }
    const s = Math.max(0, l.cum[bi] - 4), a = Math.atan2(-(l.p[Math.min(l.n - 1, bi + 1) * 2 + 1] - l.p[Math.max(0, bi - 1) * 2 + 1]), l.p[Math.min(l.n - 1, bi + 1) * 2] - l.p[Math.max(0, bi - 1) * 2]);
    if (s > 3 && !l.stops.some(q => Math.abs(q.s - s) < 28)) stop(l, s, c * 2 + (Math.abs(Math.cos(a - axis[c])) < .707 ? 1 : 0));
  });
  const spots = []; for (const l of lanes) { l.stops.sort((a, b) => a.s - b.s); const q = l.stops.at(-1); l.sig = q && l.len - q.s < 26 ? q.id : -1; for (let s = 4; s < l.len - 6; s += 12) spots.push([l, s]); }
  for (const g of segs) g.free = g.t = null;
  return { links, lanes, conn, spots };
}

// ================================================================ drivers
const DRIVE = 0, HIT = 1, WAIT = 2, HELD = 3, LEVEL = 3;      // metres: more than this apart in height means one is on a bridge, the other below
export function buildTraffic(scene, world) {
  const parked = buildParked(world), net = buildNet(world, parked), cars = [], ob = { x: 0, z: 0, c: 1, s: 0, hl: 0, hw: 0, vx: 0, vz: 0 };
  for (let i = 0; i < MAX; i++) cars.push({ x: 1e5, y: 0, z: 1e5, heading: 0, halfL: 2.2, halfW: .9, vx: 0, vz: 0, mass: 1400, speed: 0, on: false, id: i, type: 0, col: [0, 0, 0, 0], state: DRIVE, link: null, s: 0, v: 0, acc: 0, route: [], prev1: null, prev2: null, res: [], resOdo: [], ticks: [], odo: 0, wait: 0, still: 0, timer: 0, ex: 0, ez: 0, eh: 0, w: 0, temper: 1, steer: 0, spin: 0, pitch: 0, roll: 0, dip: 0, sign: 0, block: -1, gone: 0 });
  let density = 1, reach = REACH, fresh = true, T = 0, camX = 1e9, camZ = 1e9; const tmp = [], view = { x: 0, y: 0, z: 0, fx: 1, fz: 0, cos: .5, flat: 1 };
  let wx = 0, wz = 0, wl = null, wi = 0;                            // result of walk()

  const point = (l, s) => { const c = l.cum, n = l.n; let i = clamp(s / l.len * (n - 1) | 0, 0, n - 2); while (i > 0 && c[i] > s) i--; while (i < n - 2 && c[i + 1] < s) i++; const t = (s - c[i]) / (c[i + 1] - c[i] || 1), p = l.p; wx = p[i * 2] + (p[i * 2 + 2] - p[i * 2]) * t; wz = p[i * 2 + 1] + (p[i * 2 + 3] - p[i * 2 + 1]) * t; wl = l; wi = i; };
  /** Point d metres ahead of (or behind) the middle of the car along its way. */
  const walk = (c, d) => {
    let s = c.s + d, l = c.link; if (s < 0) { if (c.prev1) { s += c.prev1.len; l = c.prev1; if (s < 0 && c.prev2) { s += c.prev2.len; l = c.prev2; } } } else for (let k = 0; s > l.len && k < c.route.length; k++) { s -= l.len; l = c.route[k]; }
    point(l, s);
  };
  const plan = c => {
    while (c.route.length < 11) {
      const l = c.route.length ? c.route.at(-1) : c.link; if (!l.out.length) return; if (!l.lane) { c.route.push(l.out[0]); continue; }
      let sum = 0; const w = q => (c.type === BUS ? q.bus && q.to.bus ? 1 : .001 : [.12, .7, 1.4, 1.7][q.to.pr] * (Math.abs(q.turn) < .6 ? 3 : 1) * (q.to.exit ? .3 : 1)); for (const q of l.out) sum += w(q); let r = rand() * sum, i = 0; while (i < l.out.length - 1 && (r -= w(l.out[i])) > 0) i++; c.route.push(l.out[i]);
    }
  };
  const free = c => { for (const r of c.res) { r.hold--; r.to.claim -= 2 * c.halfL + 2; } c.res.length = c.resOdo.length = 0; untick(c); };
  const gone = c => { free(c); const q = c.link ? c.link.cars.indexOf(c) : -1; if (q >= 0) c.link.cars.splice(q, 1); c.on = false; c.x = c.z = 1e5; c.vx = c.vz = c.v = c.speed = 0; c.link = null; c.route.length = 0; };

  // ---- can the camera see a spot on the street?
  const seen = (x, z) => {
    const dx = x - view.x, dz = z - view.z, d = Math.hypot(dx, dz); if (d < 28) return true; if (d > 420) return false; if (view.flat > .3 && (dx * view.fx + dz * view.fz) / d < view.cos) return d < 45; if (view.y > 14) return true;
    if (world.ray) return world.ray(view.x, view.z, dx / d, dz / d, d) >= d - 4; for (let s = 6; s < d - 3; s += 6) if (world.blocked(view.x + dx * s / d, view.z + dz * s / d, .5)) return false; return true;
  };
  const spawn = (c, l, s) => {
    const r = rand(); c.type = l.bus && r < .16 ? BUS : pickType(rand()); const d = DIMS[c.type]; c.halfL = d.halfL; c.halfW = d.halfW; c.mass = d.mass; c.col = carColor(rand(), rand(), c.type, c.col);
    c.on = true; c.link = l; c.s = s; c.route.length = 0; c.prev1 = c.prev2 = null; c.state = DRIVE; c.temper = .88 + rand() * .2; c.v = Math.min(l.vm[Math.min(l.n - 1, s / l.len * (l.n - 1) | 0)], l.v) * .7; c.acc = c.wait = c.still = c.timer = c.ex = c.ez = c.eh = c.w = c.steer = c.dip = c.sign = 0; c.block = -1; c.pitch = 9; plan(c); pose(c, 0);
  };
  const trySpawn = (c, first) => {
    for (let k = 0, rays = 0; k < 60 && rays < 3; k++) {
      const [l, s] = net.spots[rand() * net.spots.length | 0]; point(l, s); const d = Math.hypot(wx - view.x, wz - view.z); if (d > reach || d < (first ? 22 : 45) || rand() > [.15, .5, 1, 1][l.pr]) continue;
      let clear = true; for (const q of cars) if (q.on && (q.x - wx) ** 2 + (q.z - wz) ** 2 < (first ? 260 : 900)) { clear = false; break; } if (!clear) continue;
      if (first) { const p = hero; if ((p.x - wx) ** 2 + (p.z - wz) ** 2 < 500) continue; } else { rays++; if (seen(wx, wz)) continue; } spawn(c, l, s); return true;
    }
    return false;
  };
  let hero = { x: 1e9, y: 0, z: 1e9, vx: 0, vz: 0, heading: 0, halfL: 2.2, halfW: .95 };

  /** Position, heading and lean from the two axles standing on the path. */
  const pose = (c, dt) => {
    const D = DIMS[c.type]; walk(c, D.axleF); const fx = wx, fz = wz, p = wl.p, ti = Math.atan2(-(p[wi * 2 + 3] - p[wi * 2 + 1]), p[wi * 2 + 2] - p[wi * 2]); walk(c, D.axleR); const dx = fx - wx, dz = fz - wz, l = Math.hypot(dx, dz) || 1, k = -D.axleR / l, h = Math.atan2(-dz, dx);
    if (c.ex || c.ez || c.eh) { const q = Math.exp(-c.v * dt / 7); c.ex *= q; c.ez *= q; c.eh *= q; if (Math.abs(c.ex) + Math.abs(c.ez) < .02) c.ex = c.ez = c.eh = 0; }
    c.x = wx + dx * k + c.ex; c.z = wz + dz * k + c.ez; c.heading = h + c.eh; c.vx = Math.cos(c.heading) * c.v; c.vz = -Math.sin(c.heading) * c.v; let st = ti - h; if (st > Math.PI) st -= 2 * Math.PI; if (st < -Math.PI) st += 2 * Math.PI; c.steer += (clamp(st * 1.25, -.6, .6) - c.steer) * Math.min(1, dt * 9); stand(c, dt);
  };
  const stand = (c, dt) => {
    const D = DIMS[c.type], ch = Math.cos(c.heading), sh = Math.sin(c.heading), at = c.pitch > 8 ? world.levelOf(c.x, c.z, ch, -sh) : c.y + .5, g = (x, z) => world.baseY(x, z, at), f = g(c.x + ch * D.axleF, c.z - sh * D.axleF), b = g(c.x + ch * D.axleR, c.z - sh * D.axleR), w = c.halfW * .8, l = g(c.x - sh * w, c.z - ch * w), r = g(c.x + sh * w, c.z + ch * w);
    const k = c.pitch > 8 ? 1 : 1 - Math.exp(-14 * dt), y = b + (f - b) * -D.axleR / (D.axleF - D.axleR); if (k === 1) c.pitch = c.roll = 0; c.y += (y - c.y) * (k === 1 ? 1 : 1 - Math.exp(-22 * dt)); c.pitch += (Math.atan2(f - b, D.axleF - D.axleR) - c.pitch) * k; c.roll += (Math.atan2(l - r, 2 * w) - c.roll) * k;
    c.dip += (clamp(c.acc * .0045, -.03, .012) - c.dip) * (1 - Math.exp(-6 * dt)); c.spin = (c.spin + c.v * dt / D.wheelR) % 6.2832; c.speed = c.v;
  };

  // ---- junctions
  /** Must a wait for q coming out of lane x towards connector d? */
  const yields = (a, my, q, d) => {
    if (my.from.sig < 0 || d.from.sig < 0) { if (d.pr !== my.pr) return d.pr > my.pr; }
    const cross = Math.cos(my.from.a1) * Math.sin(d.from.a1) - Math.sin(my.from.a1) * Math.cos(d.from.a1), dot = Math.cos(my.from.a1 - d.from.a1);
    if (dot < -.75) return my.turn > .5 && d.turn < .5;                      // turning left across oncoming traffic
    return a.wait < 6 && cross < -.25;                                      // the one from the right goes first
  };
  const heroNear = c => {                                                   // the player is about to drive through this connector
    const p = hero, v = Math.hypot(p.vx, p.vz); if (v < 1.2) return false; for (let k = 0; k <= 5; k++) { const x = p.x + p.vx * k * .5, z = p.z + p.vz * k * .5; for (let i = 0; i < c.n; i += 2) if ((c.p[i * 2] - x) ** 2 + (c.p[i * 2 + 1] - z) ** 2 < 6.5) return true; } return false;
  };
  const book = (a, k) => {
    const need = 2 * a.halfL + 1.5; let end = k;
    for (;; end += 2) {
      const c = a.route[end], o = a.route[end + 1]; if (!c || !o) { break; } if (a.res.includes(c)) { if (o.len > need) break; continue; }
      for (const d of c.conf) {
        if (d.hold > 0 || d.ticket && d.ticket !== a) return false; const x = d.from; if (x.sig >= 0) { const g = signal(x.sig, T); if (g === 'red' || g === 'redyellow') continue; }
        for (const q of x.cars) if (q.state === DRIVE && q.route[0] === d) { const t = (x.len - q.s - q.halfL) / Math.max(q.v, 2.2); if (t < 3.4 && yields(a, c, q, d) && !(a.wait > 11 && (t > 1.6 || q.v < .6))) return false; }
      }
      if (a.type === BUS && c.sweep) for (const e of c.sweep) for (const q of e.cars) if (a.wait < 16 && q.s + q.halfL > e.len - 5.5) return false;
      if (c.conf.length && a.wait < 8 && !c.join && heroNear(c)) return false;
      let room = o.len - o.claim; for (const q of o.cars) room = Math.min(room, q.s - q.halfL - o.claim + q.v * q.v / 7); if (room >= need) break; if (o.len > need) return false;
    }
    for (let i = k; i <= end; i += 2) { const c = a.route[i]; if (c && !a.res.includes(c)) { c.hold++; c.to.claim += 2 * a.halfL + 2; a.res.push(c); a.resOdo.push(-1); } }
    a.wait = 0; untick(a); return true;
  };
  /** Whoever has waited long gets a ticket for his whole way through; nobody else may start to cross it. */
  const tick = (a, k) => {
    for (let i = k; i < a.route.length - 1; i += 2) { const c = a.route[i]; if (c.ticket || c.conf.some(d => d.ticket)) { untick(a); return; } c.ticket = a; a.ticks.push(c); if (a.route[i + 1].len > 2 * a.halfL + 1.5) return; }
  };
  const untick = a => { for (const c of a.ticks) c.ticket = null; a.ticks.length = 0; };

  /** Is anything in the lane ahead? Returns the gap to the front bumper; sets ahead.v to its speed along the path. */
  const ahead = { v: 0, car: -1 };
  const scan = (c, reach, list, n) => {
    ahead.car = -1; ahead.v = 0; const w0 = c.halfW + (c.type === BUS ? .5 : .22) - clamp(c.still * .05 - .1, 0, .3);
    for (let d = c.halfL + .2; d < c.halfL + reach; d += 1.2) {
      walk(c, d); const x = wx + c.ex, z = wz + c.ez, p = wl.p, tx = p[wi * 2 + 2] - p[wi * 2], tz = p[wi * 2 + 3] - p[wi * 2 + 1], tl = Math.hypot(tx, tz) || 1;
      for (let i = 0; i < n; i++) {
        const o = list[i], dx = x - o.x, dz = z - o.z, a = Math.abs(dx * o.c + dz * o.s), b = Math.abs(-dx * o.s + dz * o.c), w = o.id >= 0 ? w0 - .1 : w0; if (a > o.hl + w || b > o.hw + w || (a - o.hl) ** 2 + (b - o.hw) ** 2 > w * w && a > o.hl && b > o.hw) continue;
        ahead.v = Math.max(0, (o.vx * tx + o.vz * tz) / tl); ahead.car = o.id; return Math.max(0, d - c.halfL - .7);
      }
    }
    return 1e3;
  };
  const obs = Array.from({ length: 40 }, () => ({ x: 0, z: 0, c: 1, s: 0, hl: 0, hw: 0, vx: 0, vz: 0, id: -1 })), folk = [], shoved = {};
  const put = (n, x, z, h, hl, hw, vx, vz, id) => { if (n >= obs.length) return n; const o = obs[n]; o.x = x; o.z = z; o.c = Math.cos(h); o.s = -Math.sin(h); o.hl = hl; o.hw = hw; o.vx = vx; o.vz = vz; o.id = id; return n + 1; };

  const undecided = q => q.link.lane && q.route[0]?.conf.length > 0 && !q.res.includes(q.route[0]);
  const drive = (c, dt) => {
    plan(c); const v = c.v, look = Math.max(12, v * v / 3.4 + v * 1.4 + 9), red = s => s === 'red' || s === 'redyellow'; let acc = 9, wish = c.link.v * c.temper; c.sign = 0;
    const brakeFor = (gap, vl, s0) => { const q = s0 + Math.max(0, v * 1.15 + v * (v - vl) / 3.6), need = 1.15 * Math.max(0, v * v - vl * vl) / Math.max(gap - .3, .1) / 2; acc = Math.min(acc, Math.max(-1.2 - need, 1.7 * (1 - (v / Math.max(wish, .5)) ** 4 - (q / Math.max(gap, .15)) ** 2))); };
    // bends: the profile already contains the braking distance inside each link
    { point(c.link, Math.min(c.link.len, c.s + v * .25)); wish = Math.min(wish, c.link.vm[wi] * c.temper); }
    let l = c.link, off = -c.s, held = false, lead = -1;
    for (let k = -1; k < c.route.length && !held; k++) {
      if (k >= 0) {
        off += l.len; l = c.route[k]; if (off > look) break; const vn = l.vm[0] * c.temper; if (vn < v) brakeV(vn, off);
        if (!l.lane) {
          if (off < 34 && !c.sign && Math.abs(l.turn) > .5 && !l.join) c.sign = l.turn > 0 ? BITS.LEFT : BITS.RIGHT;
          if (l.conf.length && !c.res.includes(l) && off - c.halfL < v * v / 3.6 + 7) { if (lead >= 0 && undecided(cars[lead])) held = true; else if (!book(c, k)) { const gap = off - c.halfL - (l.join || l.from.sweep.some(q => q.hold > 0) ? 5 : .2); brakeFor(Math.max(gap, .1), 0, .5); held = true; if (v < 1 && gap < 4) { c.wait += dt; if (c.wait > 24) { c.wait = 0; untick(c); } else if (c.wait > 6 && !c.ticks.length) tick(c, k); } } }
        }
      } else if (!l.lane && Math.abs(l.turn) > .5 && !l.join) c.sign = l.turn > 0 ? BITS.LEFT : BITS.RIGHT;
      if (lead < 0) { let best = 1e9; for (const q of l.cars) if (q !== c && (k >= 0 || q.s > c.s || q.s === c.s && q.id > c.id) && q.s < best) { best = q.s; lead = q.id; } if (lead >= 0) { const q = cars[lead]; brakeFor(off + q.s - c.halfL - q.halfL, q.v, 2); } }
      if (l.lane) for (const q of l.stops) { const gap = off + q.s - c.halfL - .3; if (gap < -1.2 || gap > look) continue; const g = signal(q.id, T); if (red(g) || g === 'yellow' && gap > v * v / 6) { brakeFor(Math.max(gap, .15), 0, .4); held = true; } }
    }
    function brakeV(vn, d) { const m = Math.sqrt(vn * vn + 3.4 * Math.max(0, d - .5)); if (m < wish) wish = m; }
    // whatever really stands in the way: the player, people, cars that were hit, crossing cars
    let n = 0; const far = look + 6, r2 = far * far, h = hero;
    if ((h.x - c.x) ** 2 + (h.z - c.z) ** 2 < r2 && Math.abs(h.y - c.y) < LEVEL) { n = put(n, h.x, h.z, h.heading, h.halfL, h.halfW, h.vx, h.vz, -1); if (Math.hypot(h.vx, h.vz) > 1) n = put(n, h.x + h.vx * .6, h.z + h.vz * .6, h.heading, h.halfL, h.halfW, h.vx, h.vz, -1); }
    const own = h.car; if (own && (own.x - c.x) ** 2 + (own.z - c.z) ** 2 < r2 && Math.abs(own.y - c.y) < LEVEL) n = put(n, own.x, own.z, own.a, own.hl, own.hw, 0, 0, -1);
    for (const q of cars) if (q !== c && q.on && q.id !== lead && (q.x - c.x) ** 2 + (q.z - c.z) ** 2 < 20 * 20 && Math.abs(q.y - c.y) < LEVEL && !(q.state === DRIVE && (q.link === c.link || c.still > 8 && q.v < .3 && (c.res.length && !q.res.length || q.still > 8 && q.id > c.id)))) n = put(n, q.x, q.z, q.heading, q.halfL - .1, q.halfW - .05, q.vx, q.vz, q.id);
    for (const i of parked.moved) if ((parked.X[i] - c.x) ** 2 + (parked.Z[i] - c.z) ** 2 < 24 * 24) { parked.get(i, shoved); n = put(n, shoved.x, shoved.z, shoved.heading, shoved.halfL - .1, shoved.halfW - .12, 0, 0, -1); }
    if (world.people) { world.people.near(c.x, c.z, Math.min(far, 26), folk); for (const p of folk) if (Math.abs(p.y - c.y) < LEVEL) n = put(n, p.x + p.vx * .5, p.z + p.vz * .5, 0, .3, .3, p.vx, p.vz, -1); }
    c.block = -1; if (n) { const gap = scan(c, Math.min(look, 30), obs, n); if (gap < 1e3) { const j = ahead.car; c.block = j; if (!(j >= 0 && cars[j].state === DRIVE && cars[j].block === c.id && c.id < j)) brakeFor(Math.max(.1, gap), ahead.v, j >= 0 ? 1.4 : 1.1); } }
    brakeFor(1e6, wish, 1); if (v > wish) acc = Math.min(acc, (wish - v) * 1.6);
    acc = clamp(acc, -8, 1.8); if (v < .05 && acc < 0) acc = 0; c.acc += (acc - c.acc) * Math.min(1, dt * 8); if (c.acc > acc) c.acc = acc; c.v = Math.max(0, v + c.acc * dt); if (c.v < .08 && acc <= .02) c.v = 0;
    c.still = c.v < .2 ? c.still + dt : 0; c.s += c.v * dt; c.odo += c.v * dt;
    while (c.s > c.link.len) { if (!c.route.length) { gone(c); return; } if (!c.link.lane) { const i = c.res.indexOf(c.link); if (i >= 0) c.resOdo[i] = c.odo; } c.s -= c.link.len; c.prev2 = c.prev1; c.prev1 = c.link; c.link = c.route.shift(); }
    for (let i = c.res.length - 1; i >= 0; i--) if (c.resOdo[i] >= 0 && c.odo - c.resOdo[i] > c.halfL + .4) { const r = c.res[i]; r.hold--; r.to.claim -= 2 * c.halfL + 2; c.res.splice(i, 1); c.resOdo.splice(i, 1); }
    pose(c, dt);
  };

  /** Sliding after a knock, then hazard lamps, then back into the lane. */
  const knocked = (c, dt) => { if (c.state === HELD) return;
    if (c.state === HIT) {
      const air = lift(c, dt), v = Math.hypot(c.vx, c.vz), k = air ? 1 : Math.max(0, 1 - 6.8 * dt / Math.max(v, .01)); c.vx *= k; c.vz *= k; if (!air) c.w *= Math.exp(-3 * dt); const x = c.x + c.vx * dt, z = c.z + c.vz * dt;
      if (world.blocked(x, z, c.halfW)) { c.vx *= -.2; c.vz *= -.2; } else { c.x = x; c.z = z; } c.heading += c.w * dt;
      for (const i of parked.near(c.x, c.z, c.halfL + 3, tmp)) { parked.get(i, ob); const q = touch(c.x, c.z, c.heading, c.halfL, c.halfW, ob.x, ob.z, ob.heading, ob.halfL, ob.halfW), u = c.vx * hitX + c.vz * hitZ; if (q > .02 && u > .1) { parked.push(i, hitX * u * .6, hitZ * u * .6, 0); c.vx -= hitX * u * .8; c.vz -= hitZ * u * .8; } }
      for (const q of cars) if (q !== c && q.on && Math.abs(q.y - c.y) < LEVEL) { const d = touch(c.x, c.z, c.heading, c.halfL, c.halfW, q.x, q.z, q.heading, q.halfL, q.halfW), u = (c.vx - q.vx) * hitX + (c.vz - q.vz) * hitZ; if (d > .02 && u > .3) { push(q.id, hitX * u * .5, hitZ * u * .5, 0); c.vx -= hitX * u * .5; c.vz -= hitZ * u * .5; } }
      if (v < .15 && !air) { c.state = WAIT; c.timer = 6 + rand() * 4; c.vx = c.vz = c.w = 0; } c.v = 0; c.acc = 0; c.y -= c.ly || 0; c.roll -= c.lr || 0; stand(c, dt); c.y += c.ly = c.h + rise(c.r); c.roll += c.lr = c.r; c.speed = v; return;
    }
    c.timer -= dt; stand(c, dt); if (c.timer > 0) return;
    if ((hero.x - c.x) ** 2 + (hero.z - c.z) ** 2 < 36 || Math.abs(c.roll) > .5) { c.timer = 1.5; return; }
    let bl = null, bs = 0, bd = 12 * 12; for (const l of net.lanes) if (Math.abs(l.p[0] - c.x) < l.len + 12 && Math.abs(l.p[1] - c.z) < l.len + 12) for (let i = 0; i < l.n - 1; i++) { const dx = l.p[i * 2] - c.x, dz = l.p[i * 2 + 1] - c.z, d = dx * dx + dz * dz, h = Math.cos(Math.atan2(-(l.p[i * 2 + 3] - l.p[i * 2 + 1]), l.p[i * 2 + 2] - l.p[i * 2]) - c.heading); if (h > .55 && d + (1 - h) * 30 < bd) { bd = d + (1 - h) * 30; bl = l; bs = l.cum[i]; } }
    if (!seen(c.x, c.z) && Math.hypot(c.x - view.x, c.z - view.z) > 45) { gone(c); return; } if (!bl || bl.len - bs < 3) { c.timer = 3; return; }
    const x = c.x, z = c.z, h = c.heading; c.link = bl; c.s = bs; c.prev1 = c.prev2 = null; c.route.length = 0; c.v = 0; c.state = DRIVE; c.still = c.wait = c.ex = c.ez = c.eh = 0; plan(c); pose(c, 0); c.ex = x - c.x; c.ez = z - c.z; c.eh = Math.atan2(Math.sin(h - c.heading), Math.cos(h - c.heading)); pose(c, 0);
  };
  const push = (i, ix, iz, spin, up = 0) => { const c = cars[i]; if (!c?.on || c.state === HELD) return; if (c.state === DRIVE) free(c); if (c.state !== HIT) { c.state = HIT; c.w = c.h = c.up = c.r = c.vr = c.ly = c.lr = 0; } c.vx = clamp(c.vx + ix, -20, 20); c.vz = clamp(c.vz + iz, -20, 20); c.w = clamp(c.w + spin, -4, 4); if (up) toss(c, up); };

  // ================================================================ drawing
  const NEAR = 36, MID = 112, FAR = 430, types = [HATCH, SALOON, ESTATE, SUV, VAN, BUS], meshes = types.map(t => [carMesh(t, 0, 40), carMesh(t, 1, 110), carMesh(t, 2, t === BUS ? 20 : 260)]), base = types.map(() => [0, 0, 0]), count = types.map(() => [0, 0, 0]); for (const m of meshes.flat()) scene.add(m);
  const lights = buildLights(scene, MAX), blobs = buildBlobs(scene, 420); let blobBase = 0, yaw = 9;
  const pc = [0, 0, 0, 0], inView = (x, z) => { const dx = x - view.x, dz = z - view.z, d = dx * dx + dz * dz; if (d < 900) return d; return d < FAR * FAR && (view.flat < .3 || dx * view.fx + dz * view.fz > Math.sqrt(d) * view.cos - 8) ? d : -1; };
  const slot = (t, d) => { const c = count[t]; let l = d < NEAR * NEAR ? 0 : d < MID * MID ? 1 : 2; while (l < 3 && c[l] >= meshes[t][l].userData.cap) l++; return l; };
  const fill = () => {
    for (const c of count) c[0] = c[1] = c[2] = 0; blobBase = 0; const { NC, NX, CS, head, next, X, Z, Y, H, P, R, C, S, T: K } = parked, i0 = clamp((view.x - FAR - X0) / CS | 0, 0, NX - 1), i1 = clamp((view.x + FAR - X0) / CS | 0, 0, NX - 1), j0 = clamp((view.z - FAR + HALF) / CS | 0, 0, NC - 1), j1 = clamp((view.z + FAR + HALF) / CS | 0, 0, NC - 1);
    for (let a = i0; a <= i1; a++) for (let b = j0; b <= j1; b++) {
      let i = head[a * NC + b]; if (i < 0) continue; const mx = (a + .5) * CS + X0 - view.x, mz = (b + .5) * CS - HALF - view.z, md = mx * mx + mz * mz; if (md > (FAR + 18) ** 2 || md > 2500 && view.flat > .3 && mx * view.fx + mz * view.fz < Math.sqrt(md) * view.cos - 28) continue;
      for (; i >= 0; i = next[i]) { const d = inView(X[i], Z[i]); if (d < 0) continue; const t = K[i], l = slot(t, d); if (l > 2) continue; carColor(C[i], S[i], t, pc); setCar(meshes[t][l], count[t][l]++, X[i], Y[i], Z[i], H[i], P[i], R[i], pc); if (d < 130 * 130 && blobBase < blobs.cap - MAX && !parked.held.has(i) && level(P[i], R[i])) blobs.set(blobBase++, X[i], Y[i], Z[i], H[i], P[i], R[i], DIMS[t]); }
    }
    for (const t of types) for (let l = 0; l < 3; l++) base[t][l] = count[t][l];
  };
  const draw = () => {
    const turn = Math.atan2(view.fz, view.fx), dy = Math.abs(Math.atan2(Math.sin(turn - yaw), Math.cos(turn - yaw))), dirty = parked.dirty || dy > .12 || (view.x - camX) ** 2 + (view.z - camZ) ** 2 > 81;
    if (dirty) { fill(); parked.dirty = false; yaw = turn; camX = view.x; camZ = view.z; } else for (const t of types) for (let l = 0; l < 3; l++) count[t][l] = base[t][l];
    let nb = blobBase; const night = U.uNight.value, lit = night > .1 || U.uRain.value > .1 || U.uFog.value > .003; lights.begin(night);
    for (const c of cars) {
      if (!c.on) continue; const code = BITS.DRIVER + BITS.CLEAN + BITS.LIGHTS + (c.state !== DRIVE || c.acc < -.7 || c.v < .25 ? BITS.BRAKE : 0) + (c.state !== DRIVE ? BITS.LEFT + BITS.RIGHT : c.sign), d = inView(c.x, c.z); if (lit) lights.add(c, code, DIMS[c.type]); if (d < 0) continue;
      const l = slot(c.type, d); if (l < 3) setCar(meshes[c.type][l], count[c.type][l]++, c.x, c.y, c.z, c.heading, c.pitch, c.roll, c.col, c.steer, c.spin, code, c.dip); if (d < 130 * 130 && c.state !== HELD && level(c.pitch, c.roll)) blobs.set(nb++, c.x, c.y, c.z, c.heading, c.pitch, c.roll, DIMS[c.type]);
    }
    for (const t of types) for (let l = 0; l < 3; l++) flushCars(meshes[t][l], dirty ? 0 : base[t][l], count[t][l]); blobs.flush(dirty ? 0 : blobBase, nb); lights.end(lit);
  };

  const api = {
    cars, parked, net,
    update(dt, player, camera, t) {
      dt = Math.min(dt, .06); T = t; hero = player; const e = camera.matrixWorld.elements, f = Math.hypot(e[8], e[10]) || 1e-6, jump = Math.hypot(e[12] - view.x, e[14] - view.z) > 160; view.x = e[12]; view.z = e[14]; view.y = e[13] - world.heightAt(e[12], e[14]); view.flat = f; view.fx = -e[8] / f; view.fz = -e[10] / f;
      view.cos = Math.cos(Math.min(1.5, Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect) + .26));
      const goal = Math.round(MAX * .94 * density); let have = 0; for (const c of cars) { if (!c.on) continue; if (Math.hypot(c.x - view.x, c.z - view.z) > reach + 40 || c.still > 40 && !seen(c.x, c.z)) gone(c); else have++; }
      if (fresh || jump) { for (const c of cars) if (!c.on && have < goal) for (let k = 0; k < 6; k++) if (trySpawn(c, true)) { have++; break; } fresh = false; }
      else if (have < goal) { for (const c of cars) if (!c.on) { trySpawn(c, false); break; } } else if (have > goal) for (const c of cars) if (c.on && !seen(c.x, c.z)) { gone(c); break; }
      for (const c of cars) if (c.on) c.link.cars.length = 0; for (const c of cars) if (c.on && c.state === DRIVE) c.link.cars.push(c);
      if (dt > 0) { for (const c of cars) if (c.on) { if (c.state === DRIVE) { if (player.horn && (c.x - player.x) ** 2 + (c.z - player.z) ** 2 < 400) c.wait += dt * 3; const l = c.link; drive(c, dt); if (c.link !== l && c.on) { l.cars.splice(l.cars.indexOf(c), 1); c.link.cars.push(c); } } else knocked(c, dt); } parked.update(dt); }
      draw();
    },
    /** The n nearest moving cars, closest first. */
    nearest(x, z, n, out) {
      out.length = 0; for (const c of cars) if (c.on) { const d = (c.x - x) ** 2 + (c.z - z) ** 2; c.near = d; let i = out.length; if (i === n) { if (out[n - 1].near <= d) continue; i--; } else out.push(c); while (i > 0 && out[i - 1].near > d) { out[i] = out[i - 1]; i--; } out[i] = c; } return out;
    },
    setDensity(k, r = REACH) { density = clamp(k); reach = r; }, push,
    // ---- cars in the hands of the magnet: taken off the street, put where it says, given back
    free: (x, z) => !world.blocked(x, z, 1.7),
    spot(x, z, y) { for (let r = 0; r < 46; r += 2) for (let k = 0; k < 12; k++) { const a = k / 12 * TAU, u = x + Math.cos(a) * r, v = z + Math.sin(a) * r; if (!world.blocked(u, v, 2.2) && isRoad(world.surfaceAt(u, v))) return { x: u, z: v, y: world.baseY(u, v, y) }; } return { x, z, y: world.baseY(x, z, y) }; },
    /** The nearest car within r that ok() lets through. */
    pull(x, y, z, r, ok, least = 3) {
      let b = null, d = r * r; for (const i of parked.near(x, z, r, [])) { const e = (parked.X[i] - x) ** 2 + (parked.Z[i] - z) ** 2; if (e < d && e > least && !parked.held.has(i) && DIMS[parked.T[i]].halfL < 3 && Math.abs(parked.Y[i] - y) < 30 + r * .15 && ok(parked.X[i], parked.Z[i])) { d = e; b = { i, live: false }; } }
      cars.forEach((c, i) => { const e = (c.x - x) ** 2 + (c.z - z) ** 2; if (c.on && c.state !== HELD && e < d && e > least && c.halfL < 3 && Math.abs(c.y - y) < 30 + r * .15 && ok(c.x, c.z)) { d = e; b = { i, live: true }; } }); if (!b) return null;
      if (b.live) { const c = cars[b.i]; if (c.state === DRIVE) free(c); c.state = HELD; c.vx = c.vz = c.v = c.speed = c.acc = 0; c.res.length = c.resOdo.length = 0; return Object.assign(b, { x: c.x, y: c.y, z: c.z, a: c.heading, p: c.pitch, r: c.roll, top: DIMS[c.type].height }); }
      const i = b.i; parked.take(i); return Object.assign(b, { x: parked.X[i], y: parked.Y[i], z: parked.Z[i], a: parked.H[i], p: parked.P[i], r: parked.R[i], top: DIMS[parked.T[i]].height });
    },
    put(c) { if (!c.live) parked.put(c.i, c.x, c.y, c.z, c.a, c.p, c.r); else if (cars[c.i].on) Object.assign(cars[c.i], { x: c.x, y: c.y, z: c.z, heading: c.a, pitch: c.p, roll: c.r }); },
    give(c, vx, vz, up, spin) { this.put(c); if (!c.live) { parked.give(c.i, vx, vz, up, spin); return; } const q = cars[c.i]; if (!q.on) return; const g = world.baseY(c.x, c.z, c.y); Object.assign(q, { state: HIT, vx, vz, w: spin, up, h: Math.max(.01, c.y - g), r: 0, vr: 0, ly: c.y - g, lr: 0, pitch: 0, roll: 0 }); },
    where(c) { const s = c.live ? cars[c.i] : { x: parked.X[c.i], y: parked.Y[c.i], z: parked.Z[c.i], h: parked.slide(c.i)?.h || 0 }; return c.live && !s.on || s.x > 9e4 ? null : { x: s.x, y: s.y, z: s.z, h: s.h || 0 }; },
  };
  world.traffic = api;             // people look here before they cross
  return api;
}

// ================================================================ light cards, light on the road, shade under the cars
const FOG = 'uniform float uTime; uniform sampler2D uHgt; ' + GROUND;
const mix = (src, dst) => ({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: src, blendDst: dst, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });       // alpha in the frame marks wet reflections: leave it
function instanced(shape, cap, names) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', shape.getAttribute('position')); g.setIndex(shape.index); g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  const a = names.map(n => { const b = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, b); return b; }); return { g, a };
}
const upload = (a, from, to) => { for (const b of a) { if (b.updateRanges.length > 4) { b.clearUpdateRanges(); from = 0; } b.addUpdateRange(from * 4, (to - from) * 4); b.needsUpdate = true; } };

function buildLights(scene, cars) {
  const card = instanced(new THREE.PlaneGeometry(2, 2), cars * 6, ['iP', 'iD']), pool = instanced(new THREE.PlaneGeometry(1, 1, 8, 6).translate(.5, 0, 0), cars * 2, ['iP', 'iD']);
  const mCard = new THREE.ShaderMaterial({ uniforms: { ...U }, ...mix(THREE.OneFactor, THREE.OneFactor), vertexShader: `attribute vec4 iP, iD; varying vec2 vQ; varying vec3 vC; uniform float uFog; ${BEND}
      void main() {
        vec3 P = bent( iP.xyz ), to = cameraPosition - P; float r = length( to ); to /= r; float f = dot( iD.xy, to.xz ), k = iP.w < .5 ? .12 + .88 * pow( max( f, 0.0 ), 4.0 ) : max( 0.0, f * .85 + .15 );
        vec3 rt = normalize( cross( vec3( 0.0, 1.0, 0.0 ), to ) ), up = cross( to, rt ); float size = iD.w * ( .8 + r * .022 );
        vC = ( iP.w < .5 ? vec3( 1.0, .93, .80 ) : iP.w < 1.5 ? vec3( 1.0, .035, .02 ) : vec3( 1.0, .36, .02 ) ) * iD.z * k * step( 0.0, f + .1 ) * exp( - r * uFog * 1.6 ); vQ = position.xy;
        gl_Position = projectionMatrix * viewMatrix * vec4( P + to * min( .5, r * .1 ) + ( rt * position.x + up * position.y ) * size, 1.0 );
      }`, fragmentShader: 'varying vec2 vQ; varying vec3 vC; void main() { float d = length( vQ ); if ( d > 1.0 ) discard; float e = 1.0 - d; gl_FragColor = vec4( vC * ( exp( - d * d * 26.0 ) + .10 * e * e ), 0.0 ); }' });
  const mPool = new THREE.ShaderMaterial({ uniforms: { ...U }, ...mix(THREE.OneFactor, THREE.OneFactor), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vertexShader: `attribute vec4 iP, iD; varying vec2 vQ; varying vec3 vW2, vC; ${FOG} ${BEND}
      void main() { vec2 d = iP.zw, s = vec2( - d.y, d.x ), p = iP.xy + d * ( position.x * iD.x ) + s * ( position.y * iD.y * ( .30 + .70 * position.x ) ); vQ = vec2( position.x, position.y * 2.0 ); vW2 = vec3( p.x, groundAt( p ) + .13, p.y ); vC = ( iD.w < .5 ? vec3( 1.0, .92, .78 ) : vec3( 1.0, .04, .02 ) ) * iD.z; gl_Position = projectionMatrix * viewMatrix * vec4( bent( vW2 ), 1.0 ); }`,
    fragmentShader: `varying vec2 vQ; varying vec3 vW2, vC; ${GLSL}
      void main() { float a = vQ.x, y = vQ.y, b = smoothstep( 0.0, .10, a ) * pow( 1.0 - a, 1.7 ) * smoothstep( 1.0, .25, abs( y ) ) * ( .75 + .5 * exp( - pow( ( abs( y ) - .28 ) / .22, 2.0 ) ) ); float r = distance( cameraPosition, vW2 ); gl_FragColor = vec4( vC * b * ( .7 + .6 * noise( vW2.xz * 5.0 ) ) * ( 1.0 - .5 * uWet ) * exp( - r * uFog * 1.6 ), 0.0 ); }` });
  const a = new THREE.Mesh(card.g, mCard), b = new THREE.Mesh(pool.g, mPool); for (const m of [a, b]) { m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 21; m.visible = false; scene.add(m); } b.renderOrder = 20;
  let n = 0, k = 0, night = 0; const P = card.a[0].array, D = card.a[1].array, Q = pool.a[0].array, E = pool.a[1].array;
  const put = (x, y, z, kind, dx, dz, power, size) => { const o = n++ * 4; P[o] = x; P[o + 1] = y; P[o + 2] = z; P[o + 3] = kind; D[o] = dx; D[o + 1] = dz; D[o + 2] = power; D[o + 3] = size; };
  const spot = (x, z, dx, dz, len, wid, power, kind) => { const o = k++ * 4; Q[o] = x; Q[o + 1] = z; Q[o + 2] = dx; Q[o + 3] = dz; E[o] = len; E[o + 1] = wid; E[o + 2] = power; E[o + 3] = kind; };
  return {
    begin(v) { n = k = 0; night = v; },
    add(c, code, d) {
      const fx = Math.cos(c.heading), fz = -Math.sin(c.heading), rx = -fz, rz = fx, w = c.halfW * .74, y = c.y + d.belt - .28, bus = c.type === BUS, h = bus ? c.y + .68 : y, on = .35 + .65 * night, brake = code & BITS.BRAKE, blink = U.uTime.value * 1.45 % 1 > .5;
      for (let s = -1; s <= 1; s += 2) {
        put(c.x + fx * (c.halfL - .12) + rx * w * s, h + c.pitch * c.halfL, c.z + fz * (c.halfL - .12) + rz * w * s, 0, fx, fz, 1.5 * on, .42); put(c.x - fx * (c.halfL - .06) + rx * w * s, bus ? c.y + 1 : y + .15 - c.pitch * c.halfL, c.z - fz * (c.halfL - .06) + rz * w * s, 1, -fx, -fz, (brake ? 1.3 : .35) * on, brake ? .40 : .28);
        if (blink && code & (s < 0 ? BITS.LEFT : BITS.RIGHT)) put(c.x + fx * c.halfL * .96 + rx * c.halfW * s, h, c.z + fz * c.halfL * .96 + rz * c.halfW * s, 2, fx, fz, .8 * on, .26);
      }
      if (night > .05) { spot(c.x + fx * (c.halfL + .3), c.z + fz * (c.halfL + .3), fx, fz, 19, 9.5, .17 * night, 0); spot(c.x - fx * c.halfL, c.z - fz * c.halfL, -fx, -fz, 3.6, 3.4, (brake ? .06 : .02) * night, 1); }
    },
    end(on) { a.visible = on && n > 0; b.visible = on && k > 0; card.g.instanceCount = n; pool.g.instanceCount = k; if (a.visible) upload(card.a, 0, n); if (b.visible) upload(pool.a, 0, k); },
  };
}

/** A car on its side has no soft shadow under it: the sheet would be tilted up into the sky. */
const level = (p, r) => Math.abs(Math.cos(p) * Math.cos(r)) > .7;
function buildBlobs(scene, cap) {
  const { g, a } = instanced(new THREE.PlaneGeometry(2, 2), cap, ['iA', 'iB']), A = a[0].array, B = a[1].array;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uFold: U.uFold, uFoldD: U.uFoldD }, ...mix(THREE.ZeroFactor, THREE.SrcColorFactor), polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    vertexShader: BEND + 'attribute vec4 iA, iB; varying vec2 vP, vS; varying float vF; void main() { vec2 h = iB.zw + .32, q = position.xy * h; vec3 f = vec3( cos( iA.w ), 0.0, - sin( iA.w ) ), r = vec3( - f.z, 0.0, f.x ); vec3 w = iA.xyz + f * q.x + r * q.y; w.y += .03 + q.x * iB.x - q.y * iB.y; vP = q; vS = iB.zw; vF = 1.0 - smoothstep( 90.0, 128.0, distance( w, cameraPosition ) ); gl_Position = projectionMatrix * viewMatrix * vec4( bent( w ), 1.0 ); }',
    fragmentShader: 'varying vec2 vP, vS; varying float vF; void main() { vec2 d = abs( vP ) - vS + .30; float e = length( max( d, 0.0 ) ) + min( max( d.x, d.y ), 0.0 ), k = .80 * vF * ( 1.0 - smoothstep( - .35, .55, e ) ); gl_FragColor = vec4( vec3( 1.0 - k ), 1.0 ); }' }));
  m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 12; m.visible = false; scene.add(m);
  return {
    cap, set(i, x, y, z, h, pitch, roll, d) { if (i >= cap) return; const o = i * 4; A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = h; B[o] = Math.tan(pitch); B[o + 1] = Math.tan(roll); B[o + 2] = d.halfL; B[o + 3] = d.halfW; },
    flush(from, to) { to = Math.min(to, cap); g.instanceCount = to; m.visible = to > 0; if (to > from) upload(a, from, to); },
  };
}
