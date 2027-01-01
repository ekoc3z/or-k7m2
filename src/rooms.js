// Houses you can walk into (places.js says what they look like). tools/rooms_cut.py takes the walls out of the city there, everything else happens here:
// where a body and the camera fit, the light, automatic doors, what E does, and the people inside.
// Every place has a plan of its own: u and v in metres on the floor (v = u turned a quarter left, seen from above), h = height above the floor.
import * as THREE from 'three';
import { damp, clamp, smooth } from './common.js';
import { kit, MATERIAL, GLASSY, PRINT, PANE, PAINT, WHITE } from './flat.js';
import { ART, drawPrints } from './prints.js';
import { PLACES, frame } from './places.js';

const { abs, max, min, hypot, exp, sin, cos, sqrt, PI } = Math;

/** Shapes on walls and around upright axes, on top of the builder of the flat. */
function pen(k, P) {
  const dir = (W, s, h, d) => [W.t[0] * s + W.m[0] * d, h, W.t[1] * s + W.m[1] * d], o = {
    k, P,
    /** A wall with openings [s0, s1, h0, h1]; back = seen from behind. */
    wall(W, h0, h1, holes, mat, c, d = 0, back = false, s0 = 0, s1 = W.L) {
      const ys = [...new Set([h0, h1, ...holes.flatMap(q => [q[2], q[3]])])].filter(y => y >= h0 && y <= h1).sort((a, b) => a - b), n = dir(W, 0, 0, back ? 1 : -1), put = (a, b, y0, y1) => { if (b - a > 1e-4) k.face(W.at(a, y0, d), dir(W, b - a, 0, 0), [0, y1 - y0, 0], n, mat, c); };
      for (let i = 0; i + 1 < ys.length; i++) { const y0 = ys[i], y1 = ys[i + 1]; if (y1 - y0 < 1e-5) continue; let x = s0; for (const q of holes.filter(q => q[2] <= y0 + 1e-6 && q[3] >= y1 - 1e-6).sort((a, b) => a[0] - b[0])) { put(x, min(s1, q[0]), y0, y1); x = max(x, q[1]); } put(x, s1, y0, y1); }
    },
    /** A block along W; skip any of f(ront) b(ack) l r t(op) d(own). */
    bar(W, s0, s1, h0, h1, d0, d1, mat, c, skip = '', m = {}) {
      const s = s1 - s0, h = h1 - h0, d = d1 - d0, f = (x, p, a, b, n) => { if (!skip.includes(x)) k.face(W.at(...p), dir(W, ...a), dir(W, ...b), dir(W, ...n), m[x] ? m[x][0] : mat, m[x] ? m[x][1] : c); };
      f('f', [s0, h0, d0], [s, 0, 0], [0, h, 0], [0, 0, -1]); f('b', [s0, h0, d1], [s, 0, 0], [0, h, 0], [0, 0, 1]); f('l', [s0, h0, d0], [0, 0, d], [0, h, 0], [-1, 0, 0]); f('r', [s1, h0, d0], [0, 0, d], [0, h, 0], [1, 0, 0]); f('t', [s0, h1, d0], [s, 0, 0], [0, 0, d], [0, 1, 0]); f('d', [s0, h0, d0], [s, 0, 0], [0, 0, d], [0, -1, 0]);
    },
    print(W, s0, s1, h0, h1, d, name, mat = PRINT) { k.face(W.at(s0, h0, d), dir(W, s1 - s0, 0, 0), [0, h1 - h0, 0], dir(W, 0, 0, -1), mat, [1, 1, 1], ART[name]); },
    pane(W, s0, s1, h0, h1, d, c = [.5, .6, .6]) { k.face(W.at(s0, h0, d), dir(W, s1 - s0, 0, 0), [0, h1 - h0, 0], dir(W, 0, 0, -1), PANE, c); },
    /** The inner sides of an opening between d0 and d1. */
    reveal(W, [s0, s1, h0, h1], d0, d1, mat, c, sill = true) { const d = [0, 0, d1 - d0], f = (p, a, b, n) => k.face(W.at(...p), dir(W, ...a), dir(W, ...b), dir(W, ...n), mat, c); f([s0, h0, d0], d, [0, h1 - h0, 0], [1, 0, 0]); f([s1, h0, d0], d, [0, h1 - h0, 0], [-1, 0, 0]); f([s0, h1, d0], [s1 - s0, 0, 0], d, [0, -1, 0]); if (sill) f([s0, h0, d0], [s1 - s0, 0, 0], d, [0, 1, 0]); },
    /** Window or door frame with upright bars at S and cross bars at Y, and glass in it. */
    sash(W, [s0, s1, h0, h1], d, w, mat, c, S = [], Y = [], glass = true, t = .06) { const b = (a, e, y, z) => o.bar(W, a, e, y, z, d, d + t, mat, c); b(s0, s1, h1 - w, h1); b(s0, s1, h0, h0 + w); b(s0, s0 + w, h0 + w, h1 - w); b(s1 - w, s1, h0 + w, h1 - w); for (const s of S) b(s - w / 2, s + w / 2, h0 + w, h1 - w); for (const y of Y) b(s0 + w, s1 - w, y - w / 2, y + w / 2); if (glass) o.pane(W, s0 + w, s1 - w, h0 + w, h1 - w, d + t / 2); },
    /** What is left of a rectangle above a round arch. */
    arch(W, s0, s1, h, rise, d, mat, c, back = false, n = 14) { const N = dir(W, 0, 0, back ? 1 : -1), e = []; for (let i = 0; i <= n; i++) { const a = i / n, s = s0 + (s1 - s0) * a, y = h - rise * (1 - sqrt(max(0, 1 - (2 * a - 1) ** 2))); e.push([k.vert(W.at(s, y, d), N, [s, y], mat, c), k.vert(W.at(s, h, d), N, [s, h], mat, c)]); } for (let i = 0; i < n; i++) { const [a, b] = e[i], [x, y] = e[i + 1]; back ? (k.tri(a, b, y), k.tri(a, y, x)) : (k.tri(a, y, b), k.tri(a, x, y)); } },
    /** A round plate on a wall. */
    disc(W, s, h, d, r, mat, c, back = false, n = 16) { const N = dir(W, 0, 0, back ? 1 : -1), m = k.vert(W.at(s, h, d), N, [0, 0], mat, c), e = []; for (let i = 0; i <= n; i++) e.push(k.vert(W.at(s + cos(i / n * 2 * PI) * r, h + sin(i / n * 2 * PI) * r, d), N, [0, 0], mat, c)); for (let i = 0; i < n; i++) back ? k.tri(m, e[i], e[i + 1]) : k.tri(m, e[i + 1], e[i]); },
    /** Underside of the arch. */
    soffit(W, s0, s1, h, rise, d0, d1, mat, c, n = 14) { k.grid(n, 1, (a, b) => W.at(s0 + (s1 - s0) * a, h - rise * (1 - sqrt(max(0, 1 - (2 * a - 1) ** 2))), d0 + (d1 - d0) * b), mat, c, W.at((s0 + s1) / 2, h + 30, (d0 + d1) / 2)); },
    /** Floor or ceiling in the shape of a convex plan, in cells so that the light can change. */
    plate(poly, h, up, mat, c, step = k.step) {
      const U = poly.map(p => p[0]), V = poly.map(p => p[1]), turn = area(poly) > 0 ? 1 : -1; for (let u = Math.floor(min(...U) / step) * step; u < max(...U); u += step) for (let v = Math.floor(min(...V) / step) * step; v < max(...V); v += step) {
        let q = [[u, v], [u + step, v], [u + step, v + step], [u, v + step]]; for (let i = 0; i < poly.length && q.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], f = p => turn * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])), r = []; q.forEach((p, j) => { const n = q[(j + 1) % q.length], x = f(p), y = f(n); if (x >= 0) r.push(p); if (x >= 0 !== y >= 0) { const t = x / (x - y); r.push([p[0] + (n[0] - p[0]) * t, p[1] + (n[1] - p[1]) * t]); } }); q = r; }
        if (q.length < 3) continue; const i = q.map(p => k.vert([p[0], h, p[1]], [0, up ? 1 : -1, 0], p, mat, c)); for (let j = 1; j + 1 < i.length; j++) up ? k.tri(i[0], i[j], i[j + 1]) : k.tri(i[0], i[j + 1], i[j]);
      }
    },
    /** Something solid: u, u, v, v, top, bottom. */
    solid(u0, u1, v0, v1, top, low = 0) { P.solids.push([min(u0, u1), max(u0, u1), min(v0, v1), max(v0, v1), top, low]); },
    /** A wall hole and everything in it: reveal, skirting left out at doors. */
    skirt(W, holes, mat, c, h = .08, d = 0) { let x = 0; for (const q of holes.filter(q => q[2] < .05).sort((a, b) => a[0] - b[0])) { if (q[0] > x + .02) o.bar(W, x, q[0], 0, h, d - .018, d, mat, c, 'bd'); x = max(x, q[1]); } if (x < W.L - .02) o.bar(W, x, W.L, 0, h, d - .018, d, mat, c, 'bd'); },
  }; return o;
}
const area = p => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - a[1] * b[0]; }, 0);
const within = (p, u, v) => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const c = (p[i][0] - p[j][0]) * (v - p[j][1]) - (p[i][1] - p[j][1]) * (u - p[j][0]); if (c * s < 0) return false; s = s || c; } return true; };

/** Lamps, windows, and the darker corners along walls and under furniture, worked out once per corner point. */
const shade = P => (room, solid, u, h, v, nu, nh, nv) => {
  if (!room) return [1, 0]; let sky = P.sky, lamp = P.glow; const inside = room !== 'glow';
  for (const [x, y, z, a, wu, wv] of P.windows) { const p = x - u, q = y - h, r = z - v, r2 = p * p + q * q + r * r + .02, l = sqrt(r2); if (r2 < 400) sky += max(0, (p * nu + q * nh + r * nv) / l * .85 + .15) * a * max(.1, abs(p * wu + r * wv) / l) / (PI * r2 + a) * 1.5; }
  for (const [x, y, z, w] of P.lamps) { const p = x - u, r = z - v; if (p * p + r * r > 90) continue; const q = y - h, r2 = p * p + q * q + r * r, l = sqrt(r2) + 1e-4; lamp += w * max(0, (p * nu + q * nh + r * nv) / l * .8 + .2) / (r2 * .55 + .35); }
  let ao = 1; if (inside) { const near = (d, n) => { if (abs(n) < .5 && d > -.03 && d < 1.2) ao *= 1 - .34 * exp(-max(0, d) / .22); }; for (const W of P.walls) { const s = W.s([u, v]); if (s > -.05 && s < W.L + .05) near(-((u - W.p[0]) * W.m[0] + (v - W.p[1]) * W.m[1]), nu * W.m[0] + nv * W.m[1]); } near(h, nh); near(P.top - h, nh);
    if (nh > .5 && h < .03) for (const s of solid) if (s[5] < .5 && !s[6]) { const d = hypot(max(s[0] - u, 0, u - s[1]), max(s[2] - v, 0, v - s[3])); if (d < .8) ao *= 1 - .5 * exp(-d / .14); } }
  return [min(1, sky) * ao, lamp * ao];
};

export function buildRooms(scene, world) {
  const art = { value: drawPrints() }, on = { value: new THREE.Vector4(1, 1, 1, 1) }, glassy = GLASSY(), list = [], folk = world.insiders = []; let G = null, tris = 0;
  for (const S of PLACES) { const t0 = performance.now();
    const [ou, oz_] = S.o, [cu, cv] = S.u, l = hypot(cu, cv), rx = cu / l, rz = -cv / l, nx = rz, nz = -rx, ox = ou, oz = -oz_, tone = { value: new THREE.Vector3(...S.tone || [1, 1, 1]) }, mat = MATERIAL(on, tone, art); mat.shadowSide = THREE.DoubleSide;
    const P = { ...S, sky: S.sky ?? .05, glow: S.glow ?? .34, lamps: S.lamps || [], windows: S.windows || [], solids: [], parts: {}, doors: [], uses: [], walls: [], ox, oz, mat, uv: (x, z) => { const a = x - ox, b = z - oz; return [a * rx + b * rz, a * nx + b * nz]; }, spot: (u, v) => [ox + u * rx + v * nx, oz + u * rz + v * nz], face: (du, dv) => Math.atan2(-(du * rz + dv * nz), du * rx + dv * nx), turn: a => [cos(a) * rx - sin(a) * rz, cos(a) * nx - sin(a) * nz] };
    P.top = max(...S.zones.filter(z => !z.porch).map(z => z.h)); for (const z of S.zones) { z.W = z.p.map((p, i) => frame(p, z.p[(i + 1) % z.p.length])); for (const i of z.walls || []) P.walls.push(z.W[i]); }
    const all = S.zones.flatMap(z => z.p), U = all.map(p => p[0]), V = all.map(p => p[1]), mid = [(min(...U) + max(...U)) / 2, (min(...V) + max(...V)) / 2]; P.center = P.spot(...mid); P.R = hypot(max(...U) - mid[0], max(...V) - mid[1]) + .6; P.zone = (u, v) => { for (const z of S.zones) if (within(z.p, u, v)) return z; return null; };
    const bake = (draw, u = 0, v = 0, glow = false) => { const k = kit(P.solids, shade(P)); k.room = 'in'; k.step = S.step || .5; k.lit = 0; draw(pen(k, P)); const g = k.done((a, b, p) => { if (p) { a -= u; b -= v; } return [a * rx + b * nx, a * rz + b * nz]; }); for (const n in g.attributes) g.attributes[n].onUpload(function () { this.array = null; }); tris += g.index.count / 3; const [x, z] = P.spot(u, v), m = new THREE.Mesh(g, g.groups.length ? [mat, glassy] : mat); m.position.set(x, S.F, z); m.receiveShadow = true; return m; };
    P.root = new THREE.Group(); P.inner = new THREE.Group(); P.root.add(P.inner); scene.add(P.root);
    /** A piece that moves, built around the upright axis at u, v. */
    P.make = (name, u, v, draw, into = P.inner) => { const m = P.parts[name] = bake(draw, u, v); m.home = m.position.clone(); into.add(m); return m; };
    /** Glass doors that slide apart along W between s0 and s1 when somebody comes near. */
    P.slide = (name, W, s0, s1, h, d, c, out = false, leaf) => { const m = (s0 + s1) / 2, pair = [[s0, m, -1], [m, s1, 1]].map(([a, b, g], i) => { const q = W.at((a + b) / 2, 0, d); return [P.make(name + i, q[0], q[2], o => { o.k.step = 9; if (leaf) return leaf(o, W, a + .002, b - .002); o.k.room = null; o.sash(W, [a + .004, b - .004, .02, h], d, .05, PAINT, c, [], [], true, .04); }, out ? P.root : P.inner), g * (b - a) * .93]; }), [x, , z] = W.at(m, 0, d); P.doors.push({ pair, x: P.spot(x, z), t: [W.t[0] * rx + W.t[1] * nx, W.t[0] * rz + W.t[1] * nz], open: 0, w: (s1 - s0) / 2 }); };
    P.use = (u, v, r, text, act) => P.uses.push({ u, v, r, text, act });
    /** A place to sit, looking along du, dv; table: where a plate would stand. */
    P.sit = (u, v, du, dv, out, table, taken, look) => { if (taken) { P.person(u, v, du, dv, { sit: true, ...taken }); return; } P.use(u, v, 1.0, () => look || (P.meal ? 'Sit down and eat' : 'Sit down'), h => { const [x, z] = P.spot(u, v), o = P.spot(...out), a = P.face(du, dv); h.rest({ x, y: S.F, z, a, out: o }); const q = s => cos(a - s) * (o[0] - x) - sin(a - s) * (o[1] - z); if (look) G.view(a, -.06); else G.view(q(.6) > q(-.6) ? a + 2.55 : a - 2.55, -.20);      /* seen from the free side of the table */ if (P.meal && table) P.serve(table); }); };
    P.person = (u, v, du, dv, q = {}) => { const [x, z] = P.spot(u, v), p = { x, y: S.F, z, a: P.face(du, dv), room: S.F, ...q }; if (q.path) p.path = q.path.map(w => P.spot(...w)); else P.solids.push([u - .2, u + .2, v - .2, v + .2, q.sit ? 1.25 : 1.7, 0, p]); folk.push(p); return p; };      // they stand in the way as long as they stand there
    /** By lift to another floor: the picture goes dark for a moment. */
    P.ride = (x, z, y, text) => { if (!api.trip) { api.trip = { t: 0, x, z, y, text }; P.hit(1, 'dial'); } };
    P.say = t => G.hero.ev.push(['say', 1, 0, 0, t]); P.hit = (k, n) => G.sound?.hit(k, n);
    /** Food: ordered here, eaten at the next table somebody sits down at. */
    P.order = (kind, text) => { P.meal = { kind, left: 1, t: 0 }; P.plate.visible = false; P.hit(1, 'dial'); P.say(text); };
    P.serve = ([u, v, h]) => { const [x, z] = P.spot(u, v), D = P.plate; for (const c of D.children) c.visible = c.name === 'plate' || c.name === P.meal.kind; D.position.set(x, S.F + h, z); if (S.tray) D.rotation.y = G.hero.seat.a - P.face(1, 0); D.visible = true; P.meal.on = true; if (P.meal.price && !P.meal.paid) P.say('Psst, you walked past the till'); P.hit(.4, 'tock'); };
    P.root.add(bake(o => S.front?.(o, P))); P.root.children.at(-1).castShadow = true; P.face_ = P.root.children.at(-1); P.inner.add(P.shell = bake(o => { S.inside(o, P); o.k.room = null; for (const z of S.zones) if (!z.porch) { const c = z.p.reduce((s, p) => [s[0] + p[0] / z.p.length, s[1] + p[1] / z.p.length], [0, 0]); o.plate(z.p.map(p => { const a = p[0] - c[0], b = p[1] - c[1], l = 1 + .22 / hypot(a, b); return [c[0] + a * l, c[1] + b * l]; }), z.h + .1, true, PAINT, [.1, .1, .1], 90); } }));      /* with a lid on top against light in the corners */
    if (S.food) { P.plate = new THREE.Group(); P.plate.visible = false; for (const [n, draw] of Object.entries(S.food)) { const k = kit([], () => [.35, .95]); k.room = 'in'; k.step = 9; k.lit = 0; draw(k); const m = new THREE.Mesh(k.done((a, b) => [a * rx + b * nx, a * rz + b * nz]), mat); m.name = n; m.receiveShadow = true; P.plate.add(m); } P.inner.add(P.plate); }
    if (S.mirror) { const u = S.mirror.u; for (const q of folk) if (q.room >= S.F && q.room < S.F + .5 && P.zone(...P.uv(q.x, q.z))) q.mirror = q => { if (!P.twin?.visible) return null; const [a, b] = P.uv(q.x, q.z), [c, d] = P.turn(q.a); return [...P.spot(2 * u - a, b), P.face(-c, d)]; }; } P.ms = performance.now() - t0; list.push(P);
  }
  // ---- where a body can be
  const A = { P: null, Z: null, u: 0, v: 0 }, at = (x, z, y) => { if (world.body === 2) return null; for (const P of list) { const a = x - P.center[0], b = z - P.center[1]; if (a * a + b * b > P.R * P.R || y < P.F - .6 || y > P.F + P.top) continue; const [u, v] = P.uv(x, z), Z = P.zone(u, v); if (Z && y < P.F + Z.h) { A.P = P; A.Z = Z; A.u = u; A.v = v; return A; } } return null; };
  const { wallAt, floorAt, solidAt, lidY, roomAt } = world, on_ = (q, s, r = 0) => !s[6]?.away && q.u > s[0] - r && q.u < s[1] + r && q.v > s[2] - r && q.v < s[3] + r;
  world.roomAt = (x, z, y) => { const q = at(x, z, y); if (!q || q.Z.porch) return roomAt ? roomAt(x, z, y) : null; q.P.roof = q.P.F + q.Z.h - .35; return q.P; };
  world.wallAt = (x, z, y) => { const q = at(x, z, y); if (!q) return wallAt(x, z, y); const h = y - q.P.F; for (const s of q.P.solids) if (s[4] > h + .5 && s[5] < h + 1.6 && on_(q, s)) return true; return false; };
  world.floorAt = (x, z, y, step) => { const q = at(x, z, y); if (!q) return floorAt(x, z, y, step); let t = 0; for (const s of q.P.solids) if (s[4] > t && s[4] <= y - q.P.F + .5 && on_(q, s)) t = s[4]; return q.P.F + t; };
  world.solidAt = (x, y, z) => { const q = at(x, z, y); if (!q || y < q.P.F) return solidAt(x, y, z); const h = y - q.P.F; for (const s of q.P.solids) if (s[4] > h && s[5] < h && on_(q, s)) return true; return false; };
  world.lidY = (x, z, y) => { const q = at(x, z, y); return q ? q.P.F + q.Z.h : lidY(x, z, y); };
  /** Whether the camera fits here: a hand's breadth from walls, ceiling and furniture; through an open door any free air. */
  for (const P of list) P.clear = (x, y, z) => { const h = y - P.F, [u, v] = P.uv(x, z); if (h < .14) return false; for (const [a, b] of [[0, 0], [.17, 0], [-.17, 0], [0, .17], [0, -.17]]) { const Z = P.zone(u + a, v + b); if (Z ? h > Z.h - .15 : (() => { const [X, Y] = P.spot(u + a, v + b); if (at(X, Y, y)) return h > A.Z.h - .15; for (const z of P.zones) if (!z.porch) { let d = -1e9; for (const W of z.W) d = max(d, (u + a - W.p[0]) * W.m[0] + (v + b - W.p[1]) * W.m[1]); if (d < .42) return true; } return solidAt(X, y - .25, Y) || solidAt(X, y + .3, Y); })()) return false; } const q = { u, v }; return !P.solids.some(s => s[4] + .1 > h && s[5] - .1 < h && on_(q, s, .1)); };

  const api = {
    list, triangles: tris, link(g) {
      G = g; for (const P of list) {
        P.G = g; P.setup?.(P); if (!P.mirror) continue;      // a mirror is an opening with the same room turned over behind it, and everybody in it a second time
        const T = P.twin = new THREE.Group(), [px, pz] = P.spot(P.mirror.u, 0), [qx, qz] = P.spot(P.mirror.u + 1, 0), a = qx - px, b = qz - pz, e = 2 * (px * a + pz * b); T.matrixAutoUpdate = false; T.matrix.set(1 - 2 * a * a, 0, -2 * a * b, e * a, 0, 1, 0, 0, -2 * a * b, 0, 1 - 2 * b * b, e * b, 0, 0, 0, 1); T.visible = false; scene.add(T);
        T.pairs = P.inner.children.filter(m => m.isMesh).map(m => { const t = new THREE.Mesh(m.geometry, m.material); t.position.copy(m.position); t.receiveShadow = true; T.add(t); return [m, t]; }); T.hero = {};
      } return api;
    },
    /** What the hero could use from here, looking along yaw: [text, what it does], or null. */
    near(h, yaw) {
      if (h.mode === 'sit') return h.seat.up || h.seat.keep || !world.roomAt(h.x, h.z, h.y + .3)?.uses ? null : [h.seat.text || 'Stand up', () => h.stand()]; if (h.mode !== 'ground' || h.size > 1.3) return null; let best = null, m = 1e9;
      for (const P of list) { if (abs(h.y - P.F) > 1.2 && !P.uses.some(q => q.y)) continue; const [u, v] = P.uv(h.x, h.z); if (hypot(h.x - P.center[0], h.z - P.center[1]) > P.R + 30) continue; const [fu, fv] = P.turn(yaw); for (const q of P.uses) { const a = q.u - u, b = q.v - v, d = hypot(a, b); if (d > q.r || abs(h.y - P.F - (q.y || 0)) > 1.2) continue; const s = d - .7 * (a * fu + b * fv) / (d + .05); if (s >= m) continue; const t = typeof q.text === 'function' ? q.text(h) : q.text; if (t) { m = s; best = [t, () => q.act(h)]; } } } return best;
    },
    update(dt, cam) {
      const h = G.hero, T = api.trip, veil = T && globalThis.document?.querySelector('#fade'); if (T) { const go = T.t < .45 && T.t + dt >= .45; T.t += dt; veil.style.transition = 'opacity .35s'; veil.style.opacity = T.t < .6 ? 1 : 0; if (go) { const a = h.a; h.enter(T.x, T.z, a); h.y = T.y; h.mode = 'ground'; G.hero.ev.push(['say', 1, 0, 0, T.text]); } if (T.t > 1.1) { veil.style.opacity = veil.style.transition = ''; api.trip = null; } }
      for (const P of list) {
        const c = cam.position, d = hypot(c.x - P.center[0], c.z - P.center[1]) - P.R; P.root.visible = d < 900; P.inner.visible = d < 200; if (P.face_.material.length) P.face_.material[1] = P.inner.visible ? glassy : P.mat; P.shell.castShadow = d < 45; if (d > 200) continue;      /* walls and ceiling keep the sun out; the houses above only throw shadows with their backs */
        for (const q of P.doors) { const near = (h.on || h.mode === 'sit') && hypot(h.x - q.x[0], h.z - q.x[1]) < 2.6 + q.w && abs(h.y - P.F) < 2.5 || folk.some(f => f.path && hypot(f.x - q.x[0], f.z - q.x[1]) < 1.6 + q.w); if (near !== q.was) { q.was = near; if (d < 15) P.hit(.25, 'shade'); } q.open = damp(q.open, +near, near ? 7 : 3.2, dt); for (const [m, g] of q.pair) m.position.set(m.home.x + q.t[0] * g * q.open, m.home.y, m.home.z + q.t[1] * g * q.open); }
        const M = P.meal; if (M?.on) { if (h.mode !== 'sit' && M.left > .5) { M.on = false; P.plate.visible = false; } else if (h.mode === 'sit') { M.t += dt; if (M.t > 1.5) { M.t = 0; M.left -= .2; P.hit(.35, M.left > .05 ? 'crunch' : 'tock'); if (M.left < .05) { P.say('That was good'); P.meal = null; } } } const k = clamp(M.left, .001); for (const e of P.plate.children) if (e.name !== 'plate') { const s = damp(e.scale.y, sqrt(k), 8, dt); e.scale.set(.4 + .6 * s, s, .4 + .6 * s); if (k < .05) e.visible = false; } } else if (M && P.tray) { const H = h.m.B, a = H.handL.matrixWorld.elements, b = H.handR.matrixWorld.elements, q = P.plate; if (at(h.x, h.z, h.y + .3)?.P === P && h.size < 1.3) { h.carry = .15; h.m.root.updateMatrixWorld(true); q.visible = h.mode !== 'sit'; for (const c of q.children) c.visible = c.name === 'plate' || c.name === M.kind; q.position.set((a[12] + b[12]) / 2, (a[13] + b[13]) / 2 + .03, (a[14] + b[14]) / 2); q.rotation.y = h.a - P.face(1, 0); } else { P.meal = null; q.visible = false; P.say(`You left your ${P.tray} behind`); } } else if (P.plate?.visible && h.mode !== 'sit') P.plate.visible = false; else if (P.plate && !M) for (const e of P.plate.children) e.scale.setScalar(1);
        if (d < 40) P.update?.(dt, P, h);
        if (P.twin) { const T = P.twin, [u, v] = P.uv(c.x, c.z); T.visible = d < 0 && v > P.mirror.v0 && abs(c.y - P.F) < 5; if (T.visible) { for (const [m, t] of T.pairs) { t.position.copy(m.position); t.rotation.copy(m.rotation); t.visible = m.visible; } const n = h.m.name, own = h.m.root.children.find(o => o.isSkinnedMesh && o.visible); if (own && !T.hero[n]) { const t = T.hero[n] = new THREE.SkinnedMesh(own.geometry, own.material); t.bindMode = 'detached'; t.bind(own.skeleton, new THREE.Matrix4()); t.frustumCulled = false; T.add(t); } for (const k in T.hero) T.hero[k].visible = k === n && !!own && hypot(h.x - c.x, h.z - c.z) < 30; } }
      }
    },
  };
  return api;
}
