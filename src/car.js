// The player's car: four-wheel tyre model with suspension at 240 Hz, automatic gearbox, and the visible model.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { get, U, patch, clamp, lerp, smooth, damp, keepIn } from './common.js';
import { hitWalls, hitPost, hitCar } from './collide.js';

const HOLD = 1.95, TAU = Math.PI * 2, GR = 9.81,      // HOLD: tyres grip about twice as hard as real ones, the streets are narrow
  DT = 1 / 240, GEARS = [3.6, 2.25, 1.6, 1.22, .97, .78], FINAL = 3.7, REV = -3.3, CURVE = [[0, 180], [1000, 250], [2000, 380], [3500, 430], [5200, 420], [6500, 360], [7200, 240], [7600, 0]];
const torque = r => { for (let i = 1; i < CURVE.length; i++) if (r < CURVE[i][0]) { const [a, b] = CURVE[i - 1], [c, d] = CURVE[i]; return b + (d - b) * (r - a) / (c - a); } return 0; };
//             0 yard 1 walk 2 green 3 path 4 square 5 water 6 setts 7 minor 8 main 9 inside
const GRIP = [.72, .95, .58, .85, .92, .35, .90, 1.02, 1.06, .9], WET = [.75, .8, .7, .8, .74, 1, .72, .80, .80, .8], DRAG = [.035, .012, .06, .015, .013, .5, .013, .010, .009, .01];

export class Car {
  constructor() {
    Object.assign(this, { x: 0, z: 0, y: 0, a: 0, vx: 0, vz: 0, vy: 0, w: 0, pitch: 0, roll: 0, vp: 0, vr: 0, m: 1460, I: 1750, mu: 1, still: 1, hl: 2.28, hw: 1.0, R: .36, lf: 1.42, lr: 1.42, tr: .86, h: .52, k: 39000, c: 3300, gear: 1, rpm: 900, steer: 0, shift: 0, throttle: 0, brake: 0, slip: 0, air: 0, odo: 0, hits: 0 });
    this.wheels = [0, 1, 2, 3].map(i => ({ f: i < 2 ? 1 : -1, s: i & 1 ? 1 : -1, om: 0, rot: 0, N: 3500, comp: .1, g: 0, slip: 0, code: 8 })); this.ev = { wall: 0, car: 0, light: 0, kerb: 0 }; this.acc = 0; this.fx = 1; this.fz = 0;
  }

  place(x, z, a, world) { Object.assign(this, { x, z, a, vx: 0, vz: 0, vy: 0, w: 0, pitch: 0, roll: 0, vp: 0, vr: 0, gear: 1, steer: 0 }); this.y = world.groundY(x, z) + this.R + .12; for (const w of this.wheels) w.om = 0; this.settle(world); }

  /** Let the springs find their rest position. */
  settle(world) { const { x, z, a } = this; for (let i = 0; i < 260; i++) this.tick({ gas: 0, brake: 0, steer: 0, hand: true }, world); Object.assign(this, { x, z, a, vx: 0, vz: 0, w: 0, gear: 1, odo: 0 }); }

  get speed() { return Math.hypot(this.vx, this.vz); }

  /** input: { gas, brake, steer (-1..1, left positive), hand } */
  step(dt, input, world, others) { this.acc = Math.min(this.acc + dt, .05); while (this.acc >= DT) { this.tick(input, world); this.acc -= DT; } this.contacts(world, others); }

  tick(inp, world) {
    const ca = Math.cos(this.a), sa = Math.sin(this.a), fx = ca, fz = -sa, rx = sa, rz = ca; this.fx = fx; this.fz = fz;
    const vF = this.vx * fx + this.vz * fz, vR = this.vx * rx + this.vz * rz, sp = Math.hypot(vF, vR), beta = sp > 3 ? Math.atan2(-vR, Math.abs(vF)) : 0;
    // steering: quick in town, calm at speed, with a natural counter-steer in a slide
    const ay = GR * HOLD * this.mu * .92, lim = Math.min(.74, Math.atan(2.84 * ay / Math.max(sp * sp, 1)) + .13), tgt = clamp(inp.steer, -1, 1) * lim + (vF > 4 ? clamp(-beta * .62, -.42, .42) * smooth(.05, .16, Math.abs(beta)) : 0), rate = lerp(6, 3, smooth(0, 35, sp)) * (Math.abs(tgt) < Math.abs(this.steer) ? 1.7 : 1);
    this.steer += clamp(tgt - this.steer, -rate * DT, rate * DT); const st = clamp(this.steer, -.76, .76);
    // pedals and direction: brake doubles as reverse once stopped
    let gas = inp.gas, brk = inp.brake; if (this.gear === -1) { [gas, brk] = [brk, gas]; if (vF > -.6 && inp.gas > .05 && inp.brake < .05) this.gear = 1; } else if (vF < .6 && this.still > .3 && inp.brake > .05 && inp.gas < .05) this.gear = -1;      // comes to rest first, then reverses
    this.still = sp < .6 || this.gear < 0 ? this.still + DT : 0;
    this.throttle = damp(this.throttle, gas, 14, DT); this.brake = damp(this.brake, brk, 34, DT);
    // engine and gearbox
    const ratio = (this.gear === -1 ? REV : GEARS[this.gear - 1]) * FINAL, wd = (this.wheels[2].om + this.wheels[3].om) / 2, coupled = Math.abs(wd * ratio) * 9.549, slipRpm = 950 + this.throttle * 2300;
    this.rpm = damp(this.rpm, Math.max(coupled, coupled < slipRpm ? slipRpm : 0, 850), 22, DT); this.shift = Math.max(0, this.shift - DT);
    if (this.gear > 0 && this.shift === 0 && this.air < .2) { const up = lerp(2700, 6900, this.throttle ** 1.3), dn = lerp(1350, 3900, this.throttle ** 1.6); if (coupled > up && this.gear < 6 && this.slip < .75) { this.gear++; this.shift = .2; } else if (coupled < dn && this.gear > 1 && coupled * GEARS[this.gear - 2] / GEARS[this.gear - 1] < 6200) { this.gear--; this.shift = .16; } }
    const drive = this.shift > .05 || this.gear < 0 && vF < -10.5 || inp.hand && this.gear === 1 && sp < 1 ? 0 : (torque(this.rpm) * this.throttle - (1 - this.throttle) * 38 * smooth(900, 3500, this.rpm)) * ratio * .9;
    let FF = 0, FR = 0, M = 0, sumN = 0, pT = 0, rT = 0, maxSlip = 0, contact = 0, drag = 0, muSum = 0;
    for (const w of this.wheels) {
      const lf = w.f > 0 ? this.lf : -this.lr, ls = w.s * this.tr, wx = this.x + fx * lf + rx * ls, wz = this.z + fz * lf + rz * ls, code = world.surfaceAt(wx, wz);
      // a tyre is round: average three samples so kerbs feel like ramps, not steps
      let g = (world.baseY(wx + fx * .16, wz + fz * .16, this.y) + world.baseY(wx, wz, this.y) + world.baseY(wx - fx * .16, wz - fz * .16, this.y)) / 3; if (code === 6 || code === 4) g += Math.sin(wx * 21) * Math.sin(wz * 19) * .0035; if (code === 5) g -= .12;
      const top = this.y + lf * this.pitch - ls * this.roll, comp = this.R + .19 - (top - g), cv = clamp((comp - w.comp) / DT, -4, 4); w.comp = comp; if (Math.abs(g - w.g) > .02 && sp > 2) this.ev.kerb = Math.max(this.ev.kerb, clamp(Math.abs(g - w.g) * 6)); w.g = g; w.code = code;
      const N = comp > 0 ? clamp(comp * this.k + cv * this.c + Math.max(0, comp - .2) * 160000, 0, 30000) : 0; w.N = N; sumN += N; pT += N * lf; rT -= N * ls; if (N > 0) contact++;
      const d = w.f > 0 ? st * (1 + w.s * st * -.12) : 0, cd = Math.cos(d), sd = Math.sin(d), pF = vF + this.w * ls, pR = vR - this.w * lf, vl = pF * cd - pR * sd, vs = pF * sd + pR * cd;
      const snow = U.uSnow.value, mu = GRIP[code] * lerp(1, WET[code], U.uWet.value) * lerp(1, code >= 6 ? .42 : .36, snow) * HOLD * (w.f > 0 ? 1.06 : 1.0), hand = inp.hand && w.f < 0; muSum += mu / HOLD / 4;
      const Td = drive * (w.f > 0 ? .17 : .33), ref = Math.max(Math.abs(vl), 2.2), K = 1 / .10;
      let Tb = this.brake * (w.f > 0 ? 4700 : 2700) + (hand ? 4200 : 0) + (gas < .02 && sp < .4 ? 900 : 0), sx = (w.om * this.R - vl) / ref; if (!hand && sx * Math.sign(vl) < -.14 && sp > 3) Tb *= .25;           // ABS
      // implicit wheel spin: tyre stiffness would explode at low speed otherwise
      const Iw = 1.5, dF = mu * N * K / ref * this.R, F0 = mu * N * clamp(sx * K, -1, 1); let om = w.om + DT * (Td - F0 * this.R) / Iw / (1 + DT * dF * this.R / Iw); const db = DT * Tb / Iw / (1 + DT * dF * this.R / Iw); om = Math.abs(om) <= db ? 0 : om - Math.sign(om) * db; w.om = clamp(om, -260, 260);
      sx = (w.om * this.R - vl) / ref; const sy = -vs / Math.max(Math.abs(vl), 2.2), X = sx / .10, Y = sy / .145, rho = Math.hypot(X, Y) + 1e-6, F = mu * N * (rho < 1 ? rho * (1.9 - .9 * rho) : Math.max(.80, 1 - (rho - 1) * .045));
      let Fl = F * X / rho, Fs = F * Y / rho * (hand ? .62 : 1); const cap = Math.abs(vs) * this.m * .25 / DT * .35; Fs = clamp(Fs, -cap, cap); if (Math.abs(vl) < 1 && Tb > 0 && w.om === 0) Fl = clamp(Fl, -Math.abs(vl) * this.m * .25 / DT * .35, Math.abs(vl) * this.m * .25 / DT * .35);
      const ff = Fl * cd + Fs * sd, fr = -Fl * sd + Fs * cd; FF += ff; FR += fr; M += ff * ls - fr * lf; drag += DRAG[code] * N * (1 + snow);
      w.slip = N > 100 ? clamp((rho - .9) / 3.2) * smooth(1, 5, Math.hypot(vl, vs, w.om * this.R * .4)) : 0; maxSlip = Math.max(maxSlip, w.slip); w.rot += w.om * DT; w.steer = d;
    }
    // rolling and air drag, slope, a little yaw help so slides can be caught
    this.mu = muSum; const dr = Math.min(sp / DT * this.m * .5, drag + .46 * sp * sp + (contact ? this.m * muSum * (this.brake * 5 + (gas < .02 && brk < .05 ? 3 : 0)) : 0)); if (sp > .01) { FF -= dr * vF / sp; FR -= dr * vR / sp; }
    const e = 1.2, y = this.y, sx = (world.baseY(this.x + e, this.z, y) - world.baseY(this.x - e, this.z, y)) / (2 * e), sz = (world.baseY(this.x, this.z + e, y) - world.baseY(this.x, this.z - e, y)) / (2 * e), hold = sp < .25 && gas < .02 && contact ? 0 : 1, gs = contact ? GR * hold : 0;
    this.vx += DT * ((FF * fx + FR * rx) / this.m - sx * gs); this.vz += DT * ((FF * fz + FR * rz) / this.m - sz * gs);
    if (contact && !inp.hand && Math.abs(vF) > 1) { const wt = clamp(vF * Math.tan(st) / 2.84, -ay / Math.abs(vF), ay / Math.abs(vF)); M += (wt - this.w) * this.I * 6 * Math.min(1, this.mu); }      // the nose goes where you steer
    if (contact) { M -= this.w * (900 + sp * 95) * (inp.hand ? .35 : 1); if (Math.abs(beta) > .5 && sp > 6) M -= Math.sign(beta) * (Math.abs(beta) - .5) * 9000; }
    this.w += DT * M / this.I; if (sp < .4 && gas < .02) { this.vx *= .97; this.vz *= .97; this.w *= .94; }
    this.x += this.vx * DT; this.z += this.vz * DT; this.a += this.w * DT;
    this.vy += DT * (sumN / this.m - GR); this.y += this.vy * DT; const slopeP = 0;
    this.vp += DT * (pT + FF * this.h * .34 - this.vp * 1500) / 2100; this.vr += DT * (rT - FR * this.h * .36 - this.vr * 700) / 620; this.pitch = clamp(this.pitch + this.vp * DT, -.6, .6); this.roll = clamp(this.roll + this.vr * DT, -.6, .6);
    const floor = world.baseY(this.x, this.z, this.y) + .3; if (this.y < floor) { this.y = floor; this.vy = Math.max(0, this.vy); }
    this.air = contact ? 0 : this.air + DT; this.slip = damp(this.slip, maxSlip, 20, DT); this.odo += sp * DT; this.beta = beta; this.acF = damp(this.acF || 0, FF / this.m, 8, DT); this.acR = damp(this.acR || 0, FR / this.m, 8, DT);
    const q = keepIn(this.x, this.z, 22); if (q[0] !== this.x) { this.x = q[0]; this.vx *= -.2; this.edge = 1; } if (q[1] !== this.z) { this.z = q[1]; this.vz *= -.2; this.edge = 1; }
  }

  contacts(world, o) {
    const E = this.ev, wall = hitWalls(this, world); if (wall > .6) { E.wall = Math.max(E.wall, clamp(wall / 14)); this.hits++; }
    if (!o) return; const props = o.props; if (props) for (const i of props.near(this.x, this.z)) { const p = props.colliders[i]; if (p.gone || Math.abs(world.groundY(p.x, p.z) - this.y) > 3) continue; const v = hitPost(this, p.x, p.z, p.r, !p.light); if (v < 0) continue; if (p.light) { if (this.speed > .8) { props.knock(p.i, this.vx * 1.05, this.vz * 1.05); p.gone = true; E.light = Math.max(E.light, clamp(this.speed / 14, .2, 1)); this.vx *= .985; this.vz *= .985; } } else if (v > .6) E.wall = Math.max(E.wall, clamp(v / 14)); }
    const T = o.traffic; if (!T) return; const g = { gear: 0 };
    T.cars.forEach((c, i) => { if (Math.abs(c.y - this.y) > 3.5) return; const v = hitCar(this, c); if (v > 0) { T.push(i, c.ix, c.iz, (Math.random() - .5) * v * .15); if (v > .8) E.car = Math.max(E.car, clamp(v / 14)); } });
    if (!this.tmp) this.tmp = [], this.one = {}; const n = T.parked.near(this.x, this.z, 5.5, this.tmp) ?? this.tmp; for (const i of n) { const c = T.parked.get(i, this.one) || this.one; if (Math.abs(c.y - this.y) > 3.5) continue; c.mass = 620;      // easy to shove aside
      c.vx ??= 0; c.vz ??= 0; const v = hitCar(this, c); if (v > 0) { T.parked.push(i, c.ix, c.iz, (Math.random() - .5) * v * .12); if (v > .8) E.car = Math.max(E.car, clamp(v / 14)); } }
  }
}

const PAINT = { Carmine: [.40, .006, .010], Pearl: [.72, .72, .70], Graphite: [.045, .05, .056], 'Öcher Yellow': [.82, .46, .01], Blue: [.012, .07, .30], Green: [.01, .10, .055] };
export const paints = Object.keys(PAINT);

/** An Aachen number plate instead of the sample one. */
function plate() {
  const c = new OffscreenCanvas(512, 128), x = c.getContext('2d'), t = new THREE.CanvasTexture(c); x.fillStyle = '#f4f4f0'; x.fillRect(0, 0, 512, 128); x.strokeStyle = '#16181a'; x.lineWidth = 7; x.strokeRect(5, 5, 502, 118); x.fillStyle = '#0b3f9c'; x.fillRect(9, 9, 48, 110); x.fillStyle = '#fff'; x.font = '700 34px Arial'; x.textAlign = 'center'; x.fillText('D', 33, 108); x.fillStyle = '#ffd400'; for (let i = 0; i < 12; i++) { x.beginPath(); x.arc(33 + Math.cos(i * TAU / 12) * 15, 44 + Math.sin(i * TAU / 12) * 15, 2.6, 0, TAU); x.fill(); }
  x.fillStyle = '#15171a'; x.font = '700 88px "Arial Narrow", "Helvetica Neue", Arial'; x.textAlign = 'left'; x.fillText('AC', 72, 98); x.fillText('OE 126', 236, 98); x.fillStyle = '#7d8a94'; for (const y of [40, 86]) { x.beginPath(); x.arc(212, y, 15, 0, TAU); x.fill(); }
  t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** Loads the glTF car, bakes it into a few merged meshes and four wheels. */
export async function loadCarModel(scene) {
  const loader = new GLTFLoader(), g = await loader.parseAsync(await (await get('assets/CarConcept.glb')).arrayBuffer(), 'assets/'); const root = new THREE.Group(), body = new THREE.Group(), wheels = []; root.add(body);
  g.scene.traverse(o => { if (/^Wheel(Front|Rear)[LR]$/.test(o.name)) o.quaternion.identity(); }); g.scene.updateMatrixWorld(true);      // the file has the wheels turned and rolled
  const box = new THREE.Box3().setFromObject(g.scene), isW = o => { for (; o; o = o.parent) if (/^Wheel(Front|Rear)[LR]$/.test(o.name)) return o; };
  const hub = {}; g.scene.traverse(o => { if (/^Wheel(Front|Rear)[LR]$/.test(o.name)) hub[o.name] = o.getWorldPosition(new THREE.Vector3()); });
  const front = hub.WheelFrontL.clone().add(hub.WheelFrontR).multiplyScalar(.5), rear = hub.WheelRearL.clone().add(hub.WheelRearR).multiplyScalar(.5), mid = front.clone().add(rear).multiplyScalar(.5), f = front.clone().sub(rear).setY(0).normalize();
  // car space: x forward, y up, z right; origin between the axles at hub height
  const toCar = new THREE.Matrix4().makeBasis(f, new THREE.Vector3(0, 1, 0), new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 1, 0))).setPosition(mid).invert(), mats = new Map(), M = {};
  const prep = m => {
    if (mats.has(m)) return mats.get(m); let n = m.clone(); const nm = m.name || 'x';
    if (m.transmission > 0 || nm === 'Glass') { n = new THREE.MeshPhysicalMaterial({ color: 0x0a0d0f, roughness: .03, metalness: 0, transparent: true, opacity: .34, envMapIntensity: 1.6, ior: 1.6, specularIntensity: 1 }); n.depthWrite = false; M.glass = n; }
    n.emissiveIntensity = 1; if (n.iridescence) n.iridescence = 0; if (/^Paint 1/.test(nm)) { M.paint = n; n.clearcoat = 1; n.clearcoatRoughness = .02; n.metalness = .28; n.roughness = .5; n.specularIntensity = .3; n.map = null; } if (/^Paint 2/.test(nm)) { M.trim = n; n.clearcoat = .8; }
    for (const [k, t] of [['head', 'Headlight'], ['tail', 'Brakelight'], ['turn', 'Signallight'], ['dash', 'Dashboard']]) if (nm === t) M[k] = n; if (nm === 'Disc' || /^Rim/.test(nm)) n.envMapIntensity = 1.1;
    if (nm === 'License' && n.map) { const o = n.map; n.map = plate(); for (const k of ['wrapS', 'wrapT', 'channel', 'rotation']) n.map[k] = o[k]; n.map.repeat.copy(o.repeat); n.map.offset.copy(o.offset); n.map.center.copy(o.center); n.color.set(0xffffff); n.metalness = 0; n.roughness = .5; }
    n.name = nm; patch(n, 'car' + mats.size + (n.transparent ? 't' : '')); mats.set(m, n); return n;
  };
  const collect = (list, rel) => { const by = new Map(); for (const o of list) { const geo = o.geometry.clone(), mt = prep(o.material); geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(rel, o.matrixWorld)); for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv', 'uv1'].includes(k)) geo.deleteAttribute(k); const n = geo.attributes.position.count; for (const k of ['uv', 'uv1']) if (!geo.attributes[k]) geo.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * 2), 2)); for (const k of Object.keys(geo.attributes)) { const a = geo.attributes[k]; if (!(a.array instanceof Float32Array) || a.isInterleavedBufferAttribute) { const q = new Float32Array(n * a.itemSize); for (let i = 0; i < n; i++) for (let c = 0; c < a.itemSize; c++) q[i * a.itemSize + c] = a.getComponent(i, c); geo.setAttribute(k, new THREE.BufferAttribute(q, a.itemSize)); } } if (geo.index && !(geo.index.array instanceof Uint32Array)) geo.setIndex(new THREE.BufferAttribute(new Uint32Array(geo.index.array), 1)); (by.get(mt) || by.set(mt, []).get(mt)).push(geo); }
    return [...by].map(([mt, gs]) => { const m = new THREE.Mesh(gs.length > 1 ? mergeGeometries(gs) : gs[0], mt); m.castShadow = /^(Paint|Panel|Tire|Brake|x$)/.test(mt.name) && !mt.transparent; m.receiveShadow = true; if (mt.transparent) m.renderOrder = 20; return m; }); };
  const parts = { body: [], WheelFrontL: [], WheelFrontR: [], WheelRearL: [], WheelRearR: [] }; g.scene.traverse(o => { if (o.isMesh) { const w = isW(o); parts[w ? w.name : 'body'].push(o); } });
  body.add(...collect(parts.body, toCar));
  for (const n of ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR']) {
    const c = hub[n].clone().applyMatrix4(toCar), rel = new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z).multiply(toCar), pivot = new THREE.Group(), spin = new THREE.Group(); const pads = parts[n].filter(o => /BrakePad/.test(o.name)), rest = parts[n].filter(o => !/BrakePad/.test(o.name));
    spin.add(...collect(rest, rel)); pivot.add(spin, ...collect(pads, rel)); pivot.position.copy(c); root.add(pivot); wheels.push({ pivot, spin, c });
  }
  const bb = box.clone().applyMatrix4(toCar); scene.add(root); const fine = [], solid = []; root.traverse(o => { if (o.isMesh) { if (!/^(Paint|Panel|Tire|Glass|x$)/.test(o.material.name)) fine.push(o); if (o.castShadow) solid.push(o); } });
  // the dark under a car that no sun or sky reaches; without it the tail seems to float
  const under = new THREE.Mesh(new THREE.PlaneGeometry(6, 3.4).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: { uK: { value: 1 } },
    vertexShader: 'varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: `varying vec2 vP; uniform float uK; void main() { vec2 q = abs( vP - vec2( ${((bb.min.x + bb.max.x) / 2).toFixed(3)}, 0. ) ) - vec2( ${((bb.max.x - bb.min.x) / 2 - .55).toFixed(3)}, ${((bb.max.z - bb.min.z) / 2 - .55).toFixed(3)} ); float d = length( max( q, 0. ) ) + min( max( q.x, q.y ), 0. ); gl_FragColor = vec4( 0., 0., 0., .86 * uK * smoothstep( .72, .12, d ) ); }` })); under.renderOrder = 1; under.frustumCulled = false; root.add(under);
  /** d = metres from the camera: left behind on foot, the car loses its small parts and its shadow. */
  const far = d => { for (const m of fine) m.visible = d < 60; for (const m of solid) m.castShadow = d < 130; };
  return { root, body, wheels, M, far, under, box: bb, paint(name) { M.paint.color.setRGB(...PAINT[name]); M.paint.needsUpdate = false; } };
}
export { PAINT };
