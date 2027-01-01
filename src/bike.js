// The Öcher Blitz: a racing bicycle with boosters that forgives everything. It finds the gap between the houses, slides along walls, rides up them, jumps, and is far too fast.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { U, patch, clamp, lerp, smooth, damp, margin, keepIn, toEdge } from './common.js';
import { flame } from './effects.js';

const { sin, cos, hypot, abs, PI, sign, max, min, exp, atan2, ceil } = Math, TAU = PI * 2, wrap = a => atan2(sin(a), cos(a));
const TOP = 78, BOOST = 139, FX = .600, RX = -.500, FR = .360, RR = .360, HEAD = [.372, .890], RAKE = Math.atan((FX - HEAD[0]) / (HEAD[1] - FR));      // metres per second; hubs, wheel radii and steering head in metres
export const SEAT = [-.255, 1.045], CRANK = [-.08, .285, .165];      // hip joint of a seated rider; bottom bracket and crank length

// ================================================================ the model: a racing bicycle with two boosters. x forward, y up, z right, the origin on the ground between the wheels
const PEARL = [.80, .78, .73, .16, 0], GRAPH = [.026, .029, .036, .30, 0], TYRE = [.012, .012, .013, .82, 0], STEEL = [.115, .12, .13, .20, 0], GOLD = [1, .52, .10, .4, 1], HOT = [1, .86, .62, .4, 1], RED = [1, .035, .02, .4, 1];      // colour, roughness, glow
function parts() {
  const all = [], add = (g, c, crease = .7) => { g = toCreasedNormals(g.index ? g.toNonIndexed() : g, crease); const n = g.attributes.position.count; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); g.setAttribute('aC', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => c[i % 3]), 3)); g.setAttribute('aK', new THREE.Float32BufferAttribute(Array.from({ length: n * 2 }, (_, i) => c[3 + i % 2]), 2)); all.push(g); };
  /** An aero tube along [x, y, half depth, half width, z] in the side view, its sections long rounded drops across the way. */
  const aero = (S, c, n = 18, e = 2.3) => {
    const P = [], I = [], q = v => sign(v) * abs(v) ** (2 / e), L = S.length; S.forEach(([x, y, h, w, z = 0], s) => { const a = S[max(0, s - 1)], b = S[min(L - 1, s + 1)], l = hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l; for (let i = 0; i < n; i++) { const t = i / n * TAU, k = q(sin(t)) * h; P.push(x + nx * k, y + ny * k, z + q(cos(t)) * w); } });
    for (let s = 0; s < L - 1; s++) for (let i = 0; i < n; i++) { const a = s * n + i, b = s * n + (i + 1) % n; I.push(b, a, a + n, b + n, b, a + n); } for (let i = 1; i < n - 1; i++) { const k = (L - 1) * n; I.push(0, i, i + 1, k, k + i + 1, k + i); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); add(g, c, .9); };
  const tube = (pts, r, c, n = 8) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'centripetal'), pts.length * 5, r, n), c, 1.2);
  const barrel = (pts, x, y, z, turn, c, n = 18) => add(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), n).rotateZ(PI / 2 + turn).translate(x, y, z), c);      // axis along -x
  const drum = (r, w, x, y, z, c, n = 24) => add(new THREE.CylinderGeometry(r, r, w, n).rotateX(PI / 2).translate(x, y, z), c);
  return { add, aero, tube, barrel, drum, done: () => mergeGeometries(all) };
}
function chassis() {
  const { aero, tube, barrel, drum, done } = parts(), [bx, by] = CRANK;
  aero([[.415, .745, .030, .024], [.395, .800, .040, .030], [.372, .860, .040, .030], [.352, .912, .030, .025]], PEARL);      // head tube
  aero([[.385, .868, .034, .024], [.24, .858, .024, .021], [.02, .838, .020, .019], [-.14, .822, .023, .019], [-.235, .806, .034, .018]], PEARL);      // top tube
  aero([[.405, .800, .050, .026], [.30, .682, .046, .029], [.13, .492, .046, .031], [.00, .350, .050, .034], [-.075, .285, .040, .034]], GRAPH);      // down tube
  aero([[-.232, .850, .030, .017], [-.212, .740, .038, .018], [-.172, .600, .046, .019], [-.128, .440, .052, .023], [bx, by, .040, .034]], PEARL);      // seat tube, cut round the wheel
  aero([[-.226, .800, .024, .012], [-.262, .900, .024, .012], [-.288, .972, .022, .012]], GRAPH); aero([[-.085, .990, .008, .014], [-.115, .992, .013, .021], [-.20, .990, .014, .026], [-.27, .992, .017, .046], [-.34, 1.000, .019, .068], [-.385, 1.006, .015, .072], [-.41, 1.008, .005, .060]], GRAPH, 20);      // post and saddle
  drum(.040, .078, bx, by, 0, GRAPH); tube([[-.30, .945, 0], [-.335, .925, 0], [-.352, .900, 0]], .010, RED, 8);
  for (const s of [-1, 1]) {
    aero([[-.185, .690, .014, .008, s * .016], [-.30, .572, .013, .007, s * .036], [RX, RR, .014, .007, s * .050]], PEARL, 12); aero([[bx - .02, .278, .020, .010, s * .030], [-.24, .300, .016, .009, s * .044], [RX, RR, .015, .008, s * .050]], GRAPH, 12); drum(.020, .016, RX, RR, s * .054, STEEL);      // stays
    tube([[.372, .842, s * .0265], [.24, .858, s * .0222], [.02, .838, s * .0202], [-.14, .822, s * .0202], [-.21, .790, s * .0190], [-.172, .610, s * .0200], [-.135, .460, s * .0232]], .0032, GOLD, 5); tube([[.365, .757, s * .0265], [.20, .572, s * .0302], [.04, .394, s * .0330]], .0045, GOLD, 5);      // light along the frame
    barrel([[.001, .10], [.018, .085], [.030, .04], [.034, -.04], [.031, -.15], [.026, -.19], [.021, -.19], [.017, -.14], [.001, -.13]].map(([r, y]) => [r, -y]), -.40, .502, s * .076, -.04, STEEL); barrel([[.0345, .05], [.0365, .053], [.0365, .062], [.0345, .066]], -.40, .502, s * .076, -.04, GOLD); tube([[-.36, .52, s * .042], [-.40, .505, s * .062]], .010, STEEL, 6);      // booster
  }
  for (const k of [-1, 1]) tube([[bx, by + k * .088, .056], [(bx + RX) / 2, (by + RR) / 2 + k * .058, .056], [RX, RR + k * .036, .056]], .0042, TYRE, 5); drum(.038, .010, RX, RR, .056, STEEL); return done();
}
function front() {      // everything that turns with the bars
  const { aero, tube, drum, done } = parts(), [hx, hy] = HEAD, u = (FX - hx) / (hy - FR), at = y => hx - (y - hy) * u;
  for (const s of [-1, 1]) aero([[at(.770), .770, .026, .012, s * .016], [at(.715), .715, .030, .010, s * .034], [at(.60), .60, .026, .008, s * .040], [at(.46), .46, .019, .007, s * .043], [FX, FR, .012, .007, s * .045]], PEARL, 14); aero([[at(.735), .735, .030, .040], [at(.775), .775, .028, .026]], PEARL); for (const s of [-1, 1]) { drum(.016, .014, FX, FR, s * .050, STEEL); tube([[at(.70) + .012, .70, s * .0445], [at(.56) + .010, .56, s * .0495], [at(.42) + .004, .42, s * .0515]], .0032, GOLD, 5); }
  aero([[at(.935), .935, .022, .020], [at(.935) + .045, .950, .017, .017], [.452, .958, .015, .020]], GRAPH); aero([[at(.905), .905, .024, .021], [at(.950), .950, .022, .020]], GRAPH);
  for (const s of [-1, 1]) {
    tube([[.452, .958, 0], [.454, .960, s * .10], [.462, .960, s * .165], [.500, .957, s * .198], [.545, .945, s * .205]], .0125, TYRE, 9); tube([[.535, .950, s * .204], [.575, .925, s * .206], [.590, .880, s * .208], [.565, .835, s * .210], [.510, .822, s * .211], [.455, .826, s * .212]], .0135, TYRE, 9);      // tops, drops
    aero([[.520, .955, .014, .014, s * .204], [.565, .965, .017, .015, s * .205], [.600, .985, .017, .013, s * .205], [.618, 1.000, .008, .008, s * .205]], GRAPH, 12); tube([[.602, .968, s * .207], [.618, .925, s * .214], [.612, .868, s * .222]], .006, STEEL, 6); tube([[.456, .826, s * .212], [.448, .8265, s * .212]], .0145, GOLD, 8);      // hoods, levers, bar ends
  }
  tube([[at(.905) + .032, .875, -.016], [at(.905) + .038, .876, 0], [at(.905) + .032, .875, .016]], .0085, HOT, 7); tube([[at(.845) + .037, .845, -.013], [at(.845) + .043, .846, 0], [at(.845) + .037, .845, .013]], .0055, HOT, 7); return done();
}
function wheel(R, disc) {
  const { add, drum, done } = parts(), turn = (pts, c, n = 52) => add(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n).rotateX(PI / 2), c, 1), i = R - .022, d = R - .098;
  turn([[i, -.0135], [R - .010, -.0165], [R - .002, -.008], [R, 0], [R - .002, .008], [R - .010, .0165], [i, .0135]], TYRE); turn([[i + .002, .0135], [R - .055, .0165], [d, .0095], [d - .006, 0], [d, -.0095], [R - .055, -.0165], [i + .002, -.0135]], GRAPH); for (const s of [-1, 1]) add(new THREE.TorusGeometry(R - .030, .0042, 5, 60).translate(0, 0, s * .0150), GOLD, 1.2);
  if (disc) { turn([[R - .05, .0155], [.12, .024], [.03, .030], [.001, .031]], GRAPH); turn([[.001, -.031], [.03, -.030], [.12, -.024], [R - .05, -.0155]], GRAPH); for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { const t = new THREE.CatmullRomCurve3(Array.from({ length: 7 }, (_, j) => { const r = .07 + j * .036, a = k / 3 * TAU + j * .17; return new THREE.Vector3(cos(a) * r, sin(a) * r, s * (r < .12 ? .0275 : lerp(.0245, .0165, (r - .12) / (R - .17)))); })); add(new THREE.TubeGeometry(t, 24, .0032, 5), GOLD, 1.2); } }
  else for (let k = 0; k < 3; k++) { const g = new THREE.SphereGeometry(1, 16, 10), P = g.attributes.position; for (let n = 0; n < P.count; n++) { const x = P.getX(n), y = P.getY(n), z = P.getZ(n), t = (x + 1) / 2; P.setXYZ(n, .012 + t * (d + .012), y * lerp(.036, .050, t * t) / max(.45, Math.sqrt(1 - x * x * .9)) ** .55 + .022 * sin(t * PI), z * .0125 / max(.5, Math.sqrt(1 - x * x * .9)) ** .5); } add(g.rotateZ(k / 3 * TAU), PEARL, 1.4); }
  drum(.026, .084, 0, 0, 0, STEEL); return done();
}
function cranks() {      // round the bottom bracket, right pedal along +x
  const { aero, add, drum, done } = parts(), L = CRANK[2], ring = (r0, r1, z, w, c) => add(new THREE.LatheGeometry([[r0, -w], [r1, -w], [r1, w], [r0, w], [r0, -w]].map(p => new THREE.Vector2(...p)), 44).rotateX(PI / 2).translate(0, 0, z), c);
  for (const s of [1, -1]) { aero([[-.018 * s, 0, .019, .009, s * .066], [.05 * s, 0, .017, .008, s * .068], [(L + .012) * s, 0, .011, .007, s * .072]], STEEL, 12); drum(.009, .085, L * s, 0, s * .115, STEEL, 10); for (const k of [-1, 1]) add(new THREE.BoxGeometry(.062, .012, .070).translate(L * s, k * .007, s * .118), GRAPH); }
  ring(.072, .092, .056, .003, GRAPH); ring(.0925, .0955, .056, .0036, GOLD); for (let k = 0; k < 4; k++) add(new THREE.BoxGeometry(.075, .016, .005).translate(.044, 0, .056).rotateZ(k * PI / 2 + PI / 4), GRAPH); return done();
}

/** Two streaks of light left behind by the tail. */
function streaks(scene) {
  const N = 44, g = new THREE.BufferGeometry(), n = N * 4, P = new Float32Array(n * 3), D = new Float32Array(n * 3), S = new Float32Array(n * 2), I = []; for (let s = 0; s < 2; s++) for (let i = 0; i < N - 1; i++) { const a = (s * N + i) * 2; I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  for (const [k, a, z] of [['position', P, 3], ['aD', D, 3], ['aS', S, 2]]) g.setAttribute(k, new THREE.BufferAttribute(a, z).setUsage(THREE.DynamicDrawUsage)); g.setIndex(I);
  const o = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, side: THREE.DoubleSide, uniforms: { uL: U.uFogSky },
    vertexShader: 'attribute vec3 aD; attribute vec2 aS; varying vec2 vS; void main() { vec4 v = viewMatrix * vec4( position, 1. ); vec3 s = cross( ( viewMatrix * vec4( aD, 0. ) ).xyz, v.xyz ); v.xyz += s / max( length( s ), 1e-4 ) * aS.x * max( .035, - v.z * .0016 ); vS = aS; gl_Position = projectionMatrix * v; }',
    fragmentShader: 'varying vec2 vS; uniform vec3 uL; void main() { float d = abs( vS.x ), core = smoothstep( .5, .1, d ); gl_FragColor = vec4( mix( vec3( 1., .22, .03 ), vec3( 1., .72, .34 ), core ) * ( 1.4 + 13. * dot( uL, vec3( .3, .6, .1 ) ) ), ( exp( - d * d * 5. ) * .5 + core * .5 ) * vS.y ); }' }));
  o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = 29; o.visible = false; scene.add(o); const pts = [0, 1].map(() => []), life = .55;
  return (dt, L, R, on, vx, vy, vz) => {
    let live = false; [L, R].forEach((p, s) => { const l = pts[s]; for (const q of l) q.t += dt; while (l.length && l.at(-1).t > life) l.pop(); const h = l[0]; if (on > .02 && (!h || hypot(p.x - h.x, p.y - h.y, p.z - h.z) > max(.5, hypot(vx, vy, vz) * life / (N - 3)))) { if (h && hypot(p.x - h.x, p.z - h.z) > 14) l.length = 0; l.unshift({ x: p.x, y: p.y, z: p.z, t: 0, k: on }); if (l.length > N - 1) l.pop(); } live ||= l.length > 1; }); o.visible = live; if (!live) return;
    [L, R].forEach((p, s) => { const l = pts[s]; for (let i = 0; i < N; i++) { const q = i ? l[min(i - 1, l.length - 1)] || p : p, a = i > 1 ? l[min(i - 2, l.length - 1)] || p : p, k = i > l.length ? 0 : i ? q.k * (1 - q.t / life) ** 1.5 : on, v = (s * N + i) * 2; let x = a.x - q.x, y = a.y - q.y, z = a.z - q.z; if (abs(x) + abs(y) + abs(z) < 1e-4) { x = vx; y = vy; z = vz; } for (const e of [0, 1]) { P.set([q.x, q.y, q.z], (v + e) * 3); D.set([x, y, z], (v + e) * 3); S[(v + e) * 2] = e * 2 - 1; S[(v + e) * 2 + 1] = k; } } }); for (const k in g.attributes) g.attributes[k].needsUpdate = true;
  };
}

const V = new THREE.Vector3(), V2 = new THREE.Vector3();
export class Bike {
  constructor(scene, world) {
    const glow = this.glow = { value: 1 }, mat = patch(new THREE.MeshStandardMaterial({ roughness: .5, metalness: 0, side: THREE.DoubleSide }), 'bike', { vHead: 'attribute vec3 aC; attribute vec2 aK; varying vec3 vC; varying vec2 vK;', vMain: 'vC = aC; vK = aK;', fHead: 'varying vec3 vC; varying vec2 vK; uniform float uSuit;', color: 'diffuseColor.rgb = vC * ( 1. - vK.y * .6 ); gEmit = vC * vK.y * uSuit * mix( 1.9, 1.3, uNight );', rough: 'roughnessFactor = mix( vK.x, vK.x * .45, uWet );' }, { uSuit: glow }); mat.userData.shiny = true;
    const mesh = g => { const o = new THREE.Mesh(g, mat); o.castShadow = o.receiveShadow = true; return o; }, root = this.root = new THREE.Group(), body = this.body = new THREE.Group(); root.rotation.order = 'YZX'; root.add(body); this.solid = [mesh(chassis())]; body.add(this.solid[0]);
    const fork = this.fork = new THREE.Group(), tilt = new THREE.Matrix4().makeRotationZ(RAKE).setPosition(...HEAD, 0), bars = front().applyMatrix4(tilt.clone().invert()); fork.rotation.order = 'ZYX'; fork.position.set(...HEAD, 0); fork.rotation.z = RAKE; fork.add(this.solid[1] = mesh(bars)); body.add(fork); this.gripL = new THREE.Vector3(.560, .985, -.205).applyMatrix4(tilt.clone().invert()); this.gripR = this.gripL.clone().setZ(.205);
    this.wf = new THREE.Group(); this.wf.rotation.order = 'YXZ'; this.wf.add(this.solid[2] = mesh(wheel(FR, false))); this.wf.position.set(FX, FR, 0); this.wr = new THREE.Group(); this.wr.add(this.solid[3] = mesh(wheel(RR, true))); this.wr.position.set(RX, RR, 0); root.add(this.wf, this.wr);
    { const { tube, done } = parts(); tube([[-.21, .285, -.045], [-.215, .15, -.085], [-.22, .030, -.120]], .008, STEEL, 7); this.stand = mesh(done()); root.add(this.stand); this.cr = new THREE.Group(); this.cr.add(this.solid[4] = mesh(cranks())); this.cr.position.set(CRANK[0], CRANK[1], 0); body.add(this.cr); }
    this.jets = [-1, 1].map(s => { const o = flame(U); o.rotation.z = -PI / 2 - .04; o.position.set(-.59, .510, s * .076); body.add(o); return o; }); scene.add(root); this.trail = streaks(scene); this.world = world; this.ev = []; this.on = false; this.size = 1; this.place(0, 0, 0);
  }
  place(x, z, a) { Object.assign(this, { x, z, a, td: a, y: this.world.groundY(x, z), v: 0, vx: 0, vz: 0, vy: 0, w: 0, st: 0, ac: 0, boost: 0, lean: this.on ? 0 : -.16, pitch: 0, wh: 0, rot: 0, dip: 0, dv: 0, ox: 0, oy: 0, oz: 0, mode: 'ground', rest: 0, up: 0, vr: 0, tilt: 0, nudge: 0, free: 1e3, nx: 0, nz: 0, scrape: 0, held: true, gf: 0, turn: 0, calm: 0, crank: this.crank || 0, cad: 0, tall: 0, sway: 0 }); this.show(0); }
  get speed() { return hypot(this.vx, this.vz); }

  /** i: { f, s, run, jump }. Works in short steps, so nothing is skipped at full speed. */
  step(dt, i, o) {
    if (!this.on && this.calm > 2) return; const gas = this.on ? max(0, i.f) : 0, brk = this.on ? max(0, -i.f) : this.v ? 1 : 0, boost = this.on && !!i.run && gas > .1, sp = abs(this.v), wall = this.mode === 'wall'; this.calm = this.on || sp > .05 || this.mode !== 'ground' ? 0 : this.calm + dt;
    if (boost && !this.fast) this.ev.push(['ignite', 1]); this.fast = boost; this.boost = damp(this.boost, boost ? 1 : 0, boost ? 8 : 4, dt); this.st = damp(this.st, this.on ? -i.s : 0, abs(i.s) > .05 ? 8 : 12, dt); this.scrape = max(0, this.scrape - dt);
    if (this.on && this.mode === 'ground' && this.v > 9) this.sense(i); else { this.nudge = damp(this.nudge, 0, 8, dt); this.free = 1e3; }
    // ---- throttle: what the bike wants, smoothed so nothing jerks
    let top = boost ? BOOST : min(TOP, 15 + this.free * 1.15); top *= 1 - .30 * abs(this.st) * smooth(18, 60, sp); let to = 0; this.rest = max(0, this.rest - dt);
    if (brk > .1) to = this.v > .4 ? -(32 + .35 * sp) * brk : this.on && !this.rest && this.v > -7 ? -10 * brk : 0; else if (gas > .1) to = this.v < 0 ? 34 : this.v < top ? gas * (boost ? 54 : 31) * (1 - (this.v / (top * 1.05)) ** 3) : -min(36, (this.v - top) * 2.2); else to = -sign(this.v) * min(sp * 3, 2.5 + .12 * sp);
    if (this.mode === 'air') to = max(to, -4) * (boost ? 1 : .5); this.ac = damp(this.ac, to, brk > .1 ? 16 : 8, dt); if (!wall) { const was = this.v; this.v += this.ac * dt; if (was > 0 && this.v <= 0 && gas < .1) { this.v = this.ac = 0; this.rest = .25; } if (gas < .1 && brk < .1 && was * this.v <= 0) this.v = this.ac = 0; }
    // ---- steering: tight when slow, still nimble at 300 km/h
    const grip = this.mode === 'air' ? .6 : 1, turn = this.st * min(2.9 * sp / (sp + 3.5), 88 / max(sp, 1)) * grip * (this.v < 0 ? -1 : 1) + this.nudge; this.w = damp(this.w, wall ? 0 : turn, 10, dt);
    if (i.jump && !this.held && this.on) this.jump(); this.held = !!i.jump; const n = ceil(dt * max(10, sp, abs(this.vy)) / .4); for (let k = 0; k < n; k++) this.move(dt / n, i, gas, o); this.show(dt, gas);
  }
  /** Looks along the street and turns a little towards the open side; the free way ahead also limits the speed without boost. */
  sense(i) {
    const W = this.world, { x, z } = this; if (this.y > W.baseY(x, z, this.y) + 3) { this.nudge = 0; this.free = 1e3; return; } const far = 10 + this.v * 1.25; let best = -1e9, at = 0, open = 0, d0 = 0;
    for (const e of [0, .09, -.09, .21, -.21, .40, -.40, .68, -.68]) { const c = cos(this.td + e), s = -sin(this.td + e), edge = toEdge(x, z, c, s, far), d = min(edge, W.ray(x, z, c, s, far), W.railRay(x, z, c, s, this.y)), q = d - abs(e) * far * .30; if (!e) d0 = d; if (q > best) { best = q; at = e; open = d; } }
    this.free = open >= far * .97 ? 1e3 : open; const need = smooth(far * .98, far * .35, d0) * (1 - min(1, abs(i.s) * 1.4)); this.nudge += (clamp(at * 2.6, -1.3, 1.3) * need - this.nudge) * .25;
  }
  jump() {
    if (this.mode === 'wall') { this.a = this.td = atan2(-this.nz, this.nx); this.v = 20; this.vy = 12; this.mode = 'air'; this.ev.push(['leap', .2]); return; }      // kicks off the wall and rides back
    if (this.mode !== 'ground') return; this.vy = 9.5 + .035 * abs(this.v); this.mode = 'air'; this.dv -= 2; this.ev.push(['leap', .16]);
  }
  /** Solid things around a circle: the way out of them, as a unit vector times how much was hit. */
  feel(x, z, R) { let a = 0, b = 0; for (let k = 0; k < 10; k++) { const c = cos(k * TAU / 10), s = sin(k * TAU / 10); if (this.world.wallAt(x + c * R, z + s * R, this.y + (this.tilt > 0 ? 1.5 : 0))) { a -= c; b -= s; } } const l = hypot(a, b); return l > .01 ? [a / l, b / l] : null; }

  move(h, i, gas, o) {
    const W = this.world, K = this.size, R = .30 * K; W.enter?.(this.x, this.z, this.y, K); if (this.mode === 'wall') { this.climb(h, gas, R); return; }
    this.a += this.w * h; this.td += wrap(this.a - this.td) * (1 - exp(-(this.mode === 'air' ? 6 : 15) * h)); this.vx = cos(this.td) * this.v; this.vz = -sin(this.td) * this.v; let x = this.x + this.vx * h, z = this.z + this.vz * h; const fx = cos(this.a), fz = -sin(this.a), px = x, pz = z;
    // ---- a sloped roof is a road, not a wall: everything with `tilt` only works there
    if (this.y > W.baseY(this.x, this.z, this.y) + 1.2 && [0, 1.2, 2.2].some(q => W.tiltAt(this.x + fx * q, this.z + fz * q, this.y))) this.tilt = .5; else this.tilt = max(0, this.tilt - h);
    const lee = this.tilt > 0 ? 1.5 : 0, was = lee ? W.rideAt(this.x, this.z, this.y) : -1e9;
    if (margin(x, z) < 14) { [x, z] = keepIn(x, z, 14); this.v *= exp(-6 * h); this.edge = 1; }
    // ---- walls: a glancing hit bends the way along the wall, a square one at speed goes up it
    for (const q of [.74 * K, -.62 * K]) {
      const u = this.feel(x + fx * q, z + fz * q, R); if (!u) continue; const [ux, uz] = u; for (let n = 0; n < 9 && W.wallAt(x + fx * q - ux * (R - .02), z + fz * q - uz * (R - .02), this.y + lee); n++) { x += ux * .06; z += uz * .06; }
      const vn = this.vx * ux + this.vz * uz, sp = abs(this.v); if (vn >= -.01 || sp < .05) continue; const hard = min(1, -vn / sp);
      if (hard > .80 && this.v > 11 && gas > .1 && q > 0 && W.wallAt(x + fx * q - ux * (R + .12), z + fz * q - uz * (R + .12), this.y + (lee || 1)) && !W.roomAt?.(x, z, this.y)) {      // not over a railing
        this.mode = 'wall'; this.nx = ux; this.nz = uz; this.up = max(20, this.v * .8); this.v = 0; this.x = x; this.z = z; this.vx = this.vz = 0; this.ev.push(['cling', clamp(sp / 70)]); return; }
      const t = atan2(-(this.vz - uz * vn), this.vx - ux * vn) + (this.v < 0 ? PI : 0); if (hard > .97) { this.v *= sp > 6 ? -.12 : 0; } else { this.v *= 1 - (sp > 11 ? .45 : .9) * hard * hard; this.td = t; this.a += wrap(t - this.a) * (1 - exp(-20 * h)); } this.vx = cos(this.td) * this.v; this.vz = -sin(this.td) * this.v;
      if (-vn > 2.5 && !this.scrape) { this.scrape = .16; this.ev.push(['scrape', clamp(-vn / 26), 0, 0, [x + fx * q - ux * R, this.y + .5, z + fz * q - uz * R]]); }
    }
    if (o && this.y < W.baseY(x, z, this.y) + 1.3) [x, z] = this.shove(x, z, fx, fz, o);
    this.ox += px - x; this.oz += pz - z; if (hypot(px - x, pz - z) > 3) this.ox = this.oz = 0;      // the picture follows a push softly
    // ---- up and down: the land is followed exactly, kerbs and steps through the springs
    const sp = abs(this.v), top = lee ? W.rideAt(x, z, this.y) : -1e9, roof = top > -1e8, g0 = roof ? top : W.floorAt(x, z, this.y), end = q => { const f = roof ? W.rideAt(x + fx * q, z + fz * q, this.y) : W.floorAt(x + fx * q, z + fz * q, this.y); return abs(f - g0) > (roof ? 1.9 : .9) * K ? g0 : f; }, gf = end(.8 * K), gr = end(-.8 * K), g = max(g0 - .1, (gf + gr) / 2), land = W.baseY(x, z, this.y) - W.baseY(this.x, this.z, this.y); this.gf = atan2(gf - gr, 1.6 * K);
    if (this.vy > 0 && W.coverAt(x, z) && W.roofAt(x, z) > this.y + 2) { const c = W.groundY(x, z) + W.headroom(x, z) - 2; if (this.y + this.vy * h > c) this.vy = max(0, (c - this.y) / h); }
    { const c = W.lidY(x, z, this.y) - 1.9 * K; if (this.vy > 0 && this.y + this.vy * h > c) this.vy = max(0, (c - this.y) / h); }
    if (this.mode === 'ground' && roof) {
      const q = smooth(7, 16, sp), cap = 3 + 9 * q, y = this.y, d = was > -1e8 ? top - was : 0,      // slow, it rolls over the ridge; with speed it shoots off there
         on = y + (abs(d) < 1.2 ? d : 0), n = on + (g - on) * (1 - exp(-18 * h)); this.vr = min(this.vr, cap) - (60 - 33 * q) * h; this.y = max(min(max(n, y + this.vr * h), max(g + .25 + 9 * q, y - (8 + 1.3 * sp) * h)), g - .35); this.vr = min(clamp((this.y - y) / h, -30, 30), this.y > n + .01 ? cap : 30); if (this.y > g + 2.5 - 1.9 * q) { this.mode = 'air'; this.vy = this.vr; }
    } else if (this.mode === 'ground' && was > -1e8 && this.y > W.floorAt(x, z, this.y) + .55) { this.mode = 'air'; this.vy = clamp(this.vr, -12, 9); }
    else if (this.mode === 'ground') { this.vr = 0; if (abs(g - W.baseY(x, z, this.y)) < .6 && abs(land) < .3) this.y += land; const r = g - this.y; if (r < -.55) { this.mode = 'air'; this.vy = clamp(land / h, -6, 10); } else { const n = r > .35 ? g - .35 : this.y + r * (1 - exp(-26 * h)); this.y = n; } }
    if (this.mode === 'air') { this.vy = max(-80, this.vy - (i.jump && this.on ? 14 : 27) * h); this.y += this.vy * h; if (this.y <= g && (this.vy <= 0 || roof && this.y < g - .2)) { const k = max(0, -this.vy); if (roof) { this.oy -= g - this.y; this.vr = 0; } this.y = g; this.vy = 0; this.mode = 'ground'; this.dv += min(3.2, k * .14); if (k > 27 && this.on) this.land = clamp((k - 20) / 50); else if (k > 5) this.ev.push(['step', clamp(k / 22)]); } }
    this.x = x; this.z = z;
  }
  climb(h, gas, R) {
    const W = this.world, K = this.size, { nx, nz } = this; this.up = gas > .1 ? max(20, this.up - 5 * h) : this.up - 26 * h; const side = -this.st * 13; let x = this.x + (-nx * 9 - nz * -side * -1) * h, z = this.z + (-nz * 9 + nx * -side) * h; this.a += wrap(atan2(nz, -nx) - this.a) * (1 - exp(-12 * h)); this.td = this.a;
    const u = this.feel(x, z, R); if (u) { for (let n = 0; n < 9 && W.wallAt(x - u[0] * (R - .02), z - u[1] * (R - .02), this.y); n++) { x += u[0] * .06; z += u[1] * .06; } const a = lerp(nx, u[0], .15), b = lerp(nz, u[1], .15), l = hypot(a, b) || 1; this.nx = a / l; this.nz = b / l; }
    this.y += this.up * h; this.vy = this.up; this.vx = this.vz = 0; this.x = x; this.z = z;
    if (this.up < 2) { this.mode = 'air'; this.a = this.td = atan2(-nz, nx); this.v = 5; } else if (!u && !W.wallAt(x - nx * (R + .5), z - nz * (R + .5), this.y)) { this.mode = 'air'; this.v = clamp(this.up * .9, 15, 45); this.vy = 7; this.a = this.td = atan2(nz, -nx); this.ev.push(['leap', .12]); }      // over the edge, onto the roof
  }
  /** Cars fly out of the way, signs fall, trunks and lamps are passed on the nearer side. */
  shove(x, z, fx, fz, o) {
    const W = this.world, K = this.size, R = .50 * K, T = o.traffic, F = W.furniture, sp = abs(this.v), cx = () => x + fx * .5 * K, cz = () => z + fz * .5 * K;
    const box = (bx, bz, ba, hl, hw, kick) => { const X = cx() - bx, Z = cz() - bz, C = cos(ba), S = sin(ba), u = X * C - Z * S, v = X * S + Z * C, pu = hl + R - abs(u), pv = hw + R - abs(v); if (pu <= 0 || pv <= 0) return; if (sp > 8) { const s = sign((bx - x) * -fz + (bz - z) * fx) || 1, f = min(sp, 48) * .8, e = 5 + min(sp, 60) * .12; kick(fx * f - fz * s * e, fz * f + fx * s * e, sp); this.v *= .975; this.ev.push(['ram', clamp(.3 + sp / 60)]); return; } if (pu < pv) { const g = sign(u) * pu; x += C * g; z -= S * g; } else { const g = sign(v) * pv; x += S * g; z += C * g; } this.v *= .8; };
    const r = () => (Math.random() - .5) * 5; if (T) { for (const j of T.parked.near(x, z, 4.5, this.tmp ||= [])) { const p = T.parked.get(j, this.one ||= {}); if (abs(p.y - this.y) < 3.5) box(p.x, p.z, p.heading, p.halfL, p.halfW, (a, b, v) => T.parked.push(j, a, b, r(), 4 + min(v, 70) * .16)); } T.cars.forEach((p, j) => { if (p.on && abs(p.x - x) < 8 && abs(p.z - z) < 8 && abs(p.y - this.y) < 3.5) box(p.x, p.z, p.heading, p.halfL, p.halfW, (a, b, v) => T.push(j, a, b, r(), 4 + min(v, 70) * .16)); }); }
    const q = o.car; if (q) box(q.x, q.z, q.a, q.hl, q.hw, (a, b) => { q.vx += a * .5; q.vz += b * .5; });
    if (F) for (const j of F.near(x, z)) { const p = F.colliders[j]; if (p.gone) continue; const X = x - p.x, Z = z - p.z, side = X * -fz + Z * fx, long = X * fx + Z * fz, r = p.r + .30 * K; if (abs(side) > r || abs(long) > .95 * K) continue; if (p.light) { if (sp > 3) { F.knock(p.i, this.vx * .5, this.vz * .5); p.gone = true; this.ev.push(['light', .5]); } continue; } const g = (sign(side) || 1) * (r - abs(side)); x += -fz * g; z += fx * g; this.v *= .98; }
    return [x, z];
  }

  /** Puts the visible bike where the numbers are. */
  show(dt, gas = 0) {
    const { root, body, fork } = this, K = this.size, sp = abs(this.v), wall = this.mode === 'wall', v = wall ? this.up : this.v;
    const lift = this.mode === 'ground' && this.on ? clamp(this.ac * .0062, -.05, .30) * (1 - smooth(25, 75, sp)) : 0; this.wh = damp(this.wh, lift, 7, dt); const pitch = wall ? PI / 2 : this.mode === 'air' ? clamp(atan2(this.vy, max(sp, 9)) * .55, -.55, .6) : clamp(this.gf, -.9, .9); this.pitch = damp(this.pitch, pitch, wall ? 15 : 11, dt);
    this.lean = damp(this.lean, wall ? -this.st * .35 : this.on || sp > 1 ? -clamp(Math.atan(this.w * this.v / 23), -1.0, 1.0) : -.16, this.on ? 9 : 5, dt); this.turn = damp(this.turn, this.st * lerp(.5, .05, smooth(0, 22, sp)), 14, dt);
    const s = min(dt, .03); this.dv += (-260 * this.dip - 21 * this.dv) * s; this.dip = clamp(this.dip + this.dv * s, -.05, .12); const f = exp(-13 * dt); this.ox *= f; this.oy *= f; this.oz *= f; this.rot += v / FR * dt;
    // ---- the feet: they turn the cranks while there is gas, rest level when it rolls or boosts; out of the saddle for a sprint and in the air
    const spin = this.on && gas > .1 && !this.fast && this.mode !== 'air' ? min(5 + .38 * sp, 17) : 0; this.cad = damp(this.cad, spin, spin ? 6 : 9, dt); if (this.cad < 4 && !spin) { this.cad = 0; const r = Math.round(this.crank / PI) * PI; this.crank = damp(this.crank, r, 7, dt); } else this.crank += this.cad * dt; this.cr.rotation.z = -this.crank;
    this.tall = damp(this.tall, !this.on ? 0 : this.mode === 'air' ? 1 : this.mode === 'ground' && !this.fast ? smooth(10, 24, this.ac) * (1 - smooth(12, 26, sp)) : 0, 6, dt); this.sway = sin(this.crank) * .075 * this.tall * min(1, this.cad / 5);
    const up = smooth(.8, 1.45, this.pitch), c = cos(this.a), n = -sin(this.a); root.scale.setScalar(K); root.position.set(this.x + this.ox + c * .30 * K * up, this.y + this.oy + .50 * K * sin(max(0, this.wh)) + .60 * K * up, this.z + this.oz + n * .30 * K * up); root.rotation.set(this.lean + this.sway, this.a, this.pitch + this.wh); body.position.y = -this.dip * .2; fork.rotation.y = this.turn; this.wf.rotation.set(0, this.turn * .92, -this.rot); this.wr.rotation.z = -this.rot * FR / RR; this.stand.visible = !this.on && sp < .3;
    const b = this.boost * (.9 + .1 * sin(U.uTime.value * 60)); this.glow.value = damp(this.glow.value, this.on ? 1.5 + 2.2 * this.boost : 1, 6, dt); for (const o of this.jets) { const j = this.on ? .10 * gas + b : 0; o.visible = j > .03; o.scale.set(.024 * (.8 + .5 * j), .10 + 1.25 * j, .024 * (.8 + .5 * j)); o.material.uniforms.uP.value = min(1, j * 1.6); }
    root.updateMatrixWorld(true); V.set(-.60, .510, -.076).applyMatrix4(body.matrixWorld); V2.set(-.60, .510, .076).applyMatrix4(body.matrixWorld); this.trail(dt, V, V2, this.on ? smooth(18, 60, hypot(sp, this.vy)) * (.45 + .55 * this.boost) : 0, this.vx, this.vy, this.vz);
  }
  /** Where the ankle on this side is, s = 1 right, -1 left. */
  ankle(s) { const c = this.crank; return [CRANK[0] + s * CRANK[2] * cos(c) - .070, CRANK[1] - s * CRANK[2] * sin(c) + .112, s * .115]; }
  /** d = metres from the camera. */
  far(d) { this.root.visible = d < 260; for (const o of this.solid) o.castShadow = d < 110; }
}
