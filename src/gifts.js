// What the later characters can do. Each one is an object with the same few handles: toggle = Q, click = right mouse held, tick = one step while it carries the hero (mode 'gift'),
// wall and land = what happens there, pose = how the body stands, draw = once a frame. on: switched on with Q, air: off the ground.
import * as THREE from 'three';
import { U, clamp, lerp, smooth, damp } from './common.js';
import { roll, slice, horse, rock, HOOF, cog, pointer, dial, stilt, popper, plane, page, claw } from './bodies.js';

const { sin, cos, hypot, abs, min, max, exp, sqrt, PI, sign, random } = Math, TAU = PI * 2, wrap = a => a - TAU * Math.round(a / TAU), j = () => random() - .5;
const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), D = new THREE.Vector3(), Q = new THREE.Quaternion(), R = new THREE.Euler(), m4 = new THREE.Matrix4(), m5 = new THREE.Matrix4();

class Gift {
  constructor(scene) { this.scene = scene; this.keep = .94; this.hum = 0; this.reset(); }
  reset() { this.on = this.air = false; this.up = this.skew = this.lean = this.slope = this.wait = 0; this.arm = 9; }
  /** Q while standing, running or falling. */
  toggle(h) { if (this.on) { this.stop(h); return; } this.on = true; this.air = h.mode !== 'ground'; if (h.mode !== 'gift') h.mode = 'gift'; h.big = false; h.hold = h.charge = 0; h.rollT = 9; h.landT = 0; this.start(h); }
  start() {} stop(h) { this.on = false; if (h.mode === 'gift') { h.mode = this.air ? 'air' : 'ground'; h.big = this.air; h.ax = h.az = 0; } this.air = false; }
  /** hands: cars hang on him and have to be drawn every frame; crowd: he needs full streets. */
  get hauls() { return false; } get crowd() { return false; }
  off(h) { if (this.on) this.stop(h); this.hide(); } ride(h) { this.off(h); } get large() { return true; } hide() {} wall() {} land() {} pose() { return 9; } draw() {} click() {}
  /** Turns the way he goes towards a, no faster than r. Gives back how much is left to turn. */
  steer(h, a, r, dt) { const v = h.speed, now = v > 1 ? Math.atan2(-h.vz, h.vx) : h.a, left = wrap(a - now), t = clamp(left * 5, -r, r), k = now + t * dt; h.vx = cos(k) * v; h.vz = -sin(k) * v; this.lean = damp(this.lean, t / r * smooth(2, 12, v), 7, dt); h.face(k, 10, dt); return left; }
  /** Where the camera looks: a point on a wall, a car or the ground, at most far away. */
  look(h, o, yaw, pitch, far, exact) { A.set(h.x + sin(yaw) * .42, h.y + h.up + 1.62 * (1 + (h.size - 1) * .8), h.z + cos(yaw) * .42); D.set(cos(yaw) * cos(pitch), sin(pitch), -sin(yaw) * cos(pitch)); const t = h.cast(o, A, D, 1.2, far), p = A.clone().addScaledVector(D, t.d); if (!exact) p.y = h.world.floorAt(p.x - D.x * .3, p.z - D.z * .3, p.y + .3); p.hit = t; p.miss = t.d >= far - .01; return p; }
}
/** How much lower the hips hang because the knees are bent, so that the feet still touch. */
const sag = (p, m) => { const a = m.hip - m.knee, b = m.knee - .1, d = (h, k, s) => (a * cos(h) + b * cos(h + k)) * cos(s); return a + b - max(d(p.hL, p.kL, p.sL), d(p.hR, p.kR, p.sR)); };

// ================================================================ the Spring spirit: a wave of hot water to ride on, jets of steam, geysers
const ROWS = 40, COLS = 13, STEP = .32, NOSE = 6, water = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: true, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { uL: U.uFogSky, uS: U.uFogSun, uSunDir: U.uSunDir, uTime: U.uTime, uNoise: U.uNoise, uNight: U.uNight },
  vertexShader: 'attribute vec3 aW; attribute vec2 aU; varying vec3 vP, vN, vW; varying vec2 vU; void main() { vP = position; vN = normal; vW = aW; vU = aU; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1. ); }',
  fragmentShader: /* glsl */`varying vec3 vP, vN, vW; varying vec2 vU; uniform vec3 uL, uS, uSunDir; uniform float uTime, uNight; uniform sampler2D uNoise;       // vW = foam, edge, height of the water; vU = metres across and along the stream
    void main() { vec3 v = normalize( cameraPosition - vP ), n = normalize( vN ); if ( dot( n, v ) < 0. ) n = - n; float p = length( cameraPosition - vP );
      float a = texture2D( uNoise, vU * vec2( .11, .030 ) + uTime * vec2( .02, .05 ) ).r, b = texture2D( uNoise, vU * vec2( .31, .075 ) + vec2( a * .12 - uTime * .03, uTime * .10 ) ).r, c = texture2D( uNoise, vU * vec2( .83, .26 ) + vec2( uTime * .05, b * .2 + uTime * .22 ) ).r; c = mix( .5, c, smoothstep( 26., 7., p ) );
      vec3 x = normalize( dFdx( vP ) + 1e-6 ), y = normalize( cross( n, x ) ); n = normalize( n + x * ( ( a - .5 ) * .9 + ( b - .5 ) * .7 + ( c - .5 ) * .35 ) + y * ( ( b - .5 ) * .6 + ( .5 - a ) * .5 ) );
      float f = .03 + .97 * pow( 1. - max( dot( n, v ), 0. ), 5. ), h = clamp( vW.z * 1.05 + ( a - .5 ) * .9 + ( b - .5 ) * .5, 0., 1. ); vec3 l = uL + uS * .45 + vec3( .006, .010, .010 ) * uNight, o = mix( vec3( .006, .070, .085 ), vec3( .10, .50, .46 ), h * h ) * l * 1.25;
      o += uL * f * .8 + uS * 2.2 * pow( max( dot( reflect( - v, n ), uSunDir ), 0. ), 60. ); float m = vW.x + ( b * .6 + c * .4 - .5 ) * 1.5, w = smoothstep( .38, .62, m ); o = mix( o, vec3( .90, .96, .97 ) * l * ( .62 + .55 * c ), w );
      float t = mix( mix( .55, .95, smoothstep( .02, .35, vW.z ) ), 1., max( w, f ) ) * smoothstep( .0, .16, vW.y + ( b * .6 + c * .4 - .5 ) * 1.1 * ( 1. - vW.y ) - .10 ); if ( t < .01 ) discard; gl_FragColor = vec4( o, t ); }` });
/** A sheet of water: n rows of m points, written by the processor every frame. */
function sheet(scene, n, m, closed = false) {
  const g = new THREE.BufferGeometry(), ix = []; for (const k of ['position', 'normal', 'aW']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * m * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aU', new THREE.BufferAttribute(new Float32Array(n * m * 2), 2).setUsage(THREE.DynamicDrawUsage)); for (let r = 0; r < n - 1; r++) for (let c = 0; c < m - (closed ? 0 : 1); c++) { const a = r * m + c, b = r * m + (c + 1) % m; ix.push(a, a + m, b, b, a + m, b + m); } g.setIndex(ix);
  const o = new THREE.Mesh(g, water()); o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = 8; o.visible = false; scene.add(o); o.put = (i, x, y, z, f, a, h, u, w) => { g.attributes.position.setXYZ(i, x, y, z); g.attributes.aW.setXYZ(i, f, a, h); g.attributes.aU.setXY(i, u, w); }; o.done = () => { g.attributes.position.needsUpdate = g.attributes.aW.needsUpdate = g.attributes.aU.needsUpdate = true; g.computeVertexNormals(); }; return o;
}
const RINGS = 12, SIDES = 11;

class Wave extends Gift {
  get aims() { return true; }
  constructor(scene) { super(scene); this.sea = sheet(scene, ROWS, COLS); this.columns = [0, 1, 2].map(() => sheet(scene, RINGS, SIDES, true)); }
  reset() { super.reset(); this.high = 0; this.steam = 1; this.path = []; this.spouts = []; this.foot = null; this.thrust = false; this.was = true; this.hit = 0; this.wet = 0; }
  get rides() { return true; }
  start(h) { this.was = true; h.ev.push(['splash', .7]); }
  stop(h) { super.stop(h); h.ev.push(['splash', .35]); }
  tick(dt, h, i, dx, dz, want, o) {
    const v = h.speed, top = i.run ? 33 : 21, a = want ? Math.atan2(-dz, dx) : h.a, press = i.jump && !this.was; this.was = i.jump;
    const left = this.steer(h, a, (this.air ? 1.5 : lerp(5, 2.3, smooth(4, 28, v))) * (want ? 1 : 0) + 1e-3, dt), turn = abs(left) > 2.1 && v > 6;      // the other way: brakes first, then turns on the spot
    const to = turn ? 3 : want * top, k = to > v ? (this.air ? 7 : 17) : turn ? 34 : want ? 6 : 8, n = v + clamp(to - v, -k * dt, k * dt); if (v > .2) { h.vx *= n / v; h.vz *= n / v; } else if (want) { h.vx = cos(h.a) * n; h.vz = -sin(h.a) * n; h.face(a, 9, dt); } else h.vx = h.vz = 0;
    if (!this.air) {
      this.steam = min(1, this.steam + dt / .5); h.vy = 0; if (press) { this.air = true; h.vy = 13; this.foot = { x: h.x, y: h.y, z: h.z, t: 0 }; h.ev.push(['geyser', .6]); }
      if ((this.hit -= dt) < 0 && v > 7) { this.hit = .1; o.people?.blast(h.x + cos(h.a) * .8, h.y, h.z - sin(h.a) * .8, 1.7, 7, null, h.vx * .55, h.vz * .55); }
    } else {
      this.thrust = i.jump && this.steam > 0; if (this.thrust) { this.steam = max(0, this.steam - dt / 1.35); h.vy += (19 - h.vy) * (1 - exp(-3.2 * dt)); if (press && !this.foot) { this.foot = { x: h.x, y: h.world.floorAt(h.x, h.z, h.y), z: h.z, t: 0 }; h.ev.push(['geyser', .5]); } } else { h.vy -= (i.jump && h.vy < 0 ? 11 : 23) * dt; if (i.jump) h.vy = max(h.vy, -13); this.foot = null; }      // Space held: steam, and a softer fall when it is used up
    }
  }
  /** Against a house the wave breaks. */
  wall(h, vn) { if (vn < -6) { this.wet = clamp(-vn / 26); h.ev.push(['splash', clamp(-vn / 24)]); } }
  land(h, v, o) { this.thrust = false; this.foot = null; const k = clamp((v - 6) / 34); h.ev.push(['splash', .3 + .7 * k]); h.dv += min(7, v * .28); if (v > 13) { o.people?.blast(h.x, h.y, h.z, 3 + 6 * k, 7 + 8 * k); this.wet = .35 + .65 * k; } }
  /** A geyser under whatever he looks at; held down, one after the other. */
  click(h, o, yaw, pitch) { if (this.wait > 0 || h.mode === 'sit') return; this.wait = this.rest = .72; this.arm = 0; const p = this.look(h, o, yaw, pitch, 110); if (p.hit.d >= 110) { this.wait = .2; return; } if (this.spouts.length > 1) this.spouts.shift(); this.spouts.push({ x: p.x, y: p.y, z: p.z, t: -.24, k: 1 }); }
  pose(h, q, t) {      // sideways on the board that is not there, arms out
    const v = h.speed, e = smooth(3, 22, v), w = sin(t * 2.3) * .05, b = this.lean; if (this.air) { const u = this.thrust ? 1 : 0; Object.assign(q, { hold: 0, lean: -.10 - .12 * u, head: .10, hL: lerp(.95, .30, u), kL: lerp(-1.25, -.55, u), hR: lerp(.55, .05, u), kR: lerp(-1.35, -.50, u), sL: .22, sR: .20, fL: lerp(-.2, -.7, u), fR: lerp(-.3, -.8, u), aL: .35 - .5 * u, aR: .30 - .5 * u, oL: 1.25 - .65 * u + w, oR: 1.20 - .6 * u - w, eL: .45, eR: .55, twist: -.25 }); this.turned = .75; }
    else { Object.assign(q, { hold: 0, lean: -.20 - .26 * e, head: .16 + .1 * e, hL: .66 + .16 * e, kL: -1.0 - .22 * e, hR: .60 + .16 * e, kR: -1.02 - .22 * e, sL: .36, sR: .40, fL: .30, fR: .30, aL: .28 + .30 * b + w, aR: .12 - .35 * b - w, oL: 1.15 + .25 * b, oR: 1.05 - .25 * b, eL: .40, eR: .62, twist: -.30 - .15 * e, pitch: .42 * b }); q.gaze = 0; this.turned = 1.12; }
    q.tip = 0; return 9;
  }
  /** The hand goes up with the geyser. */
  hands(h, set) { if (this.arm > .7) return; const t = this.arm, e = smooth(0, .12, t) * smooth(.7, .38, t), u = smooth(.10, .30, t); set('aR', lerp(.35, 2.75, u), e); set('eR', lerp(1.3, .12, u), e); set('oR', .10, e); set('twist', lerp(-.25, .30, u), e); }
  draw(dt, h, o, M) {
    const on = this.on && h.mode === 'gift', v = h.speed, W = h.world; this.wait -= dt; this.arm += dt; this.high = damp(this.high, on && !this.air ? lerp(.50, .92, smooth(2, 24, v)) : 0, on ? 6 : 9, dt); this.skew = damp(this.skew, on ? this.turned || 0 : 0, 8, dt); this.up = on ? this.high * .88 - sag(h.p, h.m) * h.size * (1 - h.p.hold) : damp(this.up, 0, 14, dt); this.hum = on ? .16 + .34 * smooth(2, 30, v) + (this.thrust ? .4 : 0) : 0; this.wet = max(0, this.wet - dt * 1.6);
    const P = this.path; this.run = (this.run || 0) + v * dt; for (const s of P) s.t += dt; while (P.length && P.at(-1).t > 1.5) P.pop(); const c = cos(h.a), s = -sin(h.a), go = on && !this.air; if (go && (!P[0] || hypot(P[0].x - h.x, P[0].z - h.z) > STEP)) { P.unshift({ x: h.x, y: h.y, z: h.z, c, s, t: 0, k: 0, l: this.run }); if (P.length > ROWS) P.pop(); } if (go && P[0]) P[0].k = this.high;
    if (go || !this.last) this.last = { x: h.x, y: h.y, z: h.z, c, s, l: this.run }; const sea = this.sea; sea.visible = this.high > .02 || P.length > 1; if (sea.visible) this.flood(this.last, v, W);
    if (M) this.spray(dt, h, c, s, v, go, M); this.erupt(dt, h, o, M);
  }
  /** The wave: steep in front, a rounded back he stands on, then a wake along the way he came. */
  flood(h, v, W) {
    const { c, s } = h, { sea, path: P, high: H } = this, t = U.uTime.value, calm = 1 - smooth(2, 9, v), b = this.lean; let n = 0, far = P[0] ? hypot(P[0].x - h.x, P[0].z - h.z) : 0, end = P.at(-1) || { x: h.x, y: h.y, z: h.z, c, s, t: 0, k: H, l: h.l };
    for (let r = 0; r < ROWS; r++) {
      let x, y, z, C1, S1, d, k, age = 0, l; if (r < NOSE) { d = 1.5 * (1 - r / NOSE); x = h.x + c * d; z = h.z + s * d; y = d > .1 ? min(W.floorAt(x, z, h.y + .5), h.y + .35) : h.y; if (y < h.y - .6) y = h.y - .6; C1 = c; S1 = s; k = H; l = h.l + d; } else { const q = P[r - NOSE]; if (q) { ({ x, y, z, c: C1, s: S1, k, l, t: age } = q); d = -far - (r - NOSE) * STEP; } else { const e = (r - NOSE - P.length + 1) * STEP * (calm > .5 ? .5 : .3); x = end.x - end.c * e; z = end.z - end.s * e; y = end.y; C1 = end.c; S1 = end.s; k = P.length ? end.k : H; d = -far - P.length * STEP - e; age = end.t; l = end.l - e; } }
      const f = d > 0 ? smooth(1.5, .15, d) ** .75 : lerp(exp(d / 3.6) * smooth(1.45, .35, age), smooth(-1.5, -.15, d), calm), tail = smooth(-.6, -6, d), bow = (1 - calm) * exp(-(((d - .55) / .75) ** 2)) * (d < 1.45 ? 1 : 0), w = lerp(d > 0 ? lerp(.70, 1.15, f) : 1.15, 2.1, tail) * (.55 + .45 * min(1, k * 1.4)) * (1 + .22 * bow);
      for (let m = 0; m < COLS; m++) { const u = m / (COLS - 1) * 2 - 1, e = abs(u), hump = (1 - u * u) ** 1.25, wake = .55 * hump * .5 + .62 * exp(-(((e - .66) / .20) ** 2)), q = lerp(hump, wake, tail), rip = .06 * sin(l * 2.3 + u * 2 + t * 3) + .045 * sin(l * 5.1 - t * 6 + u * 5), wing = bow * .62 * exp(-(((e - .74) / .17) ** 2)) * (1 + 1.1 * b * u) * (.85 + .25 * sin(l * 3.7 + u * 9 - t * 11)), y1 = k * (f * (q * (1 + .45 * b * u) + rip * (1 - e)) + wing); const over = d > .2 ? .30 * q * smooth(1.5, .6, d) * k : 0;
        sea.put(n++, x + C1 * over - S1 * u * w, y + y1 + .012, z + S1 * over + C1 * u * w, clamp(.06 + .55 * smooth(.7, 1.5, d) + .95 * bow * smooth(.42, .72, e) + .40 * smooth(.66, 1, e) + .30 * tail * smooth(.35, .7, e) + .25 * smooth(.4, 1.3, age) + .30 * abs(b) * smooth(0, 1, b * -u) - .10 * hump), clamp(f * 2.6) * smooth(1.0, .70, e) * smooth(.02, .2, k), y1, u * w, l); }
    }
    sea.done();
  }
  spray(dt, h, c, s, v, go, M) {
    this.debt = (this.debt || 0) + dt * (go ? 8 + v * 2.6 + 40 * abs(this.lean) * smooth(8, 20, v) : this.thrust ? 75 : 0); const r = -s, q = c; while (this.debt > 1) { this.debt--; if (go) { const e = abs(this.lean) > .25 && random() < .7 ? sign(this.lean) : random() < .5 ? 1 : -1, w = .9 + .25 * random(), f = 1.1 * random() - .1, u = .6 + v * .10; M.puff(h.x + c * f - s * e * w, h.y + this.high * .6 + .2, h.z + s * f + c * e * w, h.vx * .7 - s * e * u * (.4 + random()) + j(), 1.5 + v * .16 * random(), h.vz * .7 + c * e * u * (.4 + random()) + j(), .06, .10 + .10 * random(), .7, .85, 4, h.y - .3); } else if (this.thrust) { const a = random() * TAU, n = cos(a), m = sin(a); M.puff(h.x + n * .5, h.y + this.up - .1 - random(), h.z + m * .5, h.vx * .5 + n * 3, h.vy * .2 - 2, h.vz * .5 + m * 3, .35, 1.9, .9, .20, 0, h.y - 9); } else M.puff(h.x + j() * .6, h.y + .3, h.z + j() * .6, h.nx * 2.5 + j(), 3 - 3 * random(), h.nz * 2.5 + j(), .10, .26, .8, .8, 4, h.y - 9); }
    if (this.on && (this.mist = (this.mist || 0) - dt) < 0) { this.mist = .16; M.puff(h.x + j() * .5, h.y + this.up + 1.3, h.z + j() * .5, h.vx * .6, .9, h.vz * .6, .2, .9, .9, .05, 0, h.y); }
    if (this.wet > .05) { const k = this.wet; this.wet = 0; for (let i = 0; i < 40 * k; i++) { const a = random() * TAU, u = 4 + 7 * k; M.puff(h.x + cos(a) * .8, h.y + .2, h.z + sin(a) * .8, cos(a) * u, 2 + 7 * k * random(), sin(a) * u, .10, i % 4 ? .22 : 1.3, .9, i % 4 ? .8 : .22, i % 4 ? 4 : 0, h.y); } }
  }
  /** Columns of water: one under his feet while the steam lifts him, two for the geysers. */
  erupt(dt, h, o, M) {
    const f = this.foot, [c0, ...rest] = this.columns; if (f) { f.t += dt; const e = 1 - exp(-1.6 * dt); f.x += (h.x - f.x) * e; f.z += (h.z - f.z) * e; f.y = h.world.floorAt(f.x, f.z, h.y); } const tall = f ? h.y + this.up + .1 - f.y : 0; c0.visible = !!f && tall > .3 && tall < 34; if (c0.visible) this.column(c0, f.x, f.y, f.z, h.x, h.y + this.up + .12, h.z, .44, min(1, f.t * 9));
    for (const g of this.spouts) { const was = g.t; g.t += dt; if (g.t < 0) { if (M) M.puff(g.x + j() * 1.2, g.y + .1, g.z + j() * 1.2, j(), 1.5, j(), .2, .8, .5, .35, 2, g.y); continue; } if (was < 0) { h.shock(.5, o, { x: g.x, y: g.y, z: g.z }); h.ev.push(['geyser', 1, 0, 0, [g.x, g.y, g.z]]); } g.h = 11 * (1 - (1 - min(1, g.t / .30)) ** 3) * (1 - smooth(.55, 1.25, g.t)); if (M) for (let n = 0; n < (g.t < .7 ? 3 : 1); n++) { const a = random() * TAU, u = 1 + 3.5 * random(), low = random() < .35; M.puff(g.x + cos(a) * .4, g.y + (low ? .3 : g.h * (.75 + .3 * random())), g.z + sin(a) * .4, cos(a) * u * (low ? 1.8 : 1), low ? 2 : 1.5, sin(a) * u * (low ? 1.8 : 1), .5, low ? 1.6 : 2.6, 1.1, low ? .34 : .26, random() < .5 ? 0 : 2, g.y); } }
    this.spouts = this.spouts.filter(g => g.t < 1.25); rest.forEach((c, n) => { const g = this.spouts[n]; c.visible = !!g && g.t > 0 && g.h > .1; if (c.visible) this.column(c, g.x, g.y, g.z, g.x, g.y + g.h, g.z, .78, smooth(1.25, .95, g.t)); });
  }
  column(o, x0, y0, z0, x1, y1, z1, r, a) {
    const t = U.uTime.value; let n = 0; for (let i = 0; i < RINGS; i++) { const last = i === RINGS - 1, f = min(1, i / (RINGS - 2)), e = f * f, x = lerp(x0, x1, e), z = lerp(z0, z1, e), y = lerp(y0, y1, f) + (last ? .16 : 0), w = r * (1 + 1.3 * smooth(.16, 0, f) - .22 * f) * (last ? .15 : 1) * (.9 + .12 * sin(f * 17 - t * 24)); for (let k = 0; k < SIDES; k++) { const q = k / SIDES * TAU + f * 1.5, b = w * (1 + .16 * sin(q * 3 + t * 19 - f * 22)); o.put(n++, x + cos(q) * b, y + .10 * sin(q * 2 + t * 15) * e, z + sin(q) * b, clamp(.12 + .60 * smooth(.14, 0, f) + .45 * smooth(.80, 1, f) + .18 * sin(q * 2 - f * 9 + t * 21)), a, .55 + .3 * f, q * .5, y * .45 - t * 9); } } o.done();
  }
  hide() { this.sea.visible = false; for (const c of this.columns) c.visible = false; this.reset(); }
}

/** Things on their way through the air to where he looked. hit(at, k) when they arrive. */
class Throw {
  constructor(scene, mat, geo, n, scale = 1) { this.list = []; this.mesh = Array.from({ length: n }, () => { const o = new THREE.Mesh(geo, mat); o.castShadow = true; o.frustumCulled = false; o.visible = false; o.scale.setScalar(scale); scene.add(o); return o; }); }
  send(from, to, speed, k, up) { if (this.list.length >= this.mesh.length) this.list.shift(); this.list.push({ from: from.clone(), to: to.clone(), t: 0, T: max(.08, from.distanceTo(to) / speed), k, up, a: Math.atan2(-(to.z - from.z), to.x - from.x), s: random() < .5 ? 1 : -1 }); }
  step(dt, hit, trail) { this.list = this.list.filter(s => { s.t += dt * (s.rate ?? 1); const f = min(1, s.t / s.T); s.at = A.copy(s.from).lerp(s.to, f).toArray(); s.at[1] += sin(f * PI) * s.up; trail?.(s); if (f >= 1) hit(s.to, s.k, s); return f < 1; }); this.mesh.forEach((o, i) => { const s = this.list[i]; if (o.visible = !!s) { o.position.set(...s.at); o.rotation.set(s.s * .5, s.a, -s.t * 15, 'YXZ'); } }); }
  hide() { this.list = []; for (const o of this.mesh) o.visible = false; }
}

// ================================================================ the Printen giant: rolls up into a wheel, throws Printen, loses crumbs
class Roll extends Gift {
  get aims() { return true; }
  constructor(scene, mat) { super(scene); this.stride = 1.45; this.keep = .97; this.wheel = new THREE.Mesh(roll(), mat); this.wheel.castShadow = true; this.wheel.frustumCulled = false; this.wheel.visible = false; this.wheel.rotation.order = 'YXZ'; scene.add(this.wheel); this.bits = new Throw(scene, mat, slice(), 4, 1.15); }
  reset() { super.reset(); this.k = this.spin = this.flat = this.fv = this.hit = 0; this.was = true; this.side = 1; }
  get rides() { return true; } get r() { return 1.02 * 1.5; }
  start(h) { this.was = true; this.fv = 3; h.ev.push(['crunch', .6]); }
  stop(h) { const v = h.speed; super.stop(h); if (v > 7.2 && h.mode === 'ground') { h.vx *= 7.2 / v; h.vz *= 7.2 / v; } h.ev.push(['crunch', .5]); }
  tick(dt, h, i, dx, dz, want, o) {
    const v = h.speed, top = i.run ? 40 : 25, a = want ? Math.atan2(-dz, dx) : h.a, press = i.jump && !this.was; this.was = i.jump;
    const left = this.steer(h, a, (this.air ? .8 : lerp(4.2, 1.7, smooth(4, 34, v))) * (want ? 1 : 0) + 1e-3, dt), turn = abs(left) > 2.1 && v > 5, to = turn ? 2 : want * top, k = to > v ? (this.air ? 4 : lerp(19, 9, smooth(10, 36, v))) : turn ? 30 : want ? 5 : 5.5, n = v + clamp(to - v, -k * dt, k * dt); if (v > .2) { h.vx *= n / v; h.vz *= n / v; } else if (want) { h.vx = cos(h.a) * n; h.vz = -sin(h.a) * n; h.face(a, 7, dt); } else h.vx = h.vz = 0;
    if (!this.air) { h.vy = 0; if (press) { this.air = true; h.vy = 13.5; this.fv += 3; h.ev.push(['hop', .7]); } if ((this.hit -= dt) < 0 && v > 6) { this.hit = .1; o.people?.blast(h.x + cos(h.a) * 1.2, h.y, h.z - sin(h.a) * 1.2, 2.0, 9, null, h.vx * .6, h.vz * .6); } } else h.vy -= 25 * dt;
  }
  /** With a little speed the wheel rolls up the house and on over the roof. Otherwise it stops there and crumbles. */
  wall(h, vn, ux, uz) { if (vn < -7 && h.world.wallAt(h.x - ux * (h.R + .3), h.z - uz * (h.R + .3), h.y + 1) && !h.world.roomAt?.(h.x, h.z, h.y)) { h.mode = 'climb'; h.climbT = 0; h.dash = max(17, -vn); h.keep = 1.2; h.vy = max(h.vy, 11); h.ev.push(['crunch', .8]); h.ev.push(['cling', .25]); this.crumbs = 22; } else if (vn < -3) { this.fv += 4; this.crumbs = 10; h.ev.push(['crunch', clamp(-vn / 14)]); } }
  land(h, v, o) { this.fv -= min(8, v * .35); if (v > 9) { this.crumbs = 6 + v; h.ev.push(['crunch', clamp(v / 24)]); } if (v > 15) h.shock(clamp((v - 9) / 46) * .8, o); if (v > 7) { h.vy = min(11, v * .42); this.air = true; } }
  click(h, o, yaw, pitch) { if (this.wait > 0 || h.mode === 'climb' || h.mode === 'sit' || h.landT > 0) return; this.wait = .46; this.arm = 0; this.aim = [o, yaw, pitch]; this.side = -this.side; }
  /** Over the shoulder and away. */
  hands(h, set) { if (this.arm > .5 || this.k > .5) return; const t = this.arm, e = smooth(0, .06, t) * smooth(.5, .28, t), u = smooth(.07, .20, t), S = this.side > 0 ? 'R' : 'L'; set('a' + S, lerp(2.9, .75, u), e); set('e' + S, lerp(1.25, .10, u), e); set('o' + S, .12, e); set('twist', this.side * lerp(-.55, .55, u), e); }
  pose(h, q, t) { Object.assign(q, { hold: 0, lean: -1.05, head: -.5, aL: 1.0, aR: 1.0, eL: 1.3, eR: 1.3, hL: 1.9, hR: 1.8, kL: -2.1, kR: -2.1 }); return 14; }
  draw(dt, h, o, M) {
    const up = this.on && h.mode === 'climb', on = up || this.on && h.mode === 'gift', W = this.wheel, v = up ? h.vy : h.speed; this.off1 = damp(this.off1 || 0, up ? this.r - h.R : 0, up ? 16 : 9, dt); if (up) { this.nx = h.nx; this.nz = h.nz; } this.wait -= dt; this.k = damp(this.k, on ? 1 : 0, on ? 15 : 13, dt); this.arm += dt; this.hum = on && !this.air ? .30 * smooth(2, 30, v) : 0;
    if (this.aim && this.arm > .13) { const [q, yaw, pitch] = this.aim; this.aim = null; const p = this.look(h, q, yaw, pitch, 130, true); if (this.k > .5) B.set(h.x, h.y + 2.6, h.z); else h.m.B['fore' + (this.side > 0 ? 'R' : 'L')].localToWorld(B.set(.1, -.35, 0)); this.bits.send(B, p, 62, .44, p.miss ? 0 : B.distanceTo(p) * .04); this.bits.list.at(-1).miss = p.miss; h.ev.push(['throw', 1]); }
    this.bits.step(dt, (p, k, s) => { if (!s.miss) h.shock(k, o, p); h.ev.push(['crunch', .9, 0, 0, p.toArray()]); if (M) for (let n = 0; n < 26; n++) M.puff(p.x + j() * .5, p.y + .3, p.z + j() * .5, j() * 11, 2 + 8 * random(), j() * 11, .07, .09 + .10 * random(), 1.1, 1, 5, p.y); }, s => { if (M && random() < .5) M.puff(...s.at, j(), 0, j(), .05, .07, .6, .9, 5, s.at[1] - 9); });
    for (let n = 0; n < 3; n++) { const q = dt / 3; this.fv += (-this.flat * 240 - this.fv * 13) * q; this.flat += this.fv * q; } this.flat = clamp(this.flat, -.35, .3);
    if (this.crumbs && M) { for (let n = 0; n < this.crumbs; n++) { const a = random() * TAU; M.puff(h.x + cos(a) * .8, h.y + .3 + 1.6 * random(), h.z + sin(a) * .8, cos(a) * 5 * random() + h.vx * .3, 2 + 5 * random(), sin(a) * 5 * random() + h.vz * .3, .07, .08 + .10 * random(), 1.1, 1, 5, h.y); } } this.crumbs = 0; if (on && M && v > 12 && random() < dt * 16) M.puff(h.x + j(), h.y + .2, h.z + j(), h.vx * .5 + j() * 2, 2 + 3 * random(), h.vz * .5 + j() * 2, .06, .10, .9, 1, 5, h.y);
    W.visible = this.k > .03; if (!W.visible) return; const r = this.r, c = this.k, s = 1 + this.flat; h.m.root.scale.multiplyScalar(max(.001, 1 - c * 1.05)); this.spin -= v / r * dt; W.scale.set(r / 1.02 * c * (1 - this.flat * .4), r / 1.02 * c * s, 1.35 * c); W.position.set(h.x + (this.nx || 0) * this.off1, h.y + h.yo + r * s * c, h.z + (this.nz || 0) * this.off1); R.set(-this.lean * .42, h.a, 0, 'YXZ'); W.quaternion.setFromEuler(R).multiply(Q.setFromAxisAngle(ZED, this.spin));
  }
  hide() { this.wheel.visible = false; this.bits.hide(); this.reset(); }
}
const ZED = new THREE.Vector3(0, 0, 1);

// ================================================================ the Bronze emperor: slow and heavy, a blow that runs down the street, a ghost horse
const SAD = [-.03, 1.55], BIG = 1.30, M4 = () => new THREE.Matrix4(), ghost = B => new THREE.ShaderMaterial({ transparent: true, depthWrite: true, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { uB: { value: B }, uK: { value: 0 }, uGo: { value: 0 }, uL: U.uFogSky, uS: U.uFogSun, uTime: U.uTime, uNoise: U.uNoise, uNight: U.uNight },
  vertexShader: /* glsl */`attribute vec3 aC, aK; attribute vec4 skinIndex, skinWeight; uniform mat4 uB[ 16 ]; uniform float uTime, uGo; varying vec3 vP, vN, vC, vK, vO;
    void main() { vC = aC; vK = aK; vO = position; vec3 p = position; float w = aK.z > 1.5 ? aK.x : 0.; w *= w; mat4 m = uB[ int( skinIndex.x + .5 ) ] * skinWeight.x + uB[ int( skinIndex.y + .5 ) ] * skinWeight.y; vec4 q = m * vec4( p, 1. );
      float a = uTime * mix( 3., 11., uGo ) + position.y * 5. - position.x * 4.; q.xyz += w * vec3( - .18 * uGo, .06 * sin( a ) + .16 * uGo, .09 * sin( a * .8 + position.z * 9. ) );
      vec4 g = modelMatrix * vec4( q.xyz, 1. ); vP = g.xyz; vN = mat3( modelMatrix ) * mat3( m ) * normal; gl_Position = projectionMatrix * viewMatrix * g; }`,
  fragmentShader: /* glsl */`varying vec3 vP, vN, vC, vK, vO; uniform vec3 uL, uS; uniform float uTime, uNight, uK, uGo; uniform sampler2D uNoise;
    void main() { vec3 v = normalize( cameraPosition - vP ), n = normalize( vN ); float d = abs( dot( n, v ) ), f = pow( 1. - d, 1.6 ), trim = step( .01, vC.r + vC.g );
      float a = texture2D( uNoise, vec2( vO.x * .22 + uTime * .05, vO.y * .16 - uTime * .07 + vO.z * .1 ) ).r, b = texture2D( uNoise, vec2( vO.x * .61 + a * .2 + uTime * .11, vO.y * .45 - uTime * .16 ) ).r, s = a * .6 + b * .4;
      vec3 l = uL + uS * .5, o = mix( vec3( .020, .150, .120 ), vec3( .16, .56, .44 ), smoothstep( .38, .66, s ) ) * l * 1.35; o += vec3( .42, 1., .78 ) * f * ( l * 1.15 + vec3( .030, .045, .038 ) * uNight ); o += vec3( .10, .32, .24 ) * pow( smoothstep( .50, .72, b ), 2. ) * l;
      vec3 g = vC * ( l * ( .35 + .75 * d + .5 * f ) + vec3( .9, .8, .6 ) * vK.y * mix( .9, .05, uNight ) ); o = mix( o, g, trim );
      float low = smoothstep( .02, .55, vO.y + ( s - .5 ) * .9 ), t = mix( .66, .98, f ) * mix( .72, 1., low ); if ( vK.z > 1.5 ) t *= smoothstep( 1.04, .45, vK.x + ( b - .5 ) * .9 ); t = mix( t, .96, trim ); t *= smoothstep( 0., .25, uK * 1.25 - ( .5 + ( s - .5 ) * 1.6 ) * ( 1. - uK ) ); if ( t < .02 ) discard; gl_FragColor = vec4( o, t ); }` });
const ROCKS = 66;
class Horse extends Gift {
  constructor(scene, mat) {
    super(scene); this.stride = 1.06; this.keep = .96; this.heavy = this.sword = this.lifts = true; this.B = Array.from({ length: 16 }, M4); this.horse = new THREE.Mesh(horse(), ghost(this.B)); this.horse.frustumCulled = false; this.horse.renderOrder = 7; this.horse.visible = false; this.horse.scale.setScalar(BIG); scene.add(this.horse);
    this.stones = new THREE.InstancedMesh(rock(), mat, ROCKS); this.stones.castShadow = this.stones.receiveShadow = true; this.stones.frustumCulled = false; this.stones.visible = false; scene.add(this.stones);
  }
  reset() { super.reset(); this.k = this.ph = this.tilt = this.rear = this.balk = this.kick = this.go = 0; this.breath = 1; this.was = true; this.runs = []; this.rocks = []; this.glide = false; this.arm = 9; this.aim = null; }
  get rides() { return true; }
  start(h) { this.was = true; this.rear = .9; this.breath = 1; h.ev.push(['gong', .8]); }
  stop(h) { const v = h.speed; super.stop(h); this.glide = false; if (v > 7.6 && h.mode === 'ground') { h.vx *= 7.6 / v; h.vz *= 7.6 / v; } h.ev.push(['gong', .35]); }
  tick(dt, h, i, dx, dz, want, o) {
    const v = h.speed, top = i.run ? 34 : 20, a = want ? Math.atan2(-dz, dx) : h.a, press = i.jump && !this.was; this.was = i.jump; this.glide = false;
    this.balk -= dt;
    const left = this.steer(h, a, (this.air ? 1.3 : lerp(4.6, 2.0, smooth(4, 30, v))) * (want ? 1 : 0) + 1e-3, dt), turn = abs(left) > 2.1 && v > 5, to = turn ? 2 : want * top, k = to > v ? (this.air ? 4 : lerp(13, 8, smooth(8, 30, v))) : turn ? 26 : want ? 7 : 11, n = v + clamp(to - v, -k * dt, k * dt); if (v > .2) { h.vx *= n / v; h.vz *= n / v; } else if (want) { h.vx = cos(h.a) * n; h.vz = -sin(h.a) * n; h.face(a, 6, dt); } else h.vx = h.vz = 0;
    if (!this.air) { h.vy = 0; this.breath = min(1, this.breath + dt / .6); if (press) { this.air = true; h.vy = 11.5; h.ev.push(['hop', .8]); } if ((this.kick -= dt) < 0 && v > 6) { this.kick = .1; o.people?.blast(h.x + cos(h.a) * 1.6, h.y, h.z - sin(h.a) * 1.6, 1.9, 8, null, h.vx * .6, h.vz * .6); } }
    else if (i.jump && this.breath > 0 && h.vy < 2.4) { this.glide = true; this.breath -= dt / 2.6; h.vy += (1.5 - h.vy) * (1 - exp(-8 * dt)); }      // Space held: gallops on through the air
    else h.vy -= 23 * dt;
  }
  /** In front of a house the horse rears up. */
  wall(h, vn) { if (vn < -6) { this.balk = .32; h.ev.push(['hoof', .9]); } }
  land(h, v, o) { if (v > 5) for (const d of [0, .07, .16, .22]) this.beats.push(d); if (v > 13) h.shock(clamp((v - 8) / 50) * .9, o); h.yo -= min(.35, v * .018); }
  get beats() { return this.queue ||= []; }
  /** Right mouse: the sword comes down, or the horse does, and the blow runs on to where he looks. */
  click(h, o, yaw) { if (this.wait > 0 || h.mode === 'sit' || h.landT > 0) return; this.wait = this.rest = 1.05; this.arm = 0; this.aim = [o, yaw]; if (h.mode === 'ground') this.face = yaw; h.ev.push(['throw', 1]); }
  hands(h, set) {
    const T = h.hitT, t = this.arm, S = h.hitSide; if (h.mode === 'sit' || h.rollT < .8) return; const b = sin(U.uTime.value * 1.6) * .012, ride = h.mode === 'gift', run = h.rn || 0, e1 = h.landT > 0 ? 0 : 1, up = ride ? smooth(9, 20, h.speed) : 0;
    set('aR', lerp(.04 + b - .10 * run, 1.55, up), e1); set('eR', lerp(1.72 + .10 * run, .45, up), e1); set('oR', lerp(.16, .62, up), e1); set('yR', .05, e1); set('wR', lerp(.70, -.10, up), e1);      // the blade rests on the shoulder; at a gallop it points at the sky
    if (T < .46) { const e = smooth(-.02, .05, T) * smooth(.46, .30, T), u = smooth(.05, .20, T); set('twist', S * lerp(1.0, -1.0, u), e); set('aR', 1.38, e); set('eR', .22, e); set('oR', S * lerp(.55, -.45, u), e); set('wR', -1.35, e); set('aL', -.35, e); set('eL', .9, e); set('oL', .5, e); set('lean', -.22, e); }
    if (t < .95) { const e = smooth(-.02, .10, t) * smooth(.95, .66, t), u = smooth(.27, .39, t); if (ride) { set('aR', lerp(2.7, .9, u), e); set('oR', .35, e); set('eR', lerp(.5, .12, u), e); set('wR', lerp(-1.0, -.9, u), e); } else { set('lean', lerp(.16, -.92, u), e); set('twist', lerp(.12, 0, u), e); set('aR', lerp(2.85, .72, u), e); set('aL', lerp(2.70, .80, u), e); set('eR', lerp(.75, .10, u), e); set('eL', lerp(.95, .28, u), e); set('oR', lerp(.10, -.16, u), e); set('oL', lerp(.02, -.22, u), e); set('wR', lerp(-1.25, -.85, u), e); } }
  }
  pose(h, q) { const e = smooth(6, 20, h.speed), c = sin((this.ph + .1) * TAU) * e; Object.assign(q, { hold: 0, lean: -.08 - .20 * e + .05 * c - .35 * this.rear, head: .06 + .16 * e, aL: .78 + .08 * c, eL: .80 - .10 * c, oL: .10, hL: .98, hR: .98, kL: -1.30, kR: -1.30, sL: .66, sR: .66, fL: .22, fR: .22, pitch: this.tilt * .55, roll: 0, tip: 1 }); return 13; }
  /** One blow after another along the ground, each tearing up a row of cobbles. */
  blow(dt, h, o, M) {
    if (this.aim && this.arm > .385) { const [q, yaw] = this.aim, c = cos(yaw), s = -sin(yaw), W = h.world, r = h.mode === 'gift' ? 2.4 : 1.9; this.aim = null; const x = h.x + c * r, z = h.z + s * r, y = W.floorAt(x, z, h.y + .8); this.runs.push({ x, z, y, c, s, d: 0, at: 0, n: 0, o: q }); h.ev.push(['stomp', 1]); h.dv += 2.5; if (M && h.y - y < 3) M.impact(x, y, z, .34, W); }
    this.runs = this.runs.filter(r => { r.d += 44 * dt; while (r.d >= r.at) { const W = h.world, x = r.x + r.c * r.at, z = r.z + r.s * r.at; if (W.solidAt(x, r.y + 1.3, z) || r.at > 40) { if (r.at < 40) h.shock(.30, r.o, { x: x - r.c, y: r.y, z: z - r.s }); return false; } r.y = W.floorAt(x, z, r.y + 1.2); if (r.n++ % 2 === 0) { h.shock(.24, r.o, { x, y: r.y, z }, true); h.ev.push(['rumble', .8, 0, 0, [x, r.y, z]]); } const w = 1.45 + r.at * .05; for (let n = -1; n < 2; n++) this.rocks.push({ x: x - r.s * n * w + j() * .5, z: z + r.c * n * w + j() * .5, y: r.y, a: Math.atan2(-r.s, r.c) + n * -.5 + j() * .7, t: -abs(n) * .03, k: (n ? 1.0 : 1.25) * (.8 + .45 * random()) * (1 + r.at * .018) }); if (this.rocks.length > ROCKS) this.rocks.splice(0, this.rocks.length - ROCKS); if (M) for (let n = 0; n < 5; n++) M.puff(x + j() * 2.4, r.y + .2, z + j() * 2.4, j() * 3, 1.5 + 2.5 * random(), j() * 3, .35, 1.7, 1.0, .26, 1, r.y); r.at += 1.8; } return true; });
    this.rocks = this.rocks.filter(r => (r.t += dt) < 1.5); this.stones.visible = this.rocks.length > 0; if (!this.stones.visible) return; this.rocks.forEach((r, n) => { const u = smooth(0, .09, r.t) * smooth(1.5, .8, r.t); A.set(r.x, r.y - .75 * (1 - u) * r.k - .12, r.z); R.set(0, r.a, -.38 * u, 'YXZ'); m4.compose(A, Q.setFromEuler(R), B.setScalar(r.k)); this.stones.setMatrixAt(n, m4); }); this.stones.count = this.rocks.length; this.stones.instanceMatrix.needsUpdate = true;
  }
  draw(dt, h, o, M) {
    const on = this.on && h.mode === 'gift', v = h.speed, H = this.horse; this.wait -= dt; this.arm += dt; this.k = damp(this.k, on ? 1 : 0, on ? 7 : 9, dt); if (this.arm < .8 && h.mode === 'ground') { const e = exp(-9 * dt); h.vx *= e; h.vz *= e; if (this.face != null) h.face(this.face, 12, dt); } else this.face = null; this.blow(dt, h, o, M);
    const e = on && (this.arm < .36 || this.balk > 0) ? 1 : 0; this.rear = damp(this.rear, e, e ? 11 : 6.5, dt); this.hum = 0; const gal = smooth(6, 11, v), go = this.go = damp(this.go, this.glide ? 1 : smooth(.2, 9, v), 8, dt), pace = this.glide ? 2.3 : v < .3 ? 0 : lerp(.95, 2.35, smooth(2, 26, v)), was = this.ph; this.ph += pace * dt; const g = (this.ph - .05) * TAU;
    this.tilt = damp(this.tilt, (this.air ? clamp(h.vy / (abs(h.vy) + 9), -1, 1) * .5 : 0) + .62 * this.rear, 9, dt); const pit = this.tilt + .075 * cos(g) * gal * go, bob = (.055 * sin(g + .9) * gal + .012 * sin(g * 2) * (1 - gal) - .07 * gal) * go; this.up = this.k > .02 || on ? ((SAD[1] + bob) * BIG + .10 * h.size - (h.m.hip + .02) * h.size + .10 * this.rear) * smooth(0, .55, this.k) : 0;
    H.visible = this.k > .03; const beat = [0, lerp(.5, .10, gal), lerp(.5, .40, gal), lerp(0, .52, gal)]; if (!H.visible) { this.beats.length = 0; return; }
    H.material.uniforms.uK.value = this.k; H.material.uniforms.uGo.value = smooth(3, 24, v) + (this.glide ? .2 : 0); R.set(-this.lean * .30, h.a, 0, 'YXZ'); H.quaternion.setFromEuler(R); H.position.set(h.x + h.xo, h.y + h.yo + (SAD[1] + bob) * BIG + .12 * this.rear, h.z + h.zo);
    const b = this.B, rot = (n, p, x, y, a) => { const c = cos(a), s = sin(a), m = m4.makeRotationZ(a).elements; m[12] = x - c * x + s * y; m[13] = y - s * x - c * y; b[n].multiplyMatrices(p, m4); return b[n]; }; b[0].makeRotationZ(pit); m5.makeTranslation(-SAD[0], -SAD[1], 0); b[0].multiply(m5);
    const t = U.uTime.value, nod = .09 * cos(g - .7) * gal * go + .03 * sin(t * 1.3) * (1 - go); rot(1, b[0], .46, 1.38, -pit * .45 - .16 * go * gal + nod + .10 * this.rear); rot(2, b[1], .95, 1.96, -pit * .20 + .20 * go * gal - nod * .7 - .25 * this.rear); rot(3, b[0], -.74, 1.50, -.55 * smooth(3, 20, v) + .06 * sin(t * 2.1) - .2 * this.rear);
    for (let n = 0; n < 4; n++) {
      const back = n < 2 ? 1 : 0, f0 = this.ph + beat[n], f = ((f0 % 1) + 1) % 1, st = lerp(.55, .34, gal), amp = lerp(.34, .62, gal) * go, [ux, uy, lx, ly, hx, hy] = HOOF[back], stand = f < st, u = stand ? f / st : (f - st) / (1 - st), a0 = stand ? lerp(1, -1, u) : lerp(-1, 1, u * u * (3 - 2 * u)), fl = stand ? 0 : sin(PI * min(1, u * 1.12)) ** 1.2, q = back ? 10 + n * 3 : 4 + (n - 2) * 3; let up = a0 * amp + (back ? .05 : .02) * go, kn = (back ? .95 : -1.45) * fl * lerp(.6, 1, gal) * go, ho = -1.0 * fl * go;
      const hang = (this.air && !this.glide ? 1 : 0) * smooth(-4, 3, h.vy) * .85; if (back) { up = lerp(up, -.55, hang); kn = lerp(kn, .25, hang); ho = lerp(ho, -.8, hang); up = lerp(up, -.30, this.rear); kn = lerp(kn, .28, this.rear); ho = lerp(ho, .05, this.rear); } else { const d = n === 2 ? 0 : .25; up = lerp(up, .95 - d, max(hang, this.rear)); kn = lerp(kn, -1.75 + d, max(hang, this.rear)); ho = lerp(ho, -.7, max(hang, this.rear)); }
      const m = rot(q, b[0], ux, uy, up), m2 = rot(q + 1, m, lx, ly, kn); rot(q + 2, m2, hx, hy, ho); if (on && go > .2 && Math.floor(f0) !== Math.floor(was + beat[n])) this.beats.push(0); if (on && M && stand && u < .3 && v > 3 && random() < dt * 50) { const s = n % 2 ? 1 : -1, x = (back ? -.3 : .9) * BIG, z = s * .2; M.puff(h.x + cos(h.a) * x + sin(h.a) * z, h.y + .12 - (this.glide ? .1 : 0), h.z - sin(h.a) * x + cos(h.a) * z, j() - h.vx * .05, .7, j() - h.vz * .05, .14, .75, .7, .22, 0, h.y - 3); }
    }
    for (let n = 0; n < this.beats.length; n++) if ((this.beats[n] -= dt) <= 0) { this.beats.splice(n--, 1); h.ev.push(['hoof', this.glide ? .25 : .35 + .4 * smooth(3, 25, v)]); }
  }
  hide() { this.horse.visible = this.stones.visible = false; this.beats.length = 0; this.reset(); }
}


// ================================================================ the Clockmaker: Q stops time for everyone else, F puts gears under his feet when he jumps, right mouse rewinds the car he looks at
class Clock extends Gift {
  constructor(scene, mat) {
    super(scene); this.hands3 = [[.125, .0062], [.086, .0088]].map(([l, r]) => { const o = new THREE.Mesh(pointer(l, r), mat); o.castShadow = false; o.visible = false; return o; });
    const g = cog(); this.stairs = Array.from({ length: 5 }, () => { const o = new THREE.Mesh(g, mat); o.castShadow = true; o.visible = false; scene.add(o); o.t = 9; return o; }); this.big = [pointer(1, .034, [.86, .58, .20, .22, .28, 6]), dial()].map(g => { const o = new THREE.Mesh(g, mat); o.frustumCulled = false; o.visible = false; scene.add(o); return o; });
  }
  reset() { super.reset(); this.slow = 1; this.was = true; this.hour = 10.15; this.beat = 0; this.next = 0; this.show = 9; this.go = false; this.rush = null; this.aim = null; this.face = null; }
  get rides() { return false; } get large() { return false; } get aims() { return true; } get hauls() { return !!this.rush; } get crowd() { return true; }
  toggle(h) { if (this.on) this.stop(h); else { this.on = true; this.show = 0; this.beat = 1; h.ev.push(['freeze', 1]); } }
  stop(h) { this.on = false; this.show = 0; h.ev.push(['thaw', 1]); }
  /** How fast the world runs. Goes on in the car and on the bike. */
  pulse(dt, h) { this.slow = this.on ? max(.012, damp(this.slow, .008, 11, dt)) : min(1, damp(this.slow, 1.05, 9, dt)); this.hour += dt * this.slow * (1 + 26 * smooth(.9, .1, this.show) * (this.on ? 0 : 1)) * .05; if (this.on && (this.beat += dt) > 1) { this.beat = 0; h.ev.push(['tock', .5]); } return this.slow; }
  ride(h) { this.drop(); for (const o of [...this.stairs, ...this.hands3, ...this.big]) o.visible = false; }
  /** F: gears under the feet, on or off. */
  move(h) { this.go = !this.go; h.ev.push(['cog', .8]); h.ev.push(['say', 1, 0, 0, this.go ? 'Gears on: Space again in the air, or keep it held' : 'Gears off']); }
  /** Switched on, every press of Space in the air finds a gear to step on; held, he keeps climbing. */
  feel(dt, h, i) { const press = i.jump && !this.was; this.was = i.jump; if (!this.go || h.mode !== 'air' || !(press && h.vy < 6 || i.jump && h.vy < -1.5)) return; h.vy = 9.2; h.lead = -h.lead; h.big = false; const o = this.stairs[this.next++ % 5]; o.t = 0; o.position.set(h.x, h.y - .05, h.z); o.a = random() * TAU; h.ev.push(['cog', .6]); }
  /** Right mouse: the car he looks at is rewound, backwards down the street and through everything there. */
  click(h, o, yaw, pitch) {
    if (this.wait > 0 || this.rush || h.mode === 'climb' || h.mode === 'sit' || h.landT > 0) return; this.arm = 0; const T = o.traffic, c = cos(yaw), s = -sin(yaw); let b = null, n = 1.5; h.ev.push(['rewind', 1]);
    const see = (x, z, y) => { const dx = x - h.x, dz = z - h.z, d = dx * c + dz * s, q = abs(dx * s - dz * c) / (4.2 + d * .16) + d / 60; if (d > 3.5 && d < 60 && q < n && abs(y - h.y) < 7 + d * .3 && T.parked && h.world.solidAt) { let f = 2; while (f < d - 2 && !h.world.solidAt(h.x + dx / d * f, h.y + 1.6, h.z + dz / d * f)) f += 2; if (f >= d - 2) { n = q; b = [x, z, y]; } } };      // the nearest one beside the line he looks along
    if (T) { for (const q of T.parked.near(h.x, h.z, 75, [])) see(T.parked.X[q], T.parked.Z[q], T.parked.Y[q]); for (const q of T.cars) if (q.on) see(q.x, q.z, q.y); } const car = b && T.pull(b[0], b[2], b[1], 1.5, () => true, -1);
    if (!car) { this.wait = this.rest = 1; const p = this.look(h, o, yaw, pitch, 90); this.face = { t: 0, p: p.clone(), flat: true, a: yaw, o }; return; }
    this.wait = this.rest = 1.1; const p = this.look(h, o, yaw, pitch, 90), far = p.hit.d > 25 ? p.hit.d : 60, dx = h.x + c * far - car.x, dz = h.z + s * far - car.z, d = hypot(dx, dz) || 1; this.rush = { c: car, T, o, t: 0, v: 0, way: 0, dx: dx / d, dz: dz / d, y: car.y, a: car.a, to: wrap(Math.atan2(-dz, dx) + PI - car.a), done: new Set(), ok: [car.x, car.z] }; this.face = { t: 0, p: new THREE.Vector3(car.x, car.y, car.z), a: Math.atan2(-dz, dx), flat: false };
  }
  /** Lets go of the car wherever it is. */
  drop(vx = 0, vz = 0, up = 0) { const r = this.rush; if (!r) return; this.rush = null; const [x, z] = r.ok; Object.assign(r.c, { x, z, p: 0, r: 0 }); r.T.give(r.c, vx, vz, up, j() * 9); }
  run(dt, h, M) {
    const r = this.rush, W = h.world, c = r.c, T = r.T, o = r.o; r.t += dt; const wait = .30; if (r.t < wait) { const f = r.t / wait; Object.assign(c, { y: r.y + .55 * smooth(0, 1, f), a: r.a + r.to * smooth(0, 1, f), p: .05 * sin(r.t * 70), r: .05 * sin(r.t * 83) }); T.put(c); return; }
    r.v = min(48, r.v + 190 * dt); for (let n = Math.ceil(r.v * dt / .5), q = r.v * dt / n; n-- > 0;) {
      const x = c.x + r.dx * q, z = c.z + r.dz * q, y = W.baseY(x, z, c.y); if (W.solidAt(x + r.dx * 2.1, y + 1.1, z + r.dz * 2.1) || r.way > 85) { h.shock(.85, o, { x: x + r.dx, y, z: z + r.dz }, false); h.ev.push(['ram', 1]); h.ev.push(['clank', 1, 0, 0, [x, y, z]]); this.drop(-r.dx * 7, -r.dz * 7, 9); return; }
      c.x = x; c.z = z; c.y = y + .04; r.way += q; if (T.free(x, z)) r.ok = [x, z];
      const hit = (id, px, pz, py, f) => { const ex = px - x, ez = pz - z; if (r.done.has(id) || ex * ex + ez * ez > 11 || abs(py - y) > 3) return; r.done.add(id); const side = sign(ex * -r.dz + ez * r.dx || 1), k = .30 + .25 * random(); f(r.dx * r.v * k - r.dz * side * 9, r.dz * r.v * k + r.dx * side * 9, side * (3 + 3 * random()), 5 + 5 * random()); h.ev.push(['ram', .9]); h.ev.push(['clank', .8, 0, 0, [px, py, pz]]); if (M) M.chip(px, py + .6, pz, 8, 8); };
      for (const i of [...T.parked.near(x, z, 3.4, [])]) if (c.live || i !== c.i) hit('p' + i, T.parked.X[i], T.parked.Z[i], T.parked.Y[i], (...v) => T.parked.push(i, ...v)); T.cars.forEach((p, i) => { if (p.on && !(c.live && i === c.i)) hit(i, p.x, p.z, p.y, (...v) => T.push(i, ...v)); });
      const F = W.furniture; if (F) for (const i of [...F.near(x, z)]) { const p = F.colliders[i]; if (p.light && !p.gone && (p.x - x) ** 2 + (p.z - z) ** 2 < 6) { F.knock(p.i, r.dx * 20, r.dz * 20); p.gone = true; } }
    }
    o.people?.blast(c.x, c.y, c.z, 3.2, 12, null, r.dx * 14, r.dz * 14); c.p = .03 * sin(r.t * 60); c.r = .04 * sin(r.t * 47); T.put(c); if (M) for (let n = 0; n < 2; n++) M.puff(c.x - r.dx * 2 + j() * 1.5, c.y + .2, c.z - r.dz * 2 + j() * 1.5, -r.dx * 3, .8, -r.dz * 3, .3, 1.5, .9, .35, 1, c.y);
  }
  hands(h, set) {
    const u = this.show, e0 = smooth(-.02, .14, u) * smooth(1.0, .7, u) * (this.arm > .8 ? 1 : 0); if (e0 > 0) { set('aL', 1.55, e0); set('eL', .75, e0); set('oL', .05, e0); set('twist', .22, e0); }      // holds the watch up
    if (this.arm > .8) return; const t = this.arm, e = smooth(0, .08, t) * smooth(.8, .55, t), v = smooth(.22, .36, t); set('aR', lerp(1.75, 1.35, v), e); set('eR', lerp(1.35, .04, v), e); set('oR', lerp(.35, .05, v), e); set('wR', 0, e); set('twist', lerp(-.5, .45, v), e); set('lean', lerp(.06, -.16, v), e);      // draws it in, lets it go
  }
  draw(dt, h, o, M) {
    this.wait -= dt; this.arm += dt; this.show += dt; const C = h.m.B.chest, [a, b] = this.hands3; for (const q of this.hands3) { if (q.parent !== C) C.add(q); q.visible = true; } a.position.set(-.1870, .200, 0); b.position.set(-.1835, .200, 0); a.rotation.x = this.hour * TAU; b.rotation.x = this.hour * TAU / 12;
    for (const q of this.stairs) { q.t += dt; q.visible = q.t < 1.1; if (q.visible) { const k = smooth(0, .06, q.t) * smooth(1.1, .75, q.t); q.scale.setScalar(1.35 * max(.01, k)); q.rotation.set(PI / 2, 0, q.a + q.t * 2.2); } }
    if (this.rush) this.run(dt, h, M);
    // ---- a clock face with the hand running backwards: behind the car, or on the ground before it cracks
    const S = this.face, [H, D1] = this.big; H.visible = D1.visible = !!S; if (!S) return; S.t += dt; const k = smooth(0, .12, S.t) * smooth(.75, .45, S.t), r = S.flat ? 1.5 : .95; if (S.flat) { D1.position.set(S.p.x, S.p.y + .10, S.p.z); R.set(0, S.a, 0, 'YXZ'); } else { D1.position.set(S.p.x, S.p.y + 1.5, S.p.z); R.set(0, S.a, PI / 2, 'YXZ'); }
    D1.quaternion.setFromEuler(R); D1.scale.setScalar(max(.01, r * k)); const w = -S.t * S.t * 60; H.position.copy(D1.position); H.quaternion.copy(D1.quaternion).multiply(Q.setFromAxisAngle(B.set(0, 1, 0), -w)).multiply(Q.setFromAxisAngle(B.set(0, 0, 1), -PI / 2)); H.scale.set(1.2, max(.01, 3.1 * r * k), 3);
    if (S.flat && !S.hit && S.t > .32) { S.hit = true; h.shock(1, S.o, S.p); h.ev.push(['rumble', 1, 0, 0, S.p.toArray()]); } if (S.t > .75) this.face = null;
  }
  off(h) { if (this.on) this.stop(h); this.hide(); }
  hide() { this.ride(); this.reset(); }
}

// ================================================================ the Magnet mechanic: real cars off the street that float overhead, one to ride on, all of them to fling away
const FULL = 6, PULL = 320, FLING = 62, loops = scene => { const P = []; for (let i = 0; i <= 44; i++) { const a = lerp(.30, PI - .30, i / 44), r = 3.1 * sin(a) ** 2; P.push(new THREE.Vector3(r * sin(a), r * cos(a), 0)); }
  const o = new THREE.InstancedMesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P), 60, .011, 4), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { uK: { value: 0 }, uFlip: { value: 0 }, uTime: { value: 0 }, uL: U.uFogSky },
    vertexShader: 'varying float vT, vI; void main() { vT = uv.x; vI = instanceMatrix[0].x * 3.1 + instanceMatrix[0].z * 1.7; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4( position, 1. ); }',
    fragmentShader: 'varying float vT, vI; uniform float uK, uTime, uFlip; uniform vec3 uL; void main() { float s = smoothstep( .45, 1., fract( vT * 2. - uTime * .9 + vI ) ); vec3 c = mix( vec3( 1., .16, .10 ), vec3( .22, .62, 1. ), smoothstep( .35, .65, mix( vT, 1. - vT, uFlip ) ) ); gl_FragColor = vec4( c * ( dot( uL, vec3( .3, .6, .1 ) ) * 2.4 + .05 ), uK * ( .10 + .75 * s ) * sin( 3.1416 * vT ) ); }' }), 9); for (let i = 0; i < 9; i++) o.setMatrixAt(i, m4.makeRotationY(i / 9 * TAU)); o.frustumCulled = false; o.renderOrder = 8; o.visible = false; scene.add(o); return o; };
class Magnet extends Gift {
  constructor(scene) { super(scene); this.keep = .97; this.field = loops(scene); }
  reset() { super.reset(); this.held = []; this.falls = []; this.flung = []; this.shots = []; this.board = null; this.k = this.spin = this.scan = this.fa = this.flash = 0; this.go = false; this.told = false; this.aim = null; }
  get rides() { return !!this.board; } get aims() { return true; } get crowd() { return true; } get hauls() { return !!this.board || this.held.length + this.shots.length + this.falls.length > 0; }
  toggle(h) { if (this.on) { this.stop(h); return; } this.on = true; this.scan = .05; this.told = false; this.fa = h.a; h.ev.push(['magnet', 1]); }
  stop(h) { if (this.board) { this.leave(); h.mode = 'air'; } this.on = this.air = this.go = false; for (const c of this.held) this.let(c, h.vx * .6, h.vz * .6, 1); this.held = []; h.ev.push(['magnet', .45]); }
  leave() { const c = this.board; this.board = null; this.air = false; if (c) { c.t = .5; this.held.push(c); } }
  /** Gives a car back to the street: falls where it is, or flies to the next free place when there is a house below. */
  let(c, vx, vz, up) { const T = this.T; if (T.free(c.x, c.z)) { T.give(c, vx, vz, up, j() * 2); return true; } const to = T.spot(c.x, c.z, c.y); this.falls.push({ c, x: c.x, y: c.y, z: c.z, r: wrap(c.r), a: c.a, to, t: 0, T: .5 + hypot(to.x - c.x, to.z - c.z, to.y - c.y) / 24, up: 2 + hypot(to.x - c.x, to.z - c.z) * .2 }); return false; }
  /** F: on a car and off it again. */
  move(h) { this.go = !this.go; if (this.go) { if (!this.on) this.toggle(h); return; } if (this.board) { this.leave(); h.mode = 'air'; h.vy = max(h.vy, 0) + 4; h.ev.push(['hop', .4]); } }
  /** Switched on, a car slides under his feet and carries him. */
  feel(dt, h, i) {
    if (this.told && !this.held.length && !this.board) this.go = false; if (!this.go || this.board || h.mode !== 'ground' && h.mode !== 'air') return; let b = null, n = 1e9; for (const c of this.held) { const d = (c.x - h.x) ** 2 + (c.z - h.z) ** 2; if (d < n && c.t > .40) { n = d; b = c; } } if (!b) return;
    this.held.splice(this.held.indexOf(b), 1); this.board = b; b.t = 0; h.mode = 'gift'; this.air = true; h.big = false; h.rollT = 9; h.landT = 0; h.vy = max(h.vy, 7); h.ev.push(['clank', .5, 0, 0, [h.x, h.y, h.z]]); if (!this.taught) { this.taught = true; h.ev.push(['say', 1, 0, 0, 'Space up, C down, F to get off']); }
  }
  tick(dt, h, i, dx, dz, want) {
    const W = h.world, a = want ? Math.atan2(-dz, dx) : h.a, left = this.steer(h, a, 2.7 * want + 1e-3, dt), v = h.speed, c = cos(h.a), s = -sin(h.a), top = i.run ? 30 : 17, ahead = W.wallAt(h.x + c * 2.7, h.z + s * 2.7, h.y - .4), to = ahead || abs(left) > 2.1 && v > 6 ? 0 : want * top, k = ahead ? 70 : to > v ? 15 : 13, n = v + clamp(to - v, -k * dt, k * dt); if (v > .2) { h.vx *= n / v; h.vz *= n / v; } else if (want) { h.vx = c * n; h.vz = s * n; h.face(a, 5, dt); } else h.vx = h.vz = 0;
    const low = h.y - W.floorAt(h.x, h.z, h.y), high = h.y - W.baseY(h.x, h.z, h.y), to2 = i.jump ? i.run ? 20 : 12 : i.duck ? -14 : low < 2.6 ? 6 : 0; h.vy += (min(to2, (110 - high) * 2) - h.vy) * (1 - exp(-(to2 ? 4 : 9) * dt)); if (i.duck && low < 1.9) { this.go = false; this.leave(); h.mode = 'air'; h.vy = 2; }      // Space up, C down, otherwise it hovers
  }
  wall(h, vn) { if (vn < -8) h.ev.push(['ram', clamp(-vn / 30)]); }
  land(h) { this.go = false; this.leave(); h.mode = 'ground'; }
  /** Right mouse: one of the cars flies to the spot he looks at; held, one after the other. With nothing in the air he pushes the street ahead clear. */
  click(h, o, yaw, pitch) {
    if (this.wait > 0 || h.mode === 'sit' || h.landT > 0) return; const c = cos(yaw), s = -sin(yaw); let b = null, n = -1e9; for (const q of this.held) { const d = hypot(q.x - h.x, q.z - h.z) || 1, k = ((q.x - h.x) * c + (q.z - h.z) * s) / d - (d > 16 ? 9 : 0); if (q.t > .5 && k > n) { n = k; b = q; } }
    this.arm = 0; if (!b) { if (this.board || this.held.length) { this.wait = this.rest = .3; return; } this.wait = this.rest = 1.1; this.aim = [o, yaw]; h.ev.push(['magnet', .8]); return; }
    this.wait = this.rest = .42; this.flash = 1; this.held.splice(this.held.indexOf(b), 1); const p = this.look(h, o, yaw, pitch, 130, true); b.v = new THREE.Vector3(p.x - b.x, p.y - b.y, p.z - b.z); b.T = max(.10, b.v.length() / FLING); b.v.divideScalar(b.T); b.t = 0; b.o = o; b.miss = p.miss; b.w = (8 + 5 * random()) * (random() < .5 ? -1 : 1); this.shots.push(b); this.scan = max(this.scan, .5); h.ev.push(['magnet', .7]); h.ev.push(['throw', 1]);
  }
  burst(h, o, yaw, M) {
    this.flash = 1; const c = cos(yaw), s = -sin(yaw), W = h.world; h.ev.push(['rumble', 1, 0, 0, [h.x, h.y, h.z]]);
    for (const [d, k] of [[3.4, .30], [8.5, .42]]) { const x = h.x + c * d, z = h.z + s * d; if (!W.solidAt(x, h.y + 1, z)) h.shock(k, o, { x, y: W.floorAt(x, z, h.y + .8), z }, d > 5); }
  }
  hands(h, set) { const e = this.k * (this.board ? 0 : .9), b = sin(U.uTime.value * 2.1) * .04; if (e > .02) { set('aR', 2.62 + b, e); set('eR', .32, e); set('oR', .22, e); } if (this.arm > .6) return; const t = this.arm, q = smooth(0, .06, t) * smooth(.6, .35, t), u = smooth(.07, .17, t); for (const S of 'LR') { set('a' + S, lerp(2.7, 1.5, u), q); set('e' + S, lerp(1.5, .05, u), q); set('o' + S, lerp(.1, .45, u), q); } set('lean', lerp(.12, -.22, u), q); }
  pose(h, q, t) { const e = smooth(3, 24, h.speed), w = sin(t * 2.1) * .06; Object.assign(q, { hold: 0, lean: -.16 - .22 * e, head: .12 + .12 * e, hL: .78, kL: -1.10 - .1 * e, hR: .42, kR: -1.12 - .1 * e, sL: .20, sR: .24, fL: .30, fR: .66, aL: .30 + w, aR: .25 - w, oL: 1.05, oR: 1.0, eL: .40, eR: .45, twist: -.12, gaze: 0, tip: 0 }); return 9; }
  place(c, x, y, z, a, p, r) { Object.assign(c, { x, y, z, a, p, r }); this.T.put(c); }
  draw(dt, h, o, M) {
    const T = this.T = o.traffic || this.T, W = h.world, t = this.clock = (this.clock || 0) + dt, ride = this.board && h.mode === 'gift'; this.wait -= dt; this.arm += dt; this.spin += dt * .5; this.k = damp(this.k, this.on ? 1 : 0, 7, dt); this.flash = max(0, this.flash - dt / .5); this.up = ride ? -sag(h.p, h.m) * h.size : damp(this.up, 0, 14, dt); h.up = this.up; this.hum = this.on ? .08 + (ride ? .22 : 0) : 0; this.fa += wrap(h.a - this.fa) * (1 - exp(-2.2 * dt));
    const F = this.field, fl = this.flash, kk = max(this.k, fl); F.visible = kk > .02; if (F.visible) { const u = F.material.uniforms; u.uK.value = kk * (1 + 1.5 * fl); u.uTime.value = t * (1 + 0 * fl); u.uFlip.value = smooth(0, .3, fl); F.position.set(h.x, h.y + 1.25, h.z); F.rotation.y = this.spin * .8; F.scale.setScalar(.35 + .65 * this.k + 2.2 * smooth(0, .5, 1 - fl) * (fl > 0 ? 1 : 0)); } if (!T) return;
    if (this.aim && this.arm > .09) { const [q, yaw] = this.aim; this.aim = null; this.burst(h, q, yaw, M); }
    if (this.on && (this.scan -= dt) < 0) { this.scan = .16; if (this.held.length + (this.board ? 1 : 0) < FULL) { const c = T.pull(h.x, h.y, h.z, PULL, () => true); if (c) { c.t = 0; c.q = random() * TAU; c.w = .25 + .4 * random(); this.held.push(c); h.ev.push(['clank', .35, 0, 0, [c.x, c.y, c.z]]); if (M) M.chip(c.x, c.y + .4, c.z, 5, 5); } else if (!this.held.length && !this.board && !this.told) { this.told = true; h.ev.push(['say', 1, 0, 0, 'No cars close enough for the magnet']); } } }
    const c0 = cos(this.fa), s0 = -sin(this.fa), cx = h.x + c0 * 4.4, cz = h.z + s0 * 4.4, n = this.held.length; this.held.forEach((c, i) => {      // the ring over his head, a little ahead so that it stays in the picture; on a car they fly beside and below him, out of the way
      c.t += dt; const q = this.spin + i * TAU / max(1, n), fly = [[1.5, -5.6, -1.4], [1.5, 5.6, -1.4], [8.5, 0, -3.2], [-1, -9, -2]][i % 4]; let x = ride ? h.x + c0 * fly[0] - s0 * fly[1] : cx + cos(q) * 4.1, z = ride ? h.z + s0 * fly[0] + c0 * fly[1] : cz + sin(q) * 4.1; const y = h.y + (ride ? fly[2] : 4.7) + .35 * sin(t * 1.1 + c.q); if (W.solidAt(x, y, z)) { x = lerp(x, h.x, .6); z = lerp(z, h.z, .6); }
      const e = 1 - exp(-5.5 * smooth(.20, 1.3, c.t) * dt), u = 1 - exp(-4.5 * smooth(0, .6, c.t) * dt), f = smooth(.5, 1.6, c.t) * dt; let mx = h.vx * f + (x - c.x - h.vx * f) * e, mz = h.vz * f + (z - c.z - h.vz * f) * e, ny = c.y + (y - c.y) * u; const m = hypot(mx, mz), lim = (55 + h.speed) * dt; if (m > lim) { mx *= lim / m; mz *= lim / m; } if (hypot(x - c.x, z - c.z) > 7 && (W.solidAt(c.x + mx * 3, c.y + .4, c.z + mz * 3) || W.solidAt(c.x, c.y - .5, c.z))) { ny = c.y + 32 * dt; if (W.solidAt(c.x + mx * 3, c.y + .4, c.z + mz * 3)) mx = mz = 0; }      // up and over a house in the way
      this.place(c, c.x + mx, ny, c.z + mz, c.a + c.w * dt, damp(c.p, .16 * sin(t * .9 + c.q), 3, dt), damp(c.r, .20 * sin(t * .7 + c.q * 2), 3, dt)); });
    if (this.board) { const c = this.board; c.t += dt; const e = c.t > .45 ? 1 : 1 - exp(-16 * dt), y = max(h.y + h.yo - c.top, W.baseY(h.x, h.z, h.y)); this.place(c, c.x + (h.x - c.x) * e, c.y + (y - c.y) * e, c.z + (h.z - c.z) * e, c.a + wrap(h.a - c.a) * (1 - exp(-7 * dt)), damp(c.p, clamp(h.vy * .012, -.12, .12), 5, dt), damp(c.r, -this.lean * .35, 6, dt)); if (M && (this.debt = (this.debt || 0) + dt * 26) > 1) { this.debt = 0; M.puff(c.x + j() * 2, c.y + .1, c.z + j() * 1.4, h.vx * .4, -3, h.vz * .4, .15, .7, .5, .16, 0, c.y - 9); } }
    this.shots = this.shots.filter(c => {      // straight to the spot, turning over, and then the bang
      c.t += dt; const f = min(1, c.t / c.T), q = dt * (f < 1 ? 1 : max(0, 1 - (c.t - c.T) / dt)); this.place(c, c.x + c.v.x * q, c.y + c.v.y * q, c.z + c.v.z * q, c.a + c.w * .35 * dt, c.p + c.w * dt, c.r); if (M) M.puff(c.x, c.y + .5, c.z, 0, 0, 0, .25, .9, .45, .18, 0, c.y - 9); if (f < 1) return true;
      const l = hypot(c.v.x, c.v.z) || 1; if (!c.miss) { h.shock(.8, c.o, { x: c.x, y: c.y, z: c.z }); h.ev.push(['clank', 1, 0, 0, [c.x, c.y, c.z]]); } for (let n = 0; n < 8 && !T.free(c.x, c.z); n++) { c.x -= c.v.x / l; c.z -= c.v.z / l; } this.let(c, -c.v.x * .10 + j() * 6, -c.v.z * .10 + j() * 6, 4); return false; });
    this.falls = this.falls.filter(s => { const c = s.c; s.t += dt; const f = min(1, s.t / s.T); this.place(c, lerp(s.x, s.to.x, f), lerp(s.y, s.to.y, f * f) + sin(f * PI) * s.up, lerp(s.z, s.to.z, f), s.a + f, 0, s.r * (1 - f)); if (f < 1) return true; T.give(c, 0, 0, 2, 0); return false; });
    this.flung = this.flung.filter(s => { s.t += dt; const p = T.where(s.c); if (!p || s.t > 3) return false; if (s.t < .25 || p.h > .1) return true; h.shock(.30, o, { x: p.x, y: p.y, z: p.z }, true); h.ev.push(['clank', .9, 0, 0, [p.x, p.y, p.z]]); return false; });
  }
  off(h) { if (this.on) this.stop(h); this.hide(); }
  hide() { this.field.visible = false; if (this.T) for (const c of [...this.held, this.board, ...this.shots, ...this.falls.map(s => s.c)]) if (c) { const p = this.T.free(c.x, c.z) ? c : this.T.spot(c.x, c.z, c.y); this.T.give(Object.assign(c, { x: p.x, z: p.z }), 0, 0, 0, 0); } this.reset(); }
}

// ================================================================ the Carnival jester: stilts that step over the traffic and bounce, music that makes a whole street dance, a cannon full of confetti
const TALL = 3, PARTY = 6.5, TACT = .36, DANCE = 26;
class Stilts extends Gift {
  get aims() { return true; }
  constructor(scene, mat) { super(scene); this.over = this.lifts = true; this.keep = .98; const g = stilt(); this.poles = [0, 1].map(() => { const o = new THREE.Mesh(g, mat); o.castShadow = true; o.frustumCulled = false; o.visible = false; return o; }); this.gun = new THREE.Mesh(popper(), mat); this.gun.visible = false; this.gun.frustumCulled = false; }
  reset() { super.reset(); this.k = this.ph = this.hop = this.dip = 0; this.was = true; this.aim = null; this.step = 0; this.party = 0; this.rest2 = 0; this.beat = 0; this.n = 0; }
  get rides() { return true; }
  /** F: the stilts. Q: the music. */
  move(h) { super.toggle(h); }
  toggle(h) { if (this.party > 0) { this.party = 0; this.rest2 = this.rested = .6; h.ev.push(['jingle', .5]); return; } if (this.rest2 > 0) return; this.party = PARTY; this.beat = 0; this.n = 0; h.ev.push(['jingle', 1]); }
  start(h) { this.was = true; this.ph = .25; h.ev.push(['boing', .8]); }
  stop(h) { const v = h.speed; super.stop(h); if (v > 7.2 && h.mode === 'ground') { h.vx *= 7.2 / v; h.vz *= 7.2 / v; } h.ev.push(['boing', .4]); }
  tick(dt, h, i, dx, dz, want, o) {
    const v = h.speed, top = this.air ? 36 : i.run ? 30 : 17, a = want ? Math.atan2(-dz, dx) : h.a, press = i.jump && !this.was; this.was = i.jump;
    const left = this.steer(h, a, (this.air ? 2.3 : lerp(5.5, 2.6, smooth(3, 20, v))) * want + 1e-3, dt), turn = abs(left) > 2.1 && v > 5, to = turn ? 2 : want * top, k = to > v ? (this.air ? 10 : 26) : turn ? 44 : want ? 9 : 26, n = v + clamp(to - v, -k * dt, k * dt); if (v > .2) { h.vx *= n / v; h.vz *= n / v; } else if (want) { h.vx = cos(h.a) * n; h.vz = -sin(h.a) * n; h.face(a, 7, dt); } else h.vx = h.vz = 0;
    if (this.air) { h.vy -= (i.jump && h.vy > 0 ? 17 : h.vy > 0 ? 34 : 25) * dt; return; } h.vy = 0; if (press || i.jump && this.hop) { h.vy = max(27, this.hop); this.air = true; if (want) { const s = max(h.speed, 30); h.vx = cos(h.a) * s; h.vz = -sin(h.a) * s; } this.tread(h, o, 0, .5); h.ev.push(['boing', clamp(.5 + h.vy / 50)]); } this.hop = 0;      // springs: one push throws him over a house, letting go of Space brings him down sooner, held he goes on from landing to landing, each a little higher
  }
  wall(h, vn) { if (vn < -5) h.ev.push(['knock', clamp(-vn / 20)]); }
  land(h, v, o) { this.hop = clamp(v + 3, 27, 36); this.dip = min(1, v / 26); this.tread(h, o, 0, clamp(v / 26)); if (v > 15) h.shock(clamp((v - 10) / 60) * .8, o, h, true); }
  /** Where a stilt comes down people jump aside and a car gets a dent. */
  tread(h, o, side, k) { const x = h.x + sin(h.a) * side, z = h.z + cos(h.a) * side; o.people?.blast(x, h.y, z, 1.5 + 2 * k, 6 + 6 * k, null, h.vx * .3, h.vz * .3); const T = o.traffic; if (T) { for (const q of [...T.parked.near(x, z, 1.9, [])]) T.parked.push(q, j() * 2, j() * 2, j(), 3 + 4 * k); T.cars.forEach((c, q) => { if (c.on && (c.x - x) ** 2 + (c.z - z) ** 2 < 3.6 && abs(c.y - h.y) < 3) T.push(q, j() * 2, j() * 2, j(), 3 + 4 * k); }); } h.ev.push(['stilt', .35 + .6 * k]); this.dust = [x, z, k]; }
  /** Right mouse: a cone of confetti that blows the street clear. */
  click(h, o, yaw, pitch) { if (this.wait > 0 || h.mode === 'sit' || h.landT > 0) return; this.wait = this.rest = .9; this.arm = 0; this.aim = [o, yaw, pitch]; }
  hands(h, set) {
    const d = smooth(0, .4, this.party) * (this.arm > .7 ? 1 : 0); if (d > 0) { const q = (1 - this.beat / TACT) * PI, u = this.n & 1 ? 1 : -1; set('aL', 2.5 + .35 * u * sin(q), d); set('aR', 2.5 - .35 * u * sin(q), d); set('oL', .35, d); set('oR', .35, d); set('eL', .5, d); set('eR', .5, d); set('twist', .25 * u * sin(q), d); }
    if (this.arm > .7) return; const t = this.arm, e = smooth(0, .07, t) * smooth(.7, .48, t), k = smooth(.10, .14, t) * smooth(.40, .14, t); set('aR', 1.42 + .45 * k, e); set('eR', .10 + .5 * k, e); set('oR', .05, e); set('yR', 0, e); set('wR', 0, e); set('aL', 1.25, e); set('eL', .7, e); set('oL', -.25, e); set('twist', .15, e);
  }
  pose(h, q, t) {
    const v = h.speed, e = smooth(.4, 4, v), A = e * lerp(.34, .56, smooth(5, 19, v)), c = cos(this.ph * TAU), s = sin(this.ph * TAU), sw = Math.sin(t * 1.9) * .05; if (this.air) { const u = clamp(h.vy / 14, -1, 1); Object.assign(q, { hold: 0, lean: -.06, head: -.06 * u, hL: .34 + .16 * u, kL: -.62 - .3 * u, hR: .10 - .1 * u, kR: -.55 - .35 * u, sL: .14, sR: .14, fL: -.2, fR: -.2, aL: .5 + .5 * u, aR: .5 + .5 * u, oL: 1.35, oR: 1.35, eL: .3, eR: .3, twist: 0, tip: 0 }); return 12; }
    const lift = b => max(0, b) * e, d = .55 * this.dip; Object.assign(q, { hold: 0, lean: -.05 - .12 * smooth(6, 20, v), head: .06, hL: A * s + .30 * lift(c) + d, kL: -.10 - .62 * lift(c) - 2 * d, hR: -A * s + .30 * lift(-c) + d, kR: -.10 - .62 * lift(-c) - 2 * d, sL: .05, sR: .05, fL: 0, fR: 0, aL: .10 - .55 * e * s, aR: .10 + .55 * e * s, oL: lerp(.85, .50, e) + sw, oR: lerp(.85, .50, e) - sw, eL: .45, eR: .45, twist: .12 * e * s, tip: 0 }); return 26;
  }
  draw(dt, h, o, M) {
    const W = h.world, on = this.on && h.mode === 'gift', v = h.speed, K = h.size, m = h.m, p = h.p; this.wait -= dt; this.arm += dt; this.dip = damp(this.dip, 0, 9, dt);
    const cap = W.coverAt(h.x, h.z) && W.roofAt(h.x, h.z) > h.y + 2 ? W.groundY(h.x, h.z) + W.headroom(h.x, h.z) : 1e9, room = min(cap, W.lidY(h.x, h.z, h.y)) - h.y, want = on ? clamp((room - 2.5) / TALL, .1, 1) : 0; this.k = damp(this.k, want, on ? 8 : 12, dt); if (!on && this.k < .02) this.k = 0;      // under a bridge they slide in
    const L = TALL * this.k, a = m.hip - m.knee, d = (q, k, s) => (a * cos(q) + (m.knee + L) * cos(q + k)) * cos(s); this.up = on ? (max(d(p.hL, p.kL, p.sL), d(p.hR, p.kR, p.sR)) - m.hip) * K : L * K;
    this.poles.forEach((q, i) => { const B2 = m.B[i ? 'shinR' : 'shinL']; if (q.parent !== B2) { B2.add(q); q.position.set(.012, -m.knee + .035, 0); } q.visible = this.k > 0; q.scale.set(1, max(.01, this.k), 1); });
    if (on && !this.air && v > .4) { const A = lerp(.34, .56, smooth(5, 19, v)) * smooth(.4, 4, v), was = this.ph; this.ph += v * dt / (4 * (a + m.knee + L) * K * sin(max(.12, A))); if (Math.floor(was * 2 + .5) !== Math.floor(this.ph * 2 + .5)) this.tread(h, o, (this.step ^= 1) ? .16 : -.16, smooth(8, 20, v) * .35); }
    if (this.dust && M) { const [x, z, k] = this.dust; this.dust = null; for (let n = 0; n < 4 + 14 * k; n++) { const q = random() * TAU; M.puff(x, h.y + .1, z, cos(q) * (1 + 5 * k), .6 + k, sin(q) * (1 + 5 * k), .2, .9 + k, .7, .22, 1, h.y); } }
    const G = this.gun, FR = m.B.foreR; if (G.parent !== FR) { FR.add(G); G.position.set(.03, -.36, .0); G.rotation.z = -PI / 2; } G.visible = this.arm < .7; if (this.aim && this.arm > .10) { const [q, yaw, pitch] = this.aim; this.aim = null; this.blow(h, q, yaw, pitch, M); }
    this.rest2 = max(0, this.rest2 - dt); if (this.party > 0) { this.party -= dt; if ((this.beat -= dt) <= 0) { this.beat += TACT; this.tact(h, o, M); } if (this.party <= 0) this.rest2 = this.rested = 3; }
  }
  /** One beat: whoever stands in the street dances, the cars hop along. */
  tact(h, o, M) {
    const n = this.n++, low = n % 2 === 0, T = o.traffic; h.ev.push([low ? 'oom' : 'pah', 1, n]); o.people?.dance(h.x, h.y, h.z, DANCE, TACT * 2.5); if (T && low) { const up = (x, z, y) => abs(y - h.y) < 6 && (x - h.x) ** 2 + (z - h.z) ** 2 > 2 ? 3.4 + 1.2 * random() : 0; for (const q of T.parked.near(h.x, h.z, 17, []).sort(() => random() - .5).slice(0, 9)) { const k = up(T.parked.X[q], T.parked.Z[q], T.parked.Y[q]); if (k) T.parked.push(q, 0, 0, j() * 2.4, k); } T.cars.forEach((c, q) => { if (c.on && (c.x - h.x) ** 2 + (c.z - h.z) ** 2 < 400) { const k = up(c.x, c.z, c.y); if (k) T.push(q, 0, 0, j() * 2.4, k); } }); }
    if (M) for (let i = 0; i < 22; i++) { const a = random() * TAU, r = 1.5 + 9 * random(); M.puff(h.x + cos(a) * r, h.y + 6 + 3 * random(), h.z + sin(a) * r, j() * 2, 0, j() * 2, .10, .12, 3, 1, 6, h.y); }
  }
  blow(h, o, yaw, pitch, M) {
    const c = cos(yaw), s = -sin(yaw), T = o.traffic, W = h.world, y = h.y, FAR = 15; h.ev.push(['pop', 1]); let free = 1.5; while (free < FAR && !W.solidAt(h.x + c * free, y + 1.4, h.z + s * free)) free += .5; const hit = (ux, uz) => ux * c + uz * s > .78; o.people?.blast(h.x, y, h.z, free + 1, 17, hit, c * 9, s * 9);
    const kick = (x, z, yy, f) => { const dx = x - h.x, dz = z - h.z, d = hypot(dx, dz) || 1; if (d > free + 2.5 || abs(yy - y) > 4 || !(hit(dx / d, dz / d) || d < 3 && dx * c + dz * s > 0)) return; const k = 1.15 - .6 * d / FAR; f((dx / d * .5 + c * .7) * 15 * k, (dz / d * .5 + s * .7) * 15 * k, j() * 6, 4 + 6 * k); }; if (T) { for (const q of [...T.parked.near(h.x, h.z, free + 2.5, [])]) kick(T.parked.X[q], T.parked.Z[q], T.parked.Y[q], (...v) => T.parked.push(q, ...v)); T.cars.forEach((q, n) => { if (q.on) kick(q.x, q.z, q.y, (...v) => T.push(n, ...v)); }); }
    const F = W.furniture; if (F) for (let d = 2; d < free; d += 4) for (const q of [...F.near(h.x + c * d, h.z + s * d)]) { const p = F.colliders[q], dx = p.x - h.x, dz = p.z - h.z, l = hypot(dx, dz) || 1; if (p.light && !p.gone && l < free && hit(dx / l, dz / l)) { F.knock(p.i, c * 14, s * 14); p.gone = true; } }
    if (h.mode === 'ground') { h.vx -= c * 2.5; h.vz -= s * 2.5; } if (M) { const m = h.m.B.foreR.localToWorld(B.set(.04, -.72, 0)); for (let i = 0; i < 120; i++) { const a = yaw + j() * .75, v = 8 + 26 * random() ** .7, e = clamp(pitch, -.2, .5) + .10 + .38 * random(); M.puff(m.x, m.y, m.z, cos(a) * cos(e) * v, sin(e) * v, -sin(a) * cos(e) * v, .07, .10 + .06 * random(), 2 + 1.6 * random(), 1, 6, h.y); } }
  }
  hide() { this.gun.visible = false; for (const q of this.poles) q.visible = false; this.reset(); }
}

// ================================================================ the Paper person: folds the city, flies as a paper plane, sends a whirlwind of pages down the street
const SHEETS = 220, FOLDED = 2.02, AHEAD = 24, WHIRL = 3.0;
class Paper extends Gift {
  get aims() { return true; } get world() { return this.F; } get rides() { return this.on; }
  constructor(scene, mat) {
    super(scene); this.keep = .97; this.F = { on: false, k: 0, t: 0, s: 0, y: 0, d: [1, 0], n: 0 }; this.plane = new THREE.Mesh(plane(), mat); this.plane.castShadow = true; this.plane.frustumCulled = false; this.plane.visible = false; this.plane.rotation.order = 'YZX'; scene.add(this.plane);
    this.pages = new THREE.InstancedMesh(page(), mat, SHEETS); this.pages.frustumCulled = false; this.pages.visible = false; scene.add(this.pages); this.bits = Array.from({ length: SHEETS }, (_, i) => ({ u: (i + .5) / SHEETS, q: random() * TAU, r: .75 + .5 * random(), s: 4 + 7 * random(), e: random() * TAU }));
  }
  reset() { super.reset(); this.k = this.roll = this.tilt = 0; this.aim = null; this.storm = null; }
  /** Q: the street ahead folds up, with everything on it. Again: flat. */
  toggle(h) { const f = this.F; if (f.on) { f.on = false; h.ev.push(['fold', .6]); return; } f.on = true; f.t = 12; f.fresh = f.k < .02; h.ev.push(['fold', 1]); h.ev.push(['say', 1, 0, 0, 'The city folds up ahead of you, Q flattens it']); }
  /** Goes on in the car as well: w is who he is at the moment. The hinge stays ahead of him, so the street rolls out under his feet. */
  pulse(dt, h, w, o) {
    const f = this.F; if (!f.on && !f.k) return 1; if (f.fresh) { const a = h.on ? h.view ?? h.a : w.a; f.fresh = false; f.d = [cos(a), -sin(a)]; f.s = AHEAD; f.x = w.x; f.z = w.z; f.y = h.world.groundY(w.x, w.z); } const W = h.world, [dx, dz] = f.d; f.t -= dt; if (f.on && f.t < 0) { f.on = false; h.ev.push(['fold', .6]); } f.k = clamp(f.k + (f.on ? dt / 2.6 : -dt / 1.5));
    f.s -= (w.x - f.x) * dx + (w.z - f.z) * dz; f.x = w.x; f.z = w.z; f.s = max(12, f.s + (AHEAD - f.s) * (1 - exp(-3.5 * dt))); f.y = damp(f.y, W.groundY(w.x, w.z), 2.5, dt); const a = FOLDED * smooth(0, 1, f.k), hx = w.x + dx * f.s, hz = w.z + dz * f.s; U.uFold.value.set(hx, hz, f.y, f.k > 0 ? max(a, .0021) : 0); U.uFoldD.value.set(dx, dz);
    const T = o?.traffic; if (f.on && T && a > .5 && (f.n -= dt) < 0) { f.n = .30; const c = [...T.parked.near(hx + dx * 62, hz + dz * 62, 66, [])]; for (let i = 0; i < 7 && c.length; i++) { const q = c.splice(random() * c.length | 0, 1)[0], s = (T.parked.X[q] - hx) * dx + (T.parked.Z[q] - hz) * dz; if (s > 2) { const v = 7 + 9 * sin(min(a, s / 62)); T.parked.push(q, -dx * v + j() * 3, -dz * v + j() * 3, j() * 3, 1.5); } } T.cars.forEach((q, i) => { const s = (q.x - hx) * dx + (q.z - hz) * dz; if (q.on && s > 20 && s < 120 && random() < .25) T.push(i, -dx * 14, -dz * 14, j() * 2, 1.5); }); }      // whatever is loose slides down
    return 1;
  }
  /** F: a paper plane. He takes off at once, later Space does. */
  move(h) { if (this.on) { this.stop(h); h.ev.push(['rustle', .8]); return; } if (h.landT > 0) return; super.toggle(h); this.air = true; const s = max(h.speed, 15); h.vx = cos(h.a) * s; h.vz = -sin(h.a) * s; h.vy = max(h.vy, 11); this.lift = .45; h.ev.push(['rustle', 1]); h.ev.push(['say', 1, 0, 0, 'Look up or down to steer, Space climbs, F ends it']); }
  tick(dt, h, i, dx, dz, want) {
    const W = h.world, v = h.speed, a = want ? Math.atan2(-dz, dx) : h.a, left = this.steer(h, a, 2.3 * want + 1e-3, dt), p = i.pitch || 0, high = h.y - W.baseY(h.x, h.z, h.y); this.lift = max(0, (this.lift || 0) - dt);
    const to2 = this.lift > 0 ? 11 : i.jump ? i.run ? 21 : 15 : i.duck ? -20 : want ? clamp((p + .16) * v * 1.1, -22, 13) - .6 : -1.2; h.vy += (min(to2, (120 - high) * 2) - h.vy) * (1 - exp(-3.4 * dt));
    const top = (i.run ? 40 : 26) * (want || i.jump ? 1 : .7) + max(0, -h.vy) * .7, n = v + clamp(top - v, -7 * dt, (i.run ? 18 : 12) * dt); if (v > .2) { h.vx *= n / v; h.vz *= n / v; } else { h.vx = cos(h.a) * n; h.vz = -sin(h.a) * n; } this.air = true;
  }
  /** Along a wall the wind carries him up and over. */
  wall(h, vn) { h.vy = max(h.vy, min(13, 5 - vn * .5)); this.lift = .12; if (vn < -6) h.ev.push(['rustle', .5]); }
  land(h, v) { const s = h.speed; h.mode = 'ground'; this.air = false; if (s > 7.2) { h.vx *= 7.2 / s; h.vz *= 7.2 / s; } h.ev.push(['rustle', .6]); }
  /** Right mouse: pages from everywhere gather and run down the street as a whirlwind. */
  click(h, o, yaw) { if (this.wait > 0 || h.mode === 'sit' || h.landT > 0) return; this.wait = this.rest = 1.5; this.arm = 0; this.aim = [o, yaw]; }
  hands(h, set) { if (this.arm > .7) return; const t = this.arm, e = smooth(0, .07, t) * smooth(.7, .42, t), u = smooth(.05, .20, t); for (const S of 'LR') { set('a' + S, lerp(-.5, 1.65, u), e); set('e' + S, lerp(.9, .10, u), e); set('o' + S, lerp(.5, .18, u), e); } set('lean', lerp(.05, -.20, u), e); }
  pose(h, q) { Object.assign(q, { hold: 0, lean: -1.2, head: .5, aL: 2.9, aR: 2.9, oL: .1, oR: .1, eL: .1, eR: .1, hL: .05, hR: .05, kL: -.05, kR: -.05 }); return 14; }
  draw(dt, h, o, M) {
    const fly = this.on && h.mode === 'gift', P = this.plane; this.wait -= dt; this.arm += dt; this.k = damp(this.k, fly ? 1 : 0, fly ? 13 : 15, dt); this.hum = fly ? .10 + .25 * smooth(15, 45, h.speed) : 0;
    P.visible = this.k > .03; if (P.visible) { const c = this.k; h.m.root.scale.multiplyScalar(max(.001, 1 - c * 1.06)); this.roll = damp(this.roll, -this.lean * .85, 7, dt); this.tilt = damp(this.tilt, Math.atan2(h.vy, max(8, h.speed)) * .8, 7, dt); P.position.set(h.x, h.y + h.yo + .95, h.z); P.rotation.set(this.roll + (1 - c) * 5, h.a, this.tilt + sin(U.uTime.value * 5) * .02); P.scale.set(.25 + .75 * c, .25 + .75 * c, c); if (M && h.speed > 24 && random() < dt * 20) { const s = random() < .5 ? -1 : 1, a = h.a; M.puff(h.x - cos(a) * 1.4 + sin(a) * s * 1.25, h.y + 1.15, h.z + sin(a) * 1.4 + cos(a) * s * 1.25, 0, 0, 0, .05, .30, .5, .16, 0, h.y - 60); } }
    if (this.aim && this.arm > .12) { const [q, yaw] = this.aim, c = cos(yaw), s = -sin(yaw); this.aim = null; this.storm = { o: q, x: h.x + c * 2.6, z: h.z + s * 2.6, y: h.y, c, s, t: 0, v: 24, hit: 0, had: new Map() }; h.ev.push(['whirl', 1]); }
    const S = this.storm, G = this.pages; G.visible = !!S; if (!S) return; S.t += dt; const W = h.world, gone = S.t - WHIRL, big = smooth(0, .5, S.t); if (gone < 0) {
      const x = S.x + S.c * S.v * dt, z = S.z + S.s * S.v * dt; if (W.solidAt(x + S.c * 1.2, S.y + 1.6, z + S.s * 1.2)) S.v = 0; else { S.x = x; S.z = z; } S.y = damp(S.y, W.floorAt(S.x, S.z, S.y + 1.2), 12, dt);
      if ((S.hit -= dt) < 0) { S.hit = .09; const T = S.o.traffic, go = (id, x, z, push) => { if (S.t - (S.had.get(id) ?? -9) < .5) return; const dx = x - S.x, dz = z - S.z, d = hypot(dx, dz) || 1; if (d > 4.8) return; S.had.set(id, S.t); push(-dz / d * 9 + S.c * 11, dx / d * 9 + S.s * 11, (random() < .5 ? -1 : 1) * (3 + 3 * random()), 8 + 3 * random()); };      // round and round and up
        if (T) { for (const q of [...T.parked.near(S.x, S.z, 4.8, [])]) go(q, T.parked.X[q], T.parked.Z[q], (...v) => T.parked.push(q, ...v)); T.cars.forEach((c, q) => { if (c.on) go('c' + q, c.x, c.z, (...v) => T.push(q, ...v)); }); } S.o.people?.blast(S.x, S.y, S.z, 4.6, 11, null, S.c * 7, S.s * 7); if ((S.n = (S.n || 0) + 1) % 3 === 0) h.shock(.24, S.o, { x: S.x, y: S.y, z: S.z }, true); if (M) M.dust(S.x, S.y, S.z, 3, 4, 1.4, .13); } }
    else if (gone > 1.7) { this.storm = null; G.visible = false; return; }
    const g = max(0, gone), n = this.bits; for (let i = 0; i < SHEETS; i++) { const b = n[i], u = (b.u + S.t * .35) % 1, a = b.q + S.t * (11 - 6 * u) - g * 4, r = (.45 + 4.4 * u ** 1.25) * b.r * big + g * (2 + 3 * b.r), y = max(.05, (13 * u) * big - g * (2.2 + 3.2 * b.r)), k = big * (g > 1.1 ? max(0, 1 - (g - 1.1) / .6) : 1) * (1.1 + .9 * b.r); R.set(b.e + S.t * b.s, a * 1.3, b.q + S.t * b.s * .7); m4.makeRotationFromEuler(R).scale(A.setScalar(max(k, .001))).setPosition(S.x + cos(a) * r, S.y + y, S.z + sin(a) * r); G.setMatrixAt(i, m4); } G.instanceMatrix.needsUpdate = true;
  }
  /** In the car the city stays folded. */
  ride(h) { if (this.on) this.stop(h); this.plane.visible = this.pages.visible = false; this.reset(); }
  hide() { this.plane.visible = this.pages.visible = false; Object.assign(this.F, { on: false, k: 0 }); U.uFold.value.w = 0; this.reset(); }
}
// ================================================================ the Ink artist: draws the world as a comic, dashes along brush strokes, drops words that weigh tons
const WORDS = [['RUMMS!', '#ffd21c', '#e0261c'], ['ZACK!', '#35c2f0', '#fff6dc'], ['B\u00c4M!', '#ff5a1f', '#ffe14a'], ['KRACH!', '#f3e9d2', '#d81e2c'], ['WUMMS!', '#8ee04a', '#fff6dc'], ['PENG!', '#ff4f9a', '#fff38a']], DASH = .30, RUSH = 84;
/** A jagged star with a word in it. */
function word(i) {
  const [t, back, ink] = WORDS[i], c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d'), star = k => { g.beginPath(); for (let n = 0; n < 34; n++) { const a = n / 34 * TAU, r = (n % 2 ? .74 + .06 * sin(n * 5 + i) : .96 + .04 * sin(n * 3 + i)) * k; g.lineTo(256 + cos(a) * 250 * r, 128 + sin(a) * 122 * r); } g.closePath(); };
  star(1); g.fillStyle = '#0c0a10'; g.fill(); star(.94); g.fillStyle = back; g.fill(); g.save(); star(.94); g.clip(); g.fillStyle = 'rgba(0,0,0,.13)'; for (let y = 0; y < 256; y += 13) for (let x = (y / 13 & 1) * 6.5; x < 512; x += 13) { g.beginPath(); g.arc(x, y, 1 + 4.2 * y / 256, 0, TAU); g.fill(); } g.restore();
  g.translate(256, 134); g.transform(1, -.07, -.12, 1, 0, 0); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; let s = 130; do g.font = `900 ${s -= 4}px Impact, "Arial Black", sans-serif`; while (g.measureText(t).width > 350); g.lineWidth = 26; g.strokeStyle = '#0c0a10'; g.strokeText(t, 5, 6); g.fillStyle = ink; g.fillText(t, 0, 0); const m = new THREE.CanvasTexture(c); m.anisotropy = 4; m.onUpdate = () => { c.width = c.height = 1; m.onUpdate = null; }; return m;
}
class Ink extends Gift {
  get aims() { return true; } get world() { return this.W; } get crowd() { return this.W.on; } get rides() { return this.dash > 0; } get over() { return this.dash > 0; } get large() { return false; }
  constructor(scene) {
    super(scene); this.keep = .95; this.W = { on: false, r: 0 }; this.late = new Map(); this.chain = 0; this.tex = []; this.next = 0; const L = { uL: U.uFogSky, uS: U.uFogSun, uNight: U.uNight, uFold: U.uFold, uFoldD: U.uFoldD };
    this.cards = Array.from({ length: 7 }, () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 1).translate(0, .5, 0), new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...L, t: { value: null } }, vertexShader: 'varying vec2 vQ; void main() { vQ = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }', fragmentShader: 'varying vec2 vQ; uniform sampler2D t; uniform vec3 uL, uS; uniform float uNight; void main() { vec4 c = texture2D( t, gl_FrontFacing ? vQ : vec2( 1. - vQ.x, vQ.y ) ); if ( c.a < .5 ) discard; gl_FragColor = vec4( pow( c.rgb, vec3( 2.2 ) ) * ( uL * 1.1 + uS * .5 + .05 * uNight ), 1. ); }' })); m.visible = false; m.frustumCulled = false; m.t = 9; scene.add(m); return m; });
    const g = new THREE.PlaneGeometry(1, 2, 36, 6).translate(.5, 0, 0); this.strokes = Array.from({ length: 5 }, () => { const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uL: U.uFogSky, a: { value: new THREE.Vector3() }, b: { value: new THREE.Vector3() }, age: { value: 9 }, seed: { value: 0 } },
      vertexShader: 'uniform vec3 a, b; uniform float seed; varying vec3 vQ; varying float near; void main() { vec3 d = b - a; float l = length( d ), u = position.x; vec3 p = a + d * u; p.y += sin( u * 7. + seed ) * .10 * l / 24. * ( 1. - u ); vec3 s = normalize( cross( d, abs( d.y ) > .93 * l ? vec3( 1., 0., 0. ) : vec3( 0., 1., 0. ) ) + 1e-5 ); vQ = vec3( u * l, position.y, u ); near = smoothstep( 4.6, 1.8, distance( cameraPosition, p ) ); p += s * position.y * .46 * ( .45 + .55 * smoothstep( 0., .14, u ) ) * sqrt( 1. - pow( u, 14. ) ); gl_Position = projectionMatrix * viewMatrix * vec4( p, 1. ); }',
      fragmentShader: `uniform vec3 uL; uniform float age, seed; varying vec3 vQ; varying float near; float h( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); } float n( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3. - 2. * f ); return mix( mix( h( i ), h( i + vec2( 1., 0. ) ), f.x ), mix( h( i + vec2( 0., 1. ) ), h( i + 1. ), f.x ), f.y ); }
        void main() { float s = vQ.y, hair = n( vec2( vQ.x * .28 + seed, s * 15. ) ) * .7 + n( vec2( vQ.x * .9, s * 34. + seed ) ) * .3, dry = .12 + .20 * vQ.z + age * 1.15 + near * .8; if ( abs( s ) > .80 + .20 * n( vec2( vQ.x * 1.7, seed + sign( s ) ) ) || hair < dry ) discard; gl_FragColor = vec4( vec3( .006, .006, .010 ) + uL * .035 * hair, 1. ); }` })); m.visible = false; m.frustumCulled = false; scene.add(m); return m; });
  }
  reset() { super.reset(); this.dash = this.left = this.k = this.held = this.hit = this.pop = 0; this.n = 3; this.was = true; this.aim = null; this.s = null; }
  /** Q: everything becomes a drawing, spreading out from him. Goes on in the car. */
  toggle(h) { const w = this.W; w.on = !w.on; w.t = 0; h.ev.push(['scribble', 1]); h.ev.push(['say', 1, 0, 0, w.on ? 'Comic rules: touch a car and it flies, and the houses jump. Q ends it' : 'Back to the real world']); }
  pulse(dt, h, me, o) { this.words(dt, h, me); if (this.W.on) this.touch(dt, h, me, o); if (!h.on) this.pop -= dt; this.lull = (this.lull || 0) - dt; for (const q of U.uHop.value) q.z += dt; const w = this.W; { const W = h.world, in_ = W.roomAt?.(me.x, me.z, me.y + .3), high = me.y - W.groundY(me.x, me.z) > 3; U.uSway.value = damp(U.uSway.value, !w.on || in_ ? 0 : high ? .15 : 1, 5, dt); if (!w.on && U.uSway.value < .002) U.uSway.value = 0; } /* up on a roof and indoors it would swing through the camera */ if (!w.on && !w.r) return 1; w.t = (w.t || 0) + dt; w.r = w.on ? min(6000, 1 + 26 * w.t + 130 * w.t ** 3) : max(0, min(w.r, 900) * exp(-5 * dt) - 8 * dt); U.uInk.value.set(me.x, me.y + 1, me.z, w.r); return 1; }
  /** Something was hit hard: while the world is drawn, a word stands over it. */
  /** All houses around jump, the nearest first. */
  hop(x, z, s) { const n = this.hops = ((this.hops || 0) + 1) % 3; if (this.lull > 0) return; this.lull = .22; U.uHop.value[n].set(x, z, 0, s); }
  boom(x, y, z, k) { if (!this.W.on) return; if (this.chain > 0 && this.o) { this.chain--; this.hop(x, z, .45); this.knock(x, y, z, 7.5, (X, Z, d) => [(X - x) / d * 11, (Z - z) / d * 11, 7 + 3 * random()]); } if (this.pop > 0) return; this.pop = .09; this.card(x + j() * 2, y + 1.2 + random(), z + j() * 2, 1.2 + 1.5 * k, 0, .75); }
  /** Comic rules: a car he so much as brushes flies away with a bang, on foot, on the bike and in the car. Where it comes down it sets off the next ones, eight in a row at most. */
  touch(dt, h, me, o) {
    this.o = o; for (const [k, t] of this.late) if (t < dt) this.late.delete(k); else this.late.set(k, t - dt); const v = hypot(me.vx, me.vz); if (v < 1 || !o?.traffic || h.on && h.mode === 'sit') return; const c = me.vx / v, s = me.vz / v, foot = h.on, big = foot ? 15 : max(17, v * 1.15), R = foot ? 2.9 + min(1.5, v * .05) : 4.4 + min(2.5, v * .07);
    if (this.knock(me.x, me.y, me.z, R, (X, Z, d) => { const u = (X - me.x) / d, w = (Z - me.z) / d; return u * c + w * s < .1 ? null : [(c * .8 + u * .5) * big, (s * .8 + w * .5) * big, 8 + 4 * random()]; }, 3.6)) { this.chain = 8; this.hop(me.x, me.z, .65); h.ev.push(['ram', .7]); h.ev.push(['boing', .5]); }
    if (v > 3 && o.people?.near(me.x, me.z, foot ? 1.3 : 3, this.who ||= []).length) o.people.blast(me.x, me.y, me.z, foot ? 1.6 : 3.4, 9, null, c * 7, s * 7);
  }
  /** Throws every car within r that how(x, z, distance) gives a speed for, each at most once in 0.7 s. */
  knock(x, y, z, r, how, size) {
    const T = this.o.traffic, P = T.parked; let n = 0; const hit = (key, X, Y, Z, push) => { const d = hypot(X - x, Z - z) || .1; if (d > r || abs(Y - y) > 2.6 || this.late.has(key)) return; const q = how(X, Z, d); if (!q) return; this.late.set(key, .7); push(q[0], q[1], j() * 7, q[2]); n++; if (size) this.card(X, Y + 1.6, Z, size, 0, .8); };
    for (const i of [...P.near(x, z, r, [])]) if (!P.held.has(i)) hit('p' + i, P.X[i], P.Y[i], P.Z[i], (...a) => P.push(i, ...a)); T.cars.forEach((q, i) => { if (q.on && q.state !== 3) hit(i, q.x, q.y, q.z, (...a) => T.push(i, ...a)); }); return n;
  }
  card(x, y, z, size, drop, life, a) { const m = this.cards[this.next++ % 7], i = random() * 6 | 0; m.material.uniforms.t.value = this.tex[i] ??= word(i); Object.assign(m, { t: 0, drop, life, size, at: [x, y, z], a, tip: j() * .22 }); m.visible = true; return m; }
  move(h) { this.on = !this.on; this.was = true; h.ev.push(['brush', .5]); h.ev.push(['say', 1, 0, 0, this.on ? 'Brush out: Space dashes where you look, hold it for more' : 'Brush away']); }
  /** Space with the brush out: a dash along the line he looks, three in a row, then one every 0.6 s. */
  feel(dt, h, i) {
    const free = h.mode === 'ground' || h.mode === 'air' || h.mode === 'gift'; this.held = i.jump ? this.held + dt : 0; const press = i.jump && !this.was; this.was = i.jump; if (h.mode === 'ground') this.n = 3; else this.n = min(3, this.n + dt / .6); if (!this.on || !free || this.dash > 0 || h.landT > 0 || !i.jump || !press && this.held < DASH + .10 || this.n < 1) return;
    this.n--; this.held = .01; const low = h.mode === 'ground', yaw = h.view ?? h.a, p = clamp((i.pitch || 0) + .24, low ? .14 : -1.3, 1.35); this.d = [cos(yaw) * cos(p), sin(p), -sin(yaw) * cos(p)]; this.dash = DASH; [h.vx, h.vy, h.vz] = this.d.map(v => v * RUSH); h.mode = 'gift'; this.air = true; h.big = false; h.hold = h.charge = 0; h.rollT = 9; h.a = yaw; const s = this.strokes[this.sn = ((this.sn || 0) + 1) % 5], u = s.material.uniforms; this.s = s; u.a.value.set(h.x, h.y + .04, h.z); u.b.value.copy(u.a.value); u.age.value = 0; u.seed.value = random() * 50; s.visible = true; h.ev.push(['brush', 1]);
  }
  tick(dt, h, i, dx, dz, want, o) {
    const d = this.d; this.dash -= dt; h.vx = d[0] * RUSH; h.vy = d[1] * RUSH; h.vz = d[2] * RUSH; h.face(Math.atan2(-d[2], d[0]), 30, dt); const T = o.traffic; if ((this.hit -= dt) < 0) { this.hit = .03; o.people?.blast(h.x, h.y, h.z, 2.2, 9, null, d[0] * 9, d[2] * 9); if (T) { const y = h.y; for (const q of [...T.parked.near(h.x, h.z, 2.5, [])]) if (abs(T.parked.Y[q] - y) < 2.6) T.parked.push(q, d[0] * 13, d[2] * 13, j() * 4, 5); T.cars.forEach((c, q) => { if (c.on && abs(c.y - y) < 2.6 && (c.x - h.x) ** 2 + (c.z - h.z) ** 2 < 7) T.push(q, d[0] * 13, d[2] * 13, j() * 4, 5); }); } }
    if (this.dash <= 0) this.end(h, .30);
  }
  end(h, k) { this.dash = 0; this.air = false; h.mode = 'air'; h.big = true; h.vx *= k; h.vz *= k; h.vy = clamp(h.vy * k, -20, 11); h.rollT = 9; }
  wall(h, vn) { if (vn < -20) { h.ev.push(['splash', .5]); this.splat = 16; this.end(h, .2); h.vy = max(h.vy, 5); } }
  land(h) { this.end(h, .35); h.mode = 'ground'; h.vy = 0; const s = h.speed; if (s > 9) { h.vx *= 9 / s; h.vz *= 9 / s; } }
  /** Right mouse: a word as big as a bus comes down where he looks. */
  click(h, o, yaw, pitch) { if (this.wait > 0 || h.mode === 'sit' || h.landT > 0) return; this.wait = this.rest = 1.0; this.arm = 0; const p = this.look(h, o, yaw, pitch, 75), c = cos(yaw), s = -sin(yaw); this.card(p.x - c * .6, p.y, p.z - s * .6, 11.5, 1, 1.35, Math.atan2(-c, -s)).o = o; h.ev.push(['brush', .8]); }
  hands(h, set) { if (this.arm > .75) return; const t = this.arm, e = smooth(0, .06, t) * smooth(.75, .45, t), u = smooth(.10, .24, t); set('aR', lerp(2.9, .8, u), e); set('eR', lerp(.9, .08, u), e); set('oR', .15, e); set('aL', lerp(.2, -.4, u), e); set('twist', lerp(-.45, .40, u), e); set('lean', lerp(.10, -.22, u), e); }
  pose(h, q) { Object.assign(q, { hold: 0, lean: -.42, head: .22, hL: 1.05, kL: -1.25, hR: .25, kR: -1.05, sL: .10, sR: .16, fL: .20, fR: .55, aL: -.75, aR: -.55, oL: .75, oR: .95, eL: .25, eR: .20, twist: -.25, tip: 0 }); return 26; }      // skates on the wet stroke
  draw(dt, h, o, M) {
    this.wait -= dt; this.arm += dt; this.pop -= dt; const go = this.dash > 0; this.k = damp(this.k, go ? 1 : 0, go ? 30 : 9, dt); this.up = h.up = this.k > .02 ? -sag(h.p, h.m) * h.size * this.k : 0;
    if (go && this.s) { this.s.material.uniforms.b.value.set(h.x + this.d[0] * .5, h.y + h.yo + .03, h.z + this.d[2] * .5); if (M && random() < dt * 40) M.puff(h.x + j(), h.y + .2 * random(), h.z + j(), j() * 2, 1, j() * 2, .10, .16, .7, .95, 3, h.y - 30); } for (const s of this.strokes) if (s.visible) { const u = s.material.uniforms.age; if (!go || s !== this.s) u.value += dt; if (u.value > .9) s.visible = false; }
    if (this.splat && M) { for (let n = 0; n < this.splat; n++) M.puff(h.x + j(), h.y + 1 + j(), h.z + j(), j() * 7, 3 * random(), j() * 7, .12, .22, .9, .95, 3, h.y - 20); } this.splat = 0;
  }
  /** The words, also while he drives. */
  words(dt, h, me) {
    for (const m of this.cards) if (m.visible) {
      m.t += dt; const t = m.t, F = m.drop ? .20 : 0, q = t - F; if (q > m.life) { m.visible = false; continue; } if (m.drop && q >= 0 && !m.hit) { m.hit = true; this.pop = .35; const [x, y, z] = m.at; h.shock(.82, m.o, { x, y, z }); h.ev.push(['slamword', 1]); if (this.W.on) { this.hop(x, z, .85); this.chain = 8; } } else if (q < 0) m.hit = false;
      const k = q < 0 ? 1.35 - .35 * t / F : 1, out = smooth(m.life, m.life - .16, q), b = q < 0 ? 0 : exp(-7 * q) * cos(q * 30), s = m.size / 2 * k * out * (m.drop ? 1 : smooth(0, .07, q) * (1 + .35 * exp(-9 * q))); m.position.set(m.at[0], m.at[1] + (q < 0 ? 17 * (1 - (t / F) ** 2) : 0) + (m.drop ? 0 : q * .8), m.at[2]); m.scale.set(s * (1 + .22 * b), s * (1 - .30 * b), 1); m.rotation.set(0, m.a ?? Math.atan2(me.x - m.at[0], me.z - m.at[2]), m.tip + b * .10);
    }
  }
  /** In the car the world stays drawn, only the brush goes away. */
  ride(h) { if (this.on) this.on = false; if (this.dash > 0) this.end(h, .3); for (const m of this.strokes) m.visible = false; this.reset(); }
  hide() { for (const m of [...this.cards, ...this.strokes]) m.visible = false; Object.assign(this.W, { on: false, r: 0 }); U.uInk.value.w = U.uSway.value = 0; this.reset(); }
}
// ================================================================ the Living shadow: a pool that swallows cars, a flat shape that glides over streets and walls, a hand out of the ground
const POOL = 13, MOST = 14, UNDER = 3.4;
class Shade extends Gift {
  get aims() { return true; } get rides() { return this.on; } get over() { return this.on; } get hauls() { return !!this.P; } get crowd() { return true; }
  constructor(scene, mat) {
    super(scene); this.keep = .98; this.scene = scene; const glsl = 'float h( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); } float n( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3. - 2. * f ); return mix( mix( h( i ), h( i + vec2( 1., 0. ) ), f.x ), mix( h( i + vec2( 0., 1. ) ), h( i + 1. ), f.x ), f.y ); }', flat = { transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
    const g = new THREE.BufferGeometry(), N = this.N = [14, 44], P = [], I = []; for (let r = 0; r <= N[0]; r++) for (let a = 0; a < N[1]; a++) { const q = r / N[0] * 1.25, t = a / N[1] * TAU; P.push(cos(t) * q, 0, sin(t) * q); if (r) { const u = (r - 1) * N[1], v = r * N[1], b = (a + 1) % N[1]; I.push(u + a, v + a, u + b, u + b, v + a, v + b); } } g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
    this.pool = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...flat, uniforms: { uTime: U.uTime, uNight: U.uNight, k: { value: 0 } }, vertexShader: 'varying vec2 vQ; void main() { vQ = position.xz; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4( position, 1. ); }',
      fragmentShader: `varying vec2 vQ; uniform float uTime, uNight, k; ${glsl} void main() { float r = length( vQ ), a = atan( vQ.y, vQ.x ), e = n( vec2( a * 5., uTime * .8 ) ) * .16 + n( vec2( a * 14. + 9., uTime * 1.6 ) ) * .07, d = k * ( 1.06 - e ) - r; if ( d < 0. ) discard; float q = a + 2.2 * log( r + .05 ), s = n( vec2( cos( q ), sin( q ) ) * 4. + vec2( r * 7. + uTime * .9, 3. ) ) * .62 + n( vec2( cos( q ), sin( q ) ) * 13. + vec2( r * 21. + uTime * 1.5, 7. ) ) * .38, rim = exp( - d * 38. ); vec3 c = ( vec3( .30, .05, .85 ) * ( rim * 1.3 + pow( s, 6. ) * .8 ) ) * mix( 1., .4, uNight ); gl_FragColor = vec4( c, smoothstep( 0., .03, d ) * .985 ); }` })); this.pool.visible = false; this.pool.frustumCulled = false; this.pool.renderOrder = 13; scene.add(this.pool);
    this.shape = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 2.6).rotateX(-PI / 2).translate(-.6, 0, 0), new THREE.ShaderMaterial({ ...flat, uniforms: { uTime: U.uTime, uNight: U.uNight, k: { value: 0 }, v: { value: 0 }, ph: { value: 0 } }, vertexShader: 'varying vec2 vQ; void main() { vQ = vec2( position.x, position.z ); vec4 q = modelViewMatrix * vec4( position, 1. ); gl_Position = projectionMatrix * q; float l = length( q.xyz ); vec4 c = projectionMatrix * vec4( q.xyz * ( 1. - min( .45, l * .3 ) / l ), 1. ); gl_Position.z = c.z / c.w * gl_Position.w; }',      // drawn over kerbs and window sills
      fragmentShader: `varying vec2 vQ; uniform float uTime, uNight, k, v, ph; ${glsl} float cap( vec2 p, vec2 a, vec2 b, float r, float q ) { vec2 d = p - a, e = b - a; float t = clamp( dot( d, e ) / dot( e, e ), 0., 1. ); return length( d - e * t ) - mix( r, q, t ); }
        void main() { vec2 p = vQ; p.y += ( n( vec2( p.x * 2.2 + uTime * 5., 3. ) ) - .5 ) * .11 * smoothstep( 1., -2., p.x ); float s = sin( ph ) * .22, d = cap( p, vec2( 2.02, 0. ), vec2( 2.26, 0. ), .27, .14 );      // head and hood, trunk, arms, cloak, and a tail of smoke
          d = min( d, cap( p, vec2( 1.55, 0. ), vec2( .55, 0. ), .44, .30 ) ); d = min( d, cap( p, vec2( 1.55, .30 ), vec2( 1.15 + s, .84 ), .17, .12 ) ); d = min( d, cap( p, vec2( 1.15 + s, .84 ), vec2( 1.80 + s, 1.06 ), .12, .04 ) ); d = min( d, cap( p, vec2( 1.55, -.30 ), vec2( 1.15 - s, -.84 ), .17, .12 ) ); d = min( d, cap( p, vec2( 1.15 - s, -.84 ), vec2( 1.80 - s, -1.06 ), .12, .04 ) );
          d = min( d, cap( p, vec2( .7, 0. ), vec2( -.9 - 1.5 * v, 0. ), .30, .68 - .20 * v ) ); float f = n( vec2( p.x * 3. + uTime * 7. * ( .3 + v ), p.y * 7. ) ); d += f * .34 * smoothstep( -.2, -2.8, p.x ) + ( 1. - k ) * .9; float a = smoothstep( .03, -.05, d ); if ( a < .01 ) discard; float rim = smoothstep( -.085, .0, d ) * a, eye = smoothstep( .035, .015, length( ( p - vec2( 2.14, .09 * sign( p.y ) ) ) * vec2( 1., .6 ) ) ); a *= .985; gl_FragColor = vec4( vec3( .30, .05, .85 ) * rim * .8 * mix( 1., .4, uNight ) + vec3( .9, .6, 1.2 ) * eye, a ); }` })); this.shape.visible = false; this.shape.frustumCulled = false; this.shape.renderOrder = 14; scene.add(this.shape); this.sq = new THREE.Quaternion();
    const [arm, fingers] = claw(); this.hand = new THREE.Mesh(arm, mat); this.tips = new THREE.Mesh(fingers, mat); for (const o of [this.hand, this.tips]) { o.castShadow = true; o.frustumCulled = false; } this.tips.position.set(.05, 5.05, 0); this.hand.add(this.tips); this.hand.rotation.order = 'YZX'; this.hand.visible = false; scene.add(this.hand);
  }
  reset() { super.reset(); this.P = null; this.H = null; this.k = this.ph = this.rest2 = this.smoke = 0; this.was = true; this.aim = null; this.held = []; this.back = []; this.cast = 9; }
  /** Q: the street turns black and everything on it goes down. Again, or after a while: it all comes back up. */
  toggle(h) {
    if (this.P) { if (!this.P.out) this.P.stay = 0; return; } if (this.rest2 > 0 || h.landT > 0) return; const W = h.world, a = h.view ?? h.a, x = h.x + cos(a) * 8, z = h.z - sin(a) * 8, p = this.pool.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, W.groundY(x + p.getX(i) * POOL, z + p.getZ(i) * POOL) + .05); p.needsUpdate = true; this.pool.position.set(x, 0, z); this.pool.scale.set(POOL, 1, POOL);
    this.P = { x, z, y: W.groundY(x, z), t: 0, grab: .15, stay: 3.4, out: 0, n: 0 }; this.cast = 0; h.ev.push(['swallow', 1]); h.ev.push(['say', 1, 0, 0, 'The pool swallows what stands on it, Q spits it out']);
  }
  move(h) { super.toggle(h); }
  start(h) { this.was = true; h.ev.push(['shade', 1]); h.ev.push(['say', 1, 0, 0, 'Flat as a shadow: under cars, up walls. Space jumps out, F ends it']); }
  stop(h) { const v = h.speed; super.stop(h); if (v > 7.2 && h.mode === 'ground') { h.vx *= 7.2 / v; h.vz *= 7.2 / v; } h.ev.push(['shade', .6]); }
  tick(dt, h, i, dx, dz, want, o) {
    const v = h.speed, top = i.run ? 36 : 23, a = want ? Math.atan2(-dz, dx) : h.a, press = i.jump && !this.was; this.was = i.jump; const left = this.steer(h, a, (this.air ? 1.8 : lerp(8, 3.4, smooth(4, 34, v))) * want + 1e-3, dt), turn = abs(left) > 2.1 && v > 5, to = turn ? 3 : want * top, k = to > v ? (this.air ? 8 : 34) : turn ? 60 : want ? 10 : 26, n = v + clamp(to - v, -k * dt, k * dt); if (v > .2) { h.vx *= n / v; h.vz *= n / v; } else if (want) { h.vx = cos(h.a) * n; h.vz = -sin(h.a) * n; h.face(a, 9, dt); } else h.vx = h.vz = 0;
    if (this.air) { h.vy -= (i.jump && h.vy > 0 ? 17 : 27) * dt; return; } h.vy = 0; if (press) { this.air = true; h.vy = 17; this.burst = 14; h.ev.push(['shade', .8]); }
    if ((this.hit = (this.hit || 0) - dt) < 0 && v > 9) { this.hit = .06; const T = o.traffic; o.people?.blast(h.x, h.y, h.z, 1.3, 5, null, h.vx * .2, h.vz * .2); if (T) for (const q of [...T.parked.near(h.x, h.z, 1.8, [])]) if (abs(T.parked.Y[q] - h.y) < 1) T.parked.push(q, 0, 0, j() * 1.5, 3.2); }      // cars hop when he slips through below
  }
  /** A wall is only another floor. */
  wall(h, vn, ux, uz) { if (vn < -3 && h.world.wallAt(h.x - ux * (h.R + .3), h.z - uz * (h.R + .3), h.y + 1) && !h.world.roomAt?.(h.x, h.z, h.y)) { h.mode = 'climb'; h.climbT = 0; h.dash = max(24, -vn * 1.1); h.keep = .9; h.vy = max(h.vy, 14); h.ev.push(['shade', .4]); } }
  land(h, v, o) { this.burst = 8; if (v > 22) h.shock(clamp((v - 12) / 50) * .7, o); h.ev.push(['shade', .5]); }
  click(h, o, yaw, pitch) { if (this.wait > 0 || h.mode === 'climb' || h.mode === 'sit' || h.landT > 0) return; this.wait = this.rest = 1.15; this.arm = 0; const p = this.look(h, o, yaw, pitch, 70), c = cos(yaw), s = -sin(yaw), d = max(12, hypot(p.x - h.x, p.z - h.z)), x = h.x + c * (d - 5), z = h.z + s * (d - 5); this.H = { o, t: 0, x, z, y: h.world.floorAt(x, z, p.y + 1.5), a: yaw, c, s, hit: false }; h.ev.push(['shade', 1]); }
  hands(h, set) { const q = this.cast; if (q < 1) { const e = smooth(0, .15, q) * smooth(1, .7, q); for (const S of 'LR') { set('a' + S, lerp(.2, 1.35, smooth(0, .5, q)), e); set('o' + S, .85, e); set('e' + S, .15, e); } set('lean', .10, e); return; } if (this.arm > .8) return; const t = this.arm, e = smooth(0, .07, t) * smooth(.8, .5, t), u = smooth(.30, .44, t); set('aR', lerp(2.95, .55, u), e); set('eR', lerp(.5, .05, u), e); set('oR', .25, e); set('twist', lerp(-.3, .35, u), e); set('lean', lerp(.10, -.26, u), e); }
  pose(h, q) { const u = clamp(h.vy / 14, -1, 1); Object.assign(q, { hold: 0, lean: -.20, head: -.05, hL: .70 + .2 * u, kL: -1.15, hR: .10, kR: -.75, aL: .2 - .5 * u, aR: .2 - .5 * u, oL: 1.15, oR: 1.15, eL: .35, eR: .35, twist: 0, tip: 0 }); return 13; }
  draw(dt, h, o, M) {
    const T = this.T = o.traffic || this.T, W = h.world, up = this.on && h.mode === 'climb', flat = up || this.on && h.mode === 'gift' && !this.air; this.wait -= dt; this.arm += dt; this.cast += dt; this.rest2 -= dt; this.k = damp(this.k, flat ? 1 : 0, flat ? 15 : 12, dt); this.hum = flat ? .14 * smooth(3, 30, up ? abs(h.vy) : h.speed) : 0;
    if (M && (this.smoke += dt * (flat ? 26 : 12)) > 1) { this.smoke = 0; const a = random() * TAU, r = .25 + .2 * random(); M.puff(h.x + cos(a) * r, h.y + (flat ? .1 : .2 + 1.5 * random() ** 2), h.z + sin(a) * r, j(), .5 + .6 * random(), j(), .22, .55, .9, .32, 3, h.y - 30); } if (this.burst && M) { for (let n = 0; n < this.burst; n++) { const a = random() * TAU; M.puff(h.x + cos(a) * .5, h.y + .2, h.z + sin(a) * .5, cos(a) * 4, 2 + 4 * random(), sin(a) * 4, .3, .8, .8, .7, 3, h.y - 30); } } this.burst = 0;
    const F = this.shape; F.visible = this.k > .03; if (F.visible) {      // the flat figure lies on whatever is under him, or on the wall
      const k = this.k, u = F.material.uniforms, v = up ? abs(h.vy) : h.speed; h.m.root.scale.multiplyScalar(max(.001, 1 - k * 1.05)); this.ph += v * dt * .55; u.k.value = k; u.v.value = damp(u.v.value, smooth(4, 30, v) * (up ? .5 : 1), 6, dt); u.ph.value = this.ph; const c = cos(h.a), s = -sin(h.a);
      if (up) { A.set(0, 1, 0); C.set(h.nx, 0, h.nz).normalize(); F.position.set(h.x - h.nx * (h.R - .07), h.y + .6, h.z - h.nz * (h.R - .07)); } else { const y = (d, e) => W.floorAt(h.x + c * d - s * e, h.z + s * d + c * e, h.y + .8), q = clamp((y(1, 0) - y(-1, 0)) / 2, -1.6, 1.6), w = clamp((y(0, .6) - y(0, -.6)) / 1.2, -1.6, 1.6); A.set(c, q, s).normalize(); B.set(-s, w, c).normalize(); C.crossVectors(B, A).normalize(); F.position.set(h.x, h.y + h.yo + .06, h.z); } B.crossVectors(A, C).normalize(); m4.makeBasis(A, C, B); Q.setFromRotationMatrix(m4); this.sq.slerp(Q, 1 - exp(-16 * dt)); F.quaternion.copy(this.sq); }
    const H = this.H, G = this.hand; G.visible = !!H; if (H) {
      H.t += dt; const t = H.t, rise = smooth(0, .26, t), fall = smooth(.34, .46, t) ** 1.6, gone = smooth(.85, 1.15, t), b = -.32 * smooth(.12, .32, t) * (1 - fall) + 1.50 * fall; G.position.set(H.x, H.y - 7.6 * (1 - rise) - 2.2 * gone + .25 * fall, H.z); G.rotation.set(0, H.a, -b); G.scale.setScalar(1 - .5 * gone); this.tips.rotation.z = -(.75 * (1 - fall) * smooth(.05, .3, t) - .12 * fall); if (M && random() < dt * 40) M.puff(H.x + j() * 2, H.y + .2, H.z + j() * 2, j() * 3, 3, j() * 3, .5, 1.3, 1, .6, 3, H.y - 30);
      if (t > .45 && !H.hit) { H.hit = true; const x = H.x + H.c * 5.2, z = H.z + H.s * 5.2, y = W.floorAt(x, z, H.y + 1.5); h.shock(.92, H.o, { x, y, z }); if (M) for (let n = 0; n < 24; n++) { const a = random() * TAU; M.puff(x + cos(a) * 2, y + .3, z + sin(a) * 2, cos(a) * 9, 2 + 4 * random(), sin(a) * 9, .6, 1.8, 1.1, .75, 3, y - 30); } } if (t > 1.15) this.H = null; }
    const P = this.P, D = this.pool; D.visible = !!P; if (!T) return; if (P) {
      P.t += dt; const u = D.material.uniforms.k; if (!P.out) { u.value = smooth(0, .75, P.t); if ((P.stay -= dt) < 0) { P.out = .001; h.ev.push(['erupt', 1]); } else if (P.stay > .6 && (P.grab -= dt) < 0 && this.held.length < MOST) { P.grab = .055; const c = T.pull(P.x, P.y, P.z, POOL * u.value * .92, () => true, 0); if (c) { c.t = 0; c.y0 = c.y; c.w = j() * 1.2; c.q = j(); this.held.push(c); } } for (const c of this.held) { c.t += dt; const f = smooth(0, 1.0, c.t), e = .35 * dt * (1 - f); this.put(c, c.x + (P.x - c.x) * e, c.y0 - UNDER * f, c.z + (P.z - c.z) * e, c.a + c.w * dt, .55 * sin(f * PI) + .2 * f, c.q * f); } if (M && random() < dt * 22) { const a = random() * TAU, r = POOL * u.value * sqrt(random()); M.puff(P.x + cos(a) * r, P.y + .2, P.z + sin(a) * r, 0, 1.4, 0, .5, 1.5, 1.4, .35, 3, P.y - 30); } }
      else { P.out += dt; if ((P.spit = (P.spit ?? 0) - dt) < 0 && this.held.length) { P.spit = .045; this.spit(this.held.shift(), P, M, h); } if (P.out > .05 && !P.bang) { P.bang = true; h.shock(.9, o, { x: P.x, y: P.y, z: P.z }); if (M) for (let n = 0; n < 50; n++) { const a = random() * TAU, r = 8 * random(); M.puff(P.x + cos(a) * r, P.y + .3, P.z + sin(a) * r, cos(a) * 4, 7 + 15 * random(), sin(a) * 4, .8, 2.4, 1.3, .8, 3, P.y - 30); } } u.value = 1 - smooth(.35, 1.1, P.out); if (P.out > 1.15 && !this.held.length) { this.P = null; this.rest2 = this.rested = 2; } } }
  }
  put(c, x, y, z, a, p, r) { Object.assign(c, { x, y, z, a, p, r }); this.T.put(c); }
  /** One car comes up again, high and turning. Where a house stands by now, it takes the next free place. */
  spit(c, P, M, h) { const T = this.T, q = T.free(c.x, c.z) ? c : T.spot(c.x, c.z, P.y), dx = q.x - P.x, dz = q.z - P.z, d = hypot(dx, dz) || 1, v = 4 + 5 * random(); this.put(c, q.x, h.world.groundY(q.x, q.z) + .2, q.z, c.a, 0, 0); T.give(c, dx / d * v, dz / d * v, 13 + 7 * random(), j() * 6); }
  hide() { this.pool.visible = this.shape.visible = this.hand.visible = false; if (this.T) for (const c of this.held) { const p = this.T.free(c.x, c.z) ? c : this.T.spot(c.x, c.z, c.y0); this.T.give(Object.assign(c, { x: p.x, z: p.z, y: c.y0, p: 0, r: 0 }), 0, 0, 0, 0); } this.reset(); }
}
export const GIFTS = { 'Spring spirit': Wave, 'Printen giant': Roll, 'Bronze emperor': Horse, Clockmaker: Clock, 'Magnet mechanic': Magnet, 'Carnival jester': Stilts, 'Paper person': Paper, 'Ink artist': Ink, 'Living shadow': Shade };
