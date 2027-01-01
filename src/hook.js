// The Roof runner's hook: finds a roof edge to hold on to, swings on the rope, draws it. In the left hand the same iron is the fork of a slingshot that shoots coal.
import * as THREE from 'three';
import { U, clamp, lerp, smooth, damp, margin } from './common.js';
import { grapple } from './bodies.js';

const { sin, cos, hypot, abs, min, max, exp, PI } = Math, TAU = PI * 2, UP = new THREE.Vector3(0, 1, 0), A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3(), P = new THREE.Vector3(), N = 20, M = 5;
const wrap = a => a - TAU * Math.round(a / TAU), SHOT = 190, FAR = 150;      // the hook flies this fast; the coal reaches this far

export class Hook {
  constructor(scene, mat) {
    const g = new THREE.BufferGeometry(), n = N * M, c = [], k = [], ix = []; for (let i = 0; i < n; i++) { c.push(.50, .36, .20); k.push(.85, 0, 1); } for (let i = 0; i < N - 1; i++) for (let j = 0; j < M; j++) { const a = i * M + j, b = i * M + (j + 1) % M; ix.push(a, b, a + M, b, b + M, a + M); }
    for (const a of ['position', 'normal']) g.setAttribute(a, new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aC', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('aK', new THREE.Float32BufferAttribute(k, 3)); g.setIndex(ix);
    this.rope = new THREE.Mesh(g, mat); this.iron = new THREE.Mesh(grapple(), mat); for (const o of [this.rope, this.iron]) { o.frustumCulled = false; o.castShadow = true; o.visible = false; scene.add(o); }
    // the mark on the house: where the hook would hold
    this.mark = new THREE.Mesh(new THREE.RingGeometry(.62, 1, 28), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false, uniforms: { uL: U.uFogSky, uA: { value: 0 } }, vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }', fragmentShader: 'uniform vec3 uL; uniform float uA; void main() { gl_FragColor = vec4( vec3( 1., .74, .30 ) * ( dot( uL, vec3( .3, .6, .1 ) ) * 3.2 + .02 ), uA ); }' })); this.mark.frustumCulled = false; this.mark.visible = false; this.mark.renderOrder = 40; scene.add(this.mark);
    { const g = new THREE.IcosahedronGeometry(.075, 0), n = g.attributes.position.count; g.setAttribute('aC', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(.022), 3)); g.setAttribute('aK', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => i % 3 ? i % 3 - 1 : .8), 3)); this.coal = [0, 1, 2].map(() => { const o = new THREE.Mesh(g, mat); o.visible = false; o.castShadow = true; scene.add(o); return o; }); }
    this.out = false; this.used = 0; this.fork = new THREE.Vector3(); this.at = new THREE.Vector3(); this.pivot = new THREE.Vector3(); this.head = new THREE.Vector3(); this.hand = new THREE.Vector3(); this.spot = new THREE.Vector3(); this.reset();
  }
  reset() { this.on = ''; this.k = 0; this.loose = 9; this.wait = 0; this.w = this.wl = 0; this.len = 0; this.t = 0; this.seen = 0; this.flow = this.land = 0; this.grip = this.loaded = this.aims = this.go = this.was = false; this.bend = this.ws = 0; this.snap = 9; this.stones = []; }
  /** Roof edges one can see from here, above and ahead: the best one to swing on, or null. wide: also far to the side, far away or low. */
  find(h, yaw, wide) {
    const w = h.world, y0 = h.y + 1.7; let best = null, top = 0;
    for (const k of wide ? WIDE : AHEAD) {
      const c = cos(yaw + k), s = -sin(yaw + k); let high = wide ? .10 : .30;      // everything behind a steeper roof edge is hidden
      for (let d = 5; d < (wide ? 90 : 62); d += 1.5) {
        const x = h.x + c * d, z = h.z + s * d; if (margin(x, z) < 14) break; const r = w.roofAt(x, z) - .25, e = (r - y0) / d; if (r - y0 < (wide ? 2.5 : 4.5) || e <= high) continue; high = e; let a = d - 1.5, b = d; for (let n = 0; n < 4; n++) { const m = (a + b) / 2; if (w.roofAt(h.x + c * m, h.z + s * m) - .25 - y0 > (r - y0) * .8) b = m; else a = m; }
        const up = min(r - y0, 24), v = (1 - .50 * min(1.6, abs(k))) * smooth(wide ? 0 : 3, 11, up) * smooth(4, 14, b) * (1 - .85 * smooth(15, 48, b)) * (1 - .5 * smooth(1.2, 2.6, up / b)); if (v > top) { top = v; best = [h.x + c * b, y0 + up, h.z + s * b, k]; }
      }
    }
    return best;
  }
  /** Space held with the hook out: from roof edge to roof edge, towards where he looks. Every swing in a row makes him faster. */
  hold(h, dt, a, free) {
    this.grip = true; if (this.on === 'swing' || h.mode === 'air') { const v = h.speed, now = v > 1 ? Math.atan2(-h.vz, h.vx) : a, k = now + clamp(wrap(a - now), -dt, dt) * (.5 + 1.3 * this.flow); h.vx = cos(k) * v; h.vz = -sin(k) * v; }
    if (this.on || !free) return; if (h.mode === 'air') { this.land = 0; if (h.vy < 4 && !this.wait && !this.swing(h, a, true)) this.wait = .05; }
    else if (h.mode === 'ground' && (this.land += dt) > .07) { const v = max(h.speed, 12 + 8 * this.flow), b = h.speed > 6 ? Math.atan2(-h.vz, h.vx) : a; h.vx = cos(b) * v; h.vz = -sin(b) * v; h.vy = 11 + 3 * this.flow; h.mode = 'air'; h.big = true; h.rollT = 9; h.landT = 0; h.lead *= -1; h.ev.push(['leap', .1]); }      // touched the street: bounces on
  }
  /** Right click while Space is held, once after every swing: the speed he has collected throws him up over the roofs. */
  get ready() { return this.grip && this.loaded; }
  sling(h, a) { const f = this.flow, v = max(h.speed, 22) + 4 + 6 * f; h.vx = cos(a) * v; h.vz = -sin(a) * v; h.vy = 23 + 14 * f; this.on = ''; this.loose = 1e-3; this.wait = .9; this.loaded = false; this.used++; this.flow = f * .5; h.mode = 'air'; h.big = true; h.flipT = 0; h.spins = 2 + Math.round(f); h.soot = 1.5; h.ev.push(['sling', .4 + .6 * f]); }
  /** Throws the hook at the best roof edge. */
  swing(h, yaw, wide) {
    const q = this.find(h, yaw) || wide && this.find(h, yaw, true); if (!q) return false; const [x, y, z, k] = q, d = hypot(x - h.x, z - h.z); this.at.set(x, y, z);
    // the rope leads to the house, but he swings round a point over the street, so that the arc goes where he looks and not into the wall
    const c = cos(yaw), s = -sin(yaw), e = max(d * cos(k), wide ? 8 : 0); this.pivot.set(lerp(h.x + c * e, x, .16), y, lerp(h.z + s * e, z, .16)); this.len = hypot(this.pivot.x - h.x, y - h.y - 1.9, this.pivot.z - h.z); this.throw('swing', h); h.mode = 'swing'; h.big = false; h.hold = h.charge = 0; return true;
  }
  throw(on, h) { this.on = on; this.k = this.t = this.rise = 0; this.loose = 0; this.far = max(4, hypot(this.at.x - h.x, this.at.y - h.y - 1.5, this.at.z - h.z)); h.ev.push(['hook', 1]); }
  /** Right mouse: pulls the band of the slingshot back for as long as it is held, and shoots when it is let go. A short click shoots as well. */
  slingshot(dt, h, o, yaw, pitch, ray) {
    const can = !this.on && !this.grip && !h.next; if (ray && !this.was && can && h.mode !== 'climb') { this.aims = true; this.go = false; this.bend = 0; } this.was = ray; if (!this.aims) return; if (!can || h.mode === 'climb') { this.aims = false; return; } if (!ray) this.go = true;
    h.busy = .4; if (h.mode === 'air') h.face(yaw, 9, dt); if (h.landT > 0 || h.rollT < .8) return; if (this.ws > .5) this.bend = min(1, this.bend + dt / .55);
    A.set(h.x + sin(yaw) * .42, h.y + 1.62, h.z + cos(yaw) * .42); D.set(cos(yaw) * cos(pitch), sin(pitch), -sin(yaw) * cos(pitch)); const t = h.cast(o, A, D, 1.2, FAR); this.spot.copy(D).multiplyScalar(t.d).add(A);
    if (this.go && this.bend > .35 && this.ws > .85) { const d = this.fork.distanceTo(this.spot), k = this.bend; this.stones.push({ from: this.fork.clone(), to: this.spot.clone(), t: 0, T: d / (60 + 60 * k), k, up: d * .025 }); if (this.stones.length > 3) this.stones.shift(); this.aims = false; this.snap = 0; h.ev.push(['shoot', k]); }
  }
  /** Coal on its way, with soot behind it; where it lands everything flies. */
  fly(dt, h, o) {
    for (const s of this.stones) { s.t += dt; const f = min(1, s.t / s.T); P.copy(s.from).lerp(s.to, f); P.y += sin(f * PI) * s.up; h.ev.push(['soot', .45 * s.k, 0, 0, [P.x, P.y, P.z]]); s.at = [P.x, P.y, P.z]; if (f >= 1) { h.shock(.16 + .44 * s.k, o, { x: P.x, y: P.y, z: P.z }); h.ev.push(['coal', s.k, 0, 0, s.at]); } }
    this.stones = this.stones.filter(s => s.t < s.T); this.coal.forEach((c, i) => { const s = this.stones[i]; if (c.visible = !!s) { c.position.set(...s.at); c.rotation.set(s.t * 17, s.t * 11, 0); c.scale.setScalar(1.6); } });
  }
  /** Lets go. kick = how much of a push he gives himself. */
  let(h, kick = 1) {
    if (!this.on) return; const was = this.on; this.on = ''; this.loose = 1e-3; this.wait = .32; if (h.mode !== 'swing') return; h.mode = 'air'; h.big = true; const v = h.speed; if (was === 'swing' && this.k >= 1) { if (this.rise > 0) { this.flow = min(1, this.flow + .2); this.loaded = true; } const k = min(3.5, max(0, 30 + 14 * this.flow - v)) * kick; if (v > 1) { h.vx += h.vx / v * k; h.vz += h.vz / v * k; } h.vy = min(h.vy + 4 * kick * smooth(-6, 4, h.vy), max(h.vy, 19 + 4 * this.flow)); h.ev.push(['leap', .06]); if (h.vy > 9.5 && h.y > h.world.floorAt(h.x, h.z, h.y) + 5) { h.flipT = 0; h.spins = 1; } }
  }
  /** One step on the rope, before the walls push back. */
  tick(dt, h, i, dx, dz, want) {
    const w = h.world; this.t += dt; if (this.k < 1) { h.vy -= 20 * dt; h.vx += dx * want * 9 * dt; h.vz += dz * want * 9 * dt; return; }
    const X = this.pivot.x - h.x, Y = this.pivot.y - h.y - 1.9, Z = this.pivot.z - h.z, d = hypot(X, Y, Z) || 1, low = w.floorAt(this.pivot.x, this.pivot.z, h.y), best = clamp(this.pivot.y - low - 3.3, 5, 26);
    const g0 = w.floorAt(h.x, h.z, h.y); h.vy -= 23 * dt; if (this.t < .9 && X * h.vx + Z * h.vz > 0 && h.y < g0 + 4.5) h.vy += 46 * smooth(4.5, 1.5, h.y - g0) * dt; h.vx += dx * want * 7 * dt; h.vz += dz * want * 7 * dt;
    // the winch takes up what hangs loose, and more until the lowest point of the arc clears the street
    this.len = max(5, min(this.len, d)); if (this.len > best) this.len = max(best, this.len - 17 * dt); if (d > this.len) { const need = min(17, (d - this.len) * 9), r = (h.vx * X + h.vy * Y + h.vz * Z) / d, a = min(need - r, 150 * dt); if (a > 0) { h.vx += X / d * a; h.vy += Y / d * a; h.vz += Z / d * a; } }
    const s = h.speed, f = this.flow; if (s < 25 + 15 * f && s > .5) { const a = (s < 14 ? 16 : 7) * dt / s; h.vx += h.vx * a; h.vz += h.vz * a; } const c = hypot(h.speed, h.vy); if (c > 34 + 14 * f) { const k = (34 + 14 * f) / c; h.vx *= k; h.vy *= k; h.vz *= k; } if (s > 2) h.face(Math.atan2(-h.vz, h.vx), 6, dt);
    { const g = w.floorAt(h.x + h.vx * .12, h.z + h.vz * .12, h.y) + .55; if (h.y < g && g - h.y < 1.5) h.vy = max(h.vy, min(8, (g - h.y) * 9)); }      // never drags him over the cobbles
    const past = -(X * h.vx + Z * h.vz) / (s || 1); this.rise = max(this.rise, h.vy); if (past > 1.5 && (h.vy > s * .62 || past > Y * 1.1 || this.rise > 2 && h.vy < 1) || this.t > 5) this.let(h);      // far enough through the arc: lets go by himself and looks for the next roof
  }
  /** Direction of the rope in the body's own frame: [forwards, up, to the right]. */
  lean(h) { D.copy(this.pivot); D.x -= h.x; D.y -= h.y + 1.3; D.z -= h.z; D.normalize(); const c = cos(h.a), s = sin(h.a); return [D.x * c - D.z * s, D.y, D.x * s + D.z * c]; }
  /** Once a frame: hands on the rope or the slingshot, the rope itself, the mark. */
  draw(dt, h, o, yaw, pitch, elbow) {
    const { m } = h, on = !!this.on, mine = m.name === 'Roof runner', { rope, iron } = this; this.wait = max(0, this.wait - dt); this.snap += dt; this.fly(dt, h, o); if (!mine && !on && this.loose > .3) { rope.visible = iron.visible = this.mark.visible = false; this.ws = 0; this.aims = false; return; }
    if (on) { const was = this.k; this.k = min(1, this.k + dt * SHOT / this.far); if (was < 1 && this.k >= 1) h.ev.push(['clank', 1, 0, 0, [this.at.x, this.at.y, this.at.z]]); } else this.loose += dt;
    const sling = this.aims || this.snap < .28; this.w = damp(this.w, on ? 1 : 0, on ? 22 : 9, dt); this.wl = damp(this.wl, on ? 1 : 0, on ? 16 : 9, dt); this.ws = damp(this.ws, sling && !on ? 1 : 0, sling ? 20 : 9, dt); const { B: J } = m;
    const hand = (s, x, y, z, px, py, pz, w) => { const a = J['arm' + s], q = a.position, E = elbow(x - q.x, y - q.y, z - q.z, -J['fore' + s].position.y, -m.grip[1], px, py, pz); a.quaternion.slerp(Q.setFromEuler(R.set(E[0], E[1], E[2], 'ZXY')), w); J['fore' + s].quaternion.slerp(Q.setFromEuler(R.set(0, 0, E[3], 'ZYX')), w); };
    if (this.w > .01) {
      J.chest.updateWorldMatrix(true, false); A.set(.04, .44, .02); J.chest.localToWorld(A); D.copy(this.at).sub(A).normalize(); J.chest.getWorldQuaternion(Q).invert(); D.applyQuaternion(Q); const { x, y, z } = D;
      hand('R', .04 + x * .60, .44 + y * .60, .02 + z * .60, -.35, -.5, .8, this.w); if (this.wl > .01) hand('L', .04 + x * .43, .44 + y * .43, .02 + z * .43, -.35, -.5, -.8, this.wl);
    }
    const pull = this.aims ? smooth(0, 1, this.bend) : 0, back = on ? 0 : smooth(0, .20, this.loose); rope.visible = iron.visible = false;
    if (this.ws > .01) {      // the left arm straight out with the fork, the right hand back to the cheek
      J.chest.updateWorldMatrix(true, false); D.set(cos(yaw) * cos(pitch), sin(pitch), -sin(yaw) * cos(pitch)); J.chest.getWorldQuaternion(Q).invert(); D.applyQuaternion(Q); const { x, y, z } = D, g = lerp(.50, .02, pull);
      hand('L', .04 + x * .46, .66 + y * .46, -.33 + z * .46, -.1, -.7, -.7, this.ws); hand('R', .04 + x * g, .60 + y * g, lerp(-.06, .20, pull) + z * g, -.4, .1, .9, this.ws);
    }
    if (this.ws > .25 && !on) {
      m.B.foreL.updateWorldMatrix(true, false); m.B.foreR.updateWorldMatrix(true, false); this.fork.set(m.grip[0], m.grip[1], -m.grip[2]).applyMatrix4(m.B.foreL.matrixWorld); this.hand.set(...m.grip).applyMatrix4(m.B.foreR.matrixWorld); D.set(cos(yaw) * cos(pitch), sin(pitch), -sin(yaw) * cos(pitch)); B.crossVectors(D, UP).normalize(); P.crossVectors(B, D);
      iron.visible = true; iron.position.copy(this.fork).addScaledVector(P, .10); iron.quaternion.setFromUnitVectors(X1, P); this.fork.addScaledVector(P, .15);
      if (this.aims || this.snap < .12) { if (!this.aims) this.hand.copy(this.fork).addScaledVector(D, .16 * sin(this.snap * 60) * (1 - this.snap / .12)); this.tube((n, f) => { const e = f < .5 ? -1 : 1, q = f < .5 ? f * 2 : 2 - f * 2; A.copy(this.fork).addScaledVector(B, e * .11); return A.lerp(this.hand, q); }, () => .008); rope.visible = true; }
      if (this.aims) { const c = this.coal[2]; c.visible = true; c.scale.setScalar(.8); c.position.copy(this.hand); }
    } else if (on || this.loose < .20 && this.far > 0) {
      rope.visible = iron.visible = true; m.B.foreR.updateWorldMatrix(true, false); this.hand.set(...m.grip).applyMatrix4(m.B.foreR.matrixWorld); this.head.copy(this.hand).lerp(this.at, on ? this.k : 1 - back); D.copy(this.head).sub(this.hand); const l = D.length() || 1; D.multiplyScalar(1 / l); iron.position.copy(this.head); iron.quaternion.setFromUnitVectors(X1, D); B.crossVectors(D, UP).normalize(); P.crossVectors(B, D);
      const wob = on ? (1 - this.k) * min(1.1, l * .05) + .10 * exp(-9 * max(0, this.t)) * (this.k >= 1 ? 1 : 0) : .35 * back;
      this.tube((n, f) => { const e = sin(f * PI), a = f * 15 - U.uTime.value * 34; return A.copy(this.hand).addScaledVector(D, f * (l - .15)).addScaledVector(B, sin(a) * wob * e).addScaledVector(P, cos(a * .8) * wob * e - (on ? 0 : back * 1.2 * e)); }, f => .015 + f * l * .0008);
    } else if (this.out && mine) { m.B.foreR.updateWorldMatrix(true, false); iron.visible = true; iron.position.set(...m.grip).applyMatrix4(m.B.foreR.matrixWorld); iron.quaternion.setFromUnitVectors(X1, D.set(cos(h.a) * .5, -.8, -sin(h.a) * .5).normalize()); }      // the hook is out: it hangs ready in his hand
    const a = this.mark.material.uniforms.uA; a.value = damp(a.value, this.aims && this.bend > .05 ? .9 : 0, 14, dt); this.mark.visible = a.value > .02;
  }
  /** Lays the rope along a line, B and P across it. */
  tube(line, width) {
    const G = this.rope.geometry.attributes; for (let n = 0; n < N; n++) { const f = n / (N - 1), c = line(n, f), r = width(f); for (let j = 0; j < M; j++) { const q = j / M * TAU, x = cos(q), y = sin(q); G.position.setXYZ(n * M + j, c.x + (B.x * x + P.x * y) * r, c.y + (B.y * x + P.y * y) * r, c.z + (B.z * x + P.z * y) * r); G.normal.setXYZ(n * M + j, B.x * x + P.x * y, B.y * x + P.y * y, B.z * x + P.z * y); } } G.position.needsUpdate = G.normal.needsUpdate = true;
  }
  /** The mark keeps its size in the picture and faces the camera. */
  face(camera) { if (!this.mark.visible) return; this.mark.position.copy(this.spot); this.mark.quaternion.copy(camera.quaternion); this.mark.scale.setScalar(.011 * this.spot.distanceTo(camera.position)); }
  hide() { this.reset(); for (const o of [this.rope, this.iron, this.mark, ...this.coal]) o.visible = false; }
}
const AHEAD = [0, .22, -.22, .46, -.46, .74, -.74, 1.05, -1.05], WIDE = [...AHEAD, 1.35, -1.35, 1.7, -1.7], Q = new THREE.Quaternion(), R = new THREE.Euler(), X1 = new THREE.Vector3(1, 0, 0);
