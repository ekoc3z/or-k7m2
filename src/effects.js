// Tyre marks, smoke, dust, spray and powder snow behind the wheels; shock rings, cracks and rubble where something heavy lands.
import * as THREE from 'three';
import { clamp, lerp, smooth, patch } from './common.js';

const SEG = 1400, PUFF = 340, CHIPS = 90, RINGS = 8, SOFT = [1, 0, 1, 1, 0, 0, 0, 0, 0, 0];      // surface codes that are earth or grass
// the picture's alpha stores road shine, so blending must leave it alone
const blend = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };

/** Exhaust of a booster: a flickering cone along -y, one metre at full scale. */
export const flame = U => { const g = new THREE.CylinderGeometry(1, .10, 1, 14, 6, true).translate(0, -.5, 0), o = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...blend, blendDst: THREE.OneFactor, side: THREE.DoubleSide, uniforms: { uTime: U.uTime, uL: U.uFogSky, uP: { value: 0 } },
  vertexShader: 'varying float vT, vF; uniform float uTime; void main() { vT = - position.y; vec3 p = position; float w = 1. + .16 * sin( uTime * 71. + vT * 13. ) * vT; p.xz *= w; vec4 v = modelViewMatrix * vec4( p, 1. ); vF = abs( dot( normalize( normalMatrix * vec3( position.x, 0., position.z ) ), normalize( - v.xyz ) ) ); gl_Position = projectionMatrix * v; }',
  fragmentShader: 'varying float vT, vF; uniform float uP, uTime; uniform vec3 uL; void main() { float f = clamp( vF, 0., 1. ), t = clamp( 1. - vT, 0., 1. ), core = smoothstep( .35, 1., f ) * smoothstep( .25, 1., t ), a = pow( t, 1.5 ) * pow( f, 1.4 ) * ( .8 + .2 * sin( uTime * 93. + vT * 20. ) ); gl_FragColor = vec4( mix( vec3( 1., .33, .04 ), vec3( 1., .86, .58 ), core ) * ( 1.8 + 20. * dot( uL, vec3( .3, .6, .1 ) ) ), a * uP ); }' })); o.frustumCulled = false; o.renderOrder = 31; o.visible = false; return o; };

export function buildEffects(scene, world, U) {
  // ---- marks: a ring of quads, oldest overwritten first
  const pos = new Float32Array(SEG * 12), col = new Float32Array(SEG * 16), ix = new Uint16Array(SEG * 6); for (let i = 0; i < SEG; i++) ix.set([0, 1, 2, 2, 1, 3].map(k => k + i * 4), i * 6);
  const mg = new THREE.BufferGeometry(), P = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage), C = new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage); mg.setAttribute('position', P); mg.setAttribute('aC', C); mg.setIndex(new THREE.BufferAttribute(ix, 1));
  const marks = new THREE.Mesh(mg, new THREE.ShaderMaterial({ ...blend, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, uniforms: { uL: U.uFogSky }, side: THREE.DoubleSide,
    vertexShader: 'attribute vec4 aC; varying vec4 vC; void main() { vC = aC; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1. ); }',
    fragmentShader: 'varying vec4 vC; uniform vec3 uL; void main() { gl_FragColor = vec4( vC.rgb * ( uL * 1.6 + .004 ), vC.a ); }' })); marks.frustumCulled = false; marks.matrixAutoUpdate = false; marks.renderOrder = 5; scene.add(marks);
  let head = 0; const last = [0, 1, 2, 3].map(() => ({ on: false, x: 0, z: 0, l: [0, 0, 0], r: [0, 0, 0], a: 0 }));

  // ---- puffs: camera-facing sprites moved on the CPU
  const base = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.index = base.index; g.setAttribute('position', base.attributes.position);
  const A = new THREE.InstancedBufferAttribute(new Float32Array(PUFF * 4), 4).setUsage(THREE.DynamicDrawUsage), B = new THREE.InstancedBufferAttribute(new Float32Array(PUFF * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aP', A); g.setAttribute('aQ', B); g.instanceCount = 0;
  const car3 = new THREE.Vector3(), fwd = new THREE.Vector2(1, 0);
  const puffs = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...blend, uniforms: { uL: U.uFogSky, uS: U.uFogSun, uNoise: U.uNoise, uLampOn: U.uLampOn, uCar: { value: car3 }, uFwd: { value: fwd } },
    vertexShader: `attribute vec4 aP, aQ; varying vec2 vU; varying vec4 vQ; varying vec3 vW;       // aP = centre, size; aQ = tint, ground height, seed, alpha
      void main() { float a = aQ.z * 6.283, c = cos( a ), s = sin( a ); vec2 q = mat2( c, s, - s, c ) * position.xy * aP.w; vU = position.xy + .5; vQ = aQ; vW = aP.xyz + vec3( viewMatrix[0].x, viewMatrix[1].x, viewMatrix[2].x ) * q.x + vec3( viewMatrix[0].y, viewMatrix[1].y, viewMatrix[2].y ) * q.y; vec4 v = viewMatrix * vec4( aP.xyz, 1. ); v.xy += q; gl_Position = projectionMatrix * v; }`,
    fragmentShader: `varying vec2 vU; varying vec4 vQ; varying vec3 vW; uniform vec3 uL, uS, uCar; uniform vec2 uFwd; uniform float uLampOn; uniform sampler2D uNoise;
      void main() { vec2 p = vU - .5; float d = vQ.x > 5.5 ? max( abs( p.x ) * 1.5, abs( p.y ) * 2.6 ) : length( p ) * 2., n = texture2D( uNoise, vU * .06 + vQ.z ).r * .65 + texture2D( uNoise, vU * .15 + vQ.z * 3. ).r * .35; float a = smoothstep( 1., vQ.x > 4.5 ? .7 : .15, d + ( n - .5 ) * ( vQ.x > 5.5 ? 0. : .9 ) ) * vQ.w;
        vec3 o = vW - uCar; vec3 b = abs( vec3( dot( o.xz, uFwd ), o.y - .55, dot( o.xz, vec2( - uFwd.y, uFwd.x ) ) ) ) - vec3( 2.1, .45, .85 ); a *= smoothstep( .05, .75, length( max( b, 0. ) ) ) * smoothstep( .0, .45, vW.y - vQ.y ); if ( a < .004 ) discard;      // fade where a flat sprite would cut through the car or the ground
        vec3 l = uL * 1.05 + uS * .35 + vec3( .050, .034, .020 ) * uLampOn; vec3 c = vQ.x < .5 ? vec3( .86 ) : vQ.x < 1.5 ? vec3( .62, .50, .36 ) : vQ.x < 2.5 ? vec3( .95, .98, 1.03 ) : vQ.x < 3.5 ? vec3( .055, .05, .05 ) : vQ.x < 4.5 ? vec3( 1.25, 1.42, 1.45 ) : vQ.x < 5.5 ? vec3( .40, .22, .10 ) : pow( .5 + .5 * cos( 6.2832 * ( fract( vQ.z * 7. ) + vec3( 0., .33, .67 ) ) ), vec3( 1.5 ) ) * 1.5; gl_FragColor = vec4( l * c * ( .72 + .5 * n + .2 * p.y ), a ); }` })); puffs.frustumCulled = false; puffs.matrixAutoUpdate = false; puffs.renderOrder = 30; puffs.visible = false; scene.add(puffs);
  const list = [], debt = [0, 0, 0, 0];
  const emit = (x, y, z, vx, vy, vz, s0, s1, life, alpha, kind, g) => { if (list.length >= PUFF) list.shift(); list.push({ x, y, z, vx, vy, vz, s0, s1, life, t: 0, alpha, kind, g, seed: Math.random() }); };

  // ---- landings: a ring that races outwards over cracked ground, and chips of stone
  const flat = new THREE.RingGeometry(.02, 1, 40, 5).rotateX(-Math.PI / 2), unit = flat.attributes.position.array.slice(), rings = Array.from({ length: RINGS }, () => {
    const o = new THREE.Mesh(flat.clone(), new THREE.ShaderMaterial({ ...blend, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12, uniforms: { uT: { value: 9 }, uK: { value: 1 }, uSeed: { value: 0 }, uL: U.uFogSky, uNoise: U.uNoise },
      vertexShader: 'varying vec2 vU; void main() { vU = uv * 2. - 1.; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1. ); }',
      fragmentShader: `varying vec2 vU; uniform float uT, uK, uSeed; uniform vec3 uL; uniform sampler2D uNoise;
        void main() { float r = length( vU ), a = atan( vU.y, vU.x ) / 6.2832 + uSeed; vec2 q = vU * uK + uSeed * 7.; float n = texture2D( uNoise, q * .23 ).r, m = texture2D( uNoise, q * .61 + .3 ).r;
          float k = 9. + floor( uSeed * 5. ), w = abs( fract( a * k + ( n - .5 ) * 1.5 * r + ( m - .5 ) * .5 ) - .5 ) / k * 6.2832 * r * 6., t = max( .0, .062 * ( 1. - r * 1.7 ) ) + .008, ray = 1. - smoothstep( t * .55, t, w ), web = ( 1. - smoothstep( .008, .022, abs( n - .5 + ( m - .5 ) * .35 ) ) ) * smoothstep( .42, .12, r );
          float crack = max( ray, web * .8 ) * smoothstep( .62, .28, r + ( m - .5 ) * .35 ), pit = smoothstep( .34, .0, r ) * .55, dark = clamp( crack + pit, 0., 1. ) * .8 * smoothstep( 26., 18., uT );
          float f = clamp( uT / .55, 0., 1. ), at = 1. - pow( 1. - f, 2.4 ), wave = smoothstep( .16, .0, abs( r - at ) ) * ( 1. - f ) * .55; vec3 c = mix( vec3( .03 * dot( uL, vec3( .3, .6, .1 ) ) + .0001 ), uL * 1.5 + .02, wave / max( wave + dark, .001 ) ); gl_FragColor = vec4( c, max( dark, wave ) ); }` }));
    o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = 6; o.visible = false; scene.add(o); return o; }); let ringAt = 0;
  const chip = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), patch(new THREE.MeshStandardMaterial({ color: 0x8d8a84, roughness: .95 }), 'chips'), CHIPS), chips = Array.from({ length: CHIPS }, () => ({ s: 0 })), M4 = new THREE.Matrix4(), Q4 = new THREE.Quaternion(), E4 = new THREE.Euler(), S4 = new THREE.Vector3(), P4 = new THREE.Vector3(); chip.frustumCulled = false; chip.castShadow = true; chip.visible = false; for (let i = 0; i < CHIPS; i++) chip.setMatrixAt(i, M4.makeScale(0, 0, 0)); scene.add(chip); let chipAt = 0, live = 0;
  const j = () => Math.random() - .5;
  /** k 0 to 1: how hard. */
  const impact = (x, y, z, k, world) => {
    // draped over the floor, but never up the wall of a taller house
    const o = rings[ringAt++ % RINGS], R = 2.2 + 7 * k, a = o.geometry.attributes.position; for (let i = 0; i < a.count; i++) { const px = x + unit[i * 3] * R, pz = z + unit[i * 3 + 2] * R; const f = world.floorAt(px, pz, y + .4); a.setXYZ(i, px, (f > y + .6 ? y : Math.max(y - 1.2, f)) + .03, pz); } a.needsUpdate = true; const u = o.material.uniforms; u.uT.value = 0; u.uK.value = R / 4; u.uSeed.value = Math.random(); o.visible = true;
    dust(x, y, z, 14 + 50 * k, 3 + 8 * k, 1.3 + 2.2 * k, .20 + .16 * k); for (let i = 0; i < 8 + 34 * k; i++) { const t = Math.random() * 6.283, v = (2 + 9 * k) * (.3 + Math.random()); Object.assign(chips[chipAt++ % CHIPS], { still: 0, x: x + Math.cos(t) * .5, y: y + .1, z: z + Math.sin(t) * .5, vx: Math.cos(t) * v, vy: (2.5 + 9 * k) * (.3 + Math.random()), vz: Math.sin(t) * v, a: t, b: 0, w: 4 + Math.random() * 12, s: .025 + .09 * Math.random() ** 2 * (.5 + k), t: 0 }); } live = 1;
  };
  const dust = (x, y, z, n, v, s, alpha) => { const kind = U.uSnow.value > .3 ? 2 : U.uWet.value > .5 ? 0 : 1; for (let i = 0; i < n; i++) { const t = Math.random() * 6.283, q = .35 + Math.random(); emit(x + Math.cos(t) * .5, y + .15, z + Math.sin(t) * .5, Math.cos(t) * v * q, .4 + Math.random() * 1.1, Math.sin(t) * v * q, .4, s * (.7 + Math.random() * .7), 1 + Math.random() * 1.1, alpha, kind, y); } };

  // ---- lightning: jagged ribbons that face the camera, a few branches each
  const BOLTS = 10, KN = 40, bolts = Array.from({ length: BOLTS }, () => {
    const n = KN * 4, bg = new THREE.BufferGeometry(); for (const [k, s] of [['position', 3], ['aD', 3], ['aS', 2]]) bg.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * 2 * s), s).setUsage(THREE.DynamicDrawUsage)); const ix = []; for (let s = 0; s < 4; s++) for (let i = 0; i < KN - 1; i++) { const a = (s * KN + i) * 2; ix.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } bg.setIndex(ix);
    const o = new THREE.Mesh(bg, new THREE.ShaderMaterial({ ...blend, blendDst: THREE.OneFactor, side: THREE.DoubleSide, uniforms: { uT: { value: 9 }, uW: { value: 1 }, uV: { value: new THREE.Vector3() }, uL: U.uFogSky },
      vertexShader: 'attribute vec3 aD; attribute vec2 aS; varying vec2 vS; uniform float uW, uT; uniform vec3 uV; void main() { vec4 v = viewMatrix * vec4( position + uV * uT, 1. ); vec3 d = ( viewMatrix * vec4( aD, 0. ) ).xyz; vec3 s = cross( d, v.xyz ); v.xyz += s / max( length( s ), 1e-4 ) * aS.x * aS.y * max( uW, - v.z * .003 ); vS = aS; gl_Position = projectionMatrix * v; }',
      fragmentShader: 'varying vec2 vS; uniform float uT; uniform vec3 uL; void main() { float d = abs( vS.x ), a = exp( - d * d * 5. ) * .35 + smoothstep( .34, .10, d ), f = exp( - uT * 9. ) * ( .55 + .45 * step( .35, fract( uT * 17. ) ) ); gl_FragColor = vec4( mix( vec3( .20, .52, 1. ), vec3( .85, .95, 1. ), smoothstep( .4, .1, d ) ) * ( 2.2 + 26. * dot( uL, vec3( .3, .6, .1 ) ) ), a * f * min( 1., vS.y * 1.6 ) ); }' }));
    o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = 31; o.visible = false; scene.add(o); return o; }); let boltAt = 0; const D3 = new THREE.Vector3(), pts = [];
  /** From a to b; w = width in metres, wild = how far it strays. */
  const bolt = (ax, ay, az, bx, by, bz, w = .22, wild = 1, branches = 3, vel = null) => {
    const o = bolts[boltAt++ % BOLTS], a = o.geometry.attributes; let v = 0; const path = (x0, y0, z0, x1, y1, z1, k, thin) => {
      const L = Math.hypot(x1 - x0, y1 - y0, z1 - z0); let was = 0, ox = 0, oy = 0, oz = 0; pts.length = 0; for (let i = 0; i < KN; i++) { const t = 1 - (1 - i / (KN - 1)) ** 2, e = Math.sin(Math.PI * t) ** .5, st = (t - was) * L * 2.3 * wild; was = t; ox = ox * .9 + j() * st; oy = oy * .9 + j() * st; oz = oz * .9 + j() * st; pts.push([x0 + (x1 - x0) * t + ox * e, y0 + (y1 - y0) * t + oy * e, z0 + (z1 - z0) * t + oz * e]); }
      for (let i = 0; i < KN; i++) { const p = pts[i], q = pts[Math.min(i + 1, KN - 1)], r = pts[Math.max(i - 1, 0)], f = k * (thin ? 1 - i / (KN - 1) : 1); D3.set(q[0] - r[0], q[1] - r[1], q[2] - r[2]).normalize(); for (const s of [-1, 1]) { a.position.setXYZ(v, ...p); a.aD.setXYZ(v, D3.x, D3.y, D3.z); a.aS.setXY(v++, s, f); } } return pts.slice(); };
    const main = path(ax, ay, az, bx, by, bz, 1, false), L = Math.hypot(bx - ax, by - ay, bz - az); for (let i = 0; i < 3; i++) { const p = main[3 + (Math.random() * (KN - 8) | 0)], l = i < branches ? L * (.12 + .16 * Math.random()) : 0; path(...p, p[0] + (bx - ax) / L * l * .8 + j() * l * 1.5, p[1] + (by - ay) / L * l * .8 + j() * l * 1.5, p[2] + (bz - az) / L * l * .8 + j() * l * 1.5, i < branches ? .5 : 0, true); }
    for (const k in a) a[k].needsUpdate = true; o.material.uniforms.uT.value = 0; o.material.uniforms.uW.value = w; vel ? o.material.uniforms.uV.value.copy(vel) : o.material.uniforms.uV.value.set(0, 0, 0); o.visible = true;
  };

  // ---- rays: 0 and 1 hand beams, 2 to 5 glows, the rest tracers. A beam or glow lives as long as it is asked for each frame.
  const rays = Array.from({ length: 14 }, () => { const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3).setUsage(THREE.DynamicDrawUsage)); rg.setAttribute('aS', new THREE.Float32BufferAttribute([-1, 0, 1, 0, -1, 1, 1, 1], 2)); rg.setIndex([0, 1, 2, 2, 1, 3]);
    const o = new THREE.Mesh(rg, new THREE.ShaderMaterial({ ...blend, blendDst: THREE.OneFactor, side: THREE.DoubleSide, uniforms: { uT: { value: 0 }, uW: { value: 1 }, uM: { value: 0 }, uLen: { value: 1 }, uD: { value: new THREE.Vector3() }, uL: U.uFogSky, uTime: U.uTime },
      vertexShader: 'attribute vec2 aS; varying vec2 vS; uniform float uW, uM; uniform vec3 uD; void main() { vec4 v = viewMatrix * vec4( position, 1. ); if ( uM > 1.5 ) v.xy += vec2( aS.x, aS.y * 2. - 1. ) * uW; else { vec3 s = cross( ( viewMatrix * vec4( uD, 0. ) ).xyz, v.xyz ); v.xyz += s / max( length( s ), 1e-4 ) * aS.x * max( uW, - v.z * .0022 ); } vS = aS; gl_Position = projectionMatrix * v; }',
      fragmentShader: `varying vec2 vS; uniform float uT, uM, uLen, uTime; uniform vec3 uL; void main() { float x = abs( vS.x ), at = vS.y * uLen, a, core;
        if ( uM > 1.5 ) { float r = length( vec2( vS.x, vS.y * 2. - 1. ) ); core = 1. - smoothstep( .05, .34, r ); a = pow( max( 0., 1. - r ), 2.2 ) + core * .6; }
        else if ( uM > .5 ) { float h = uT * 520.; core = 1. - smoothstep( .1, .6, x ); a = ( 1. - x ) * smoothstep( h - 9., h, at ) * step( at, h ); }
        else { core = 1. - smoothstep( .12, .42, x ); a = ( exp( - x * x * 6. ) * .55 + core ) * ( .82 + .18 * sin( at * 2.6 - uTime * 75. ) ) * smoothstep( 0., .25, at ); }
        gl_FragColor = vec4( mix( vec3( 1., .34, .04 ), vec3( 1., .88, .62 ), core ) * ( 2. + 24. * dot( uL, vec3( .3, .6, .1 ) ) ), min( a, 1. ) ); }` })); o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = 32; o.visible = false; o.life = 0; scene.add(o); return o; }); let shotAt = 0;
  const lay = (o, m, ax, ay, az, bx, by, bz, w, life) => { const p = o.geometry.attributes.position, u = o.material.uniforms; p.setXYZ(0, ax, ay, az); p.setXYZ(1, ax, ay, az); p.setXYZ(2, bx, by, bz); p.setXYZ(3, bx, by, bz); p.needsUpdate = true; u.uM.value = m; u.uW.value = w; u.uT.value = 0; u.uD.value.set(bx - ax, by - ay, bz - az); u.uLen.value = u.uD.value.length() || 1; o.life = life; o.visible = true; };
  /** Splinters and a little dust where something hits. */
  const chipAtPoint = (x, y, z, n, v = 3) => { for (let i = 0; i < n; i++) Object.assign(chips[chipAt++ % CHIPS], { still: 0, x, y: y + .05, z, vx: j() * v * 2, vy: Math.random() * v, vz: j() * v * 2, a: Math.random() * 6, b: 0, w: 14, s: .018 + .03 * Math.random(), t: 5 }); live = 1; };

  const update = (dt, car) => {
    for (const o of rays) if (o.visible) { o.material.uniforms.uT.value += dt; if ((o.life -= dt) < 0) o.visible = false; }
    for (const o of bolts) if (o.visible && (o.material.uniforms.uT.value += dt) > .45) o.visible = false;
    for (const o of rings) if (o.visible && (o.material.uniforms.uT.value += dt) > 26) o.visible = false;
    if (live) { live = 0; chips.forEach((c, i) => { if (!c.s) return; c.t += dt; if (c.t > 9) { c.s = 0; chip.setMatrixAt(i, M4.makeScale(0, 0, 0)); live = 1; return; } live = 1; if (c.still) return; c.vy -= 16 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; const g = world.floorAt(c.x, c.z, c.y + .5) + c.s * .6; if (c.y < g) { c.y = g; c.vy *= -.3; c.vx *= .55; c.vz *= .55; c.w *= .5; if (Math.abs(c.vy) < .5) c.still = 1; } c.a += c.w * dt; c.b += c.w * .7 * dt; chip.setMatrixAt(i, M4.compose(P4.set(c.x, c.y, c.z), Q4.setFromEuler(E4.set(c.a, c.b, 0)), S4.set(c.s * 1.3, c.s * .8, c.s))); }); chip.visible = !!live; chip.instanceMatrix.needsUpdate = true; }
    const wet = U.uWet.value, snow = U.uSnow.value, sp = car.speed, rx = -car.fz, rz = car.fx; let dirty = false, first = head;
    car.wheels.forEach((w, i) => {
      const lf = w.f > 0 ? car.lf : -car.lr, ls = w.s * car.tr, x = car.x + car.fx * lf + rx * ls, z = car.z + car.fz * lf + rz * ls, L = last[i], soft = SOFT[w.code], ground = w.N > 60 && car.air === 0;
      const a = !ground || w.code === 5 ? 0 : snow > .25 ? .5 * snow : soft ? clamp(w.slip * 1.3 + (wet > .5 && sp > 1 ? .22 : 0)) * .75 : clamp((w.slip - .12) * 1.25) * .62 * (1 - wet * .85);
      const dx = x - L.x, dz = z - L.z, d = Math.hypot(dx, dz);
      if (d > 3) L.on = false;
      if (d > .22) {
        const k = .115 / d, l = [x + dz * k, w.g + .012, z - dx * k], r = [x - dz * k, w.g + .012, z + dx * k];
        if (L.on && (a > .02 || L.a > .02)) {
          pos.set([...L.l, ...L.r, ...l, ...r], head * 12); const c = snow > .25 ? [.30, .31, .33] : soft ? [.075, .052, .032] : [.012, .012, .013];
          col.set([...c, L.a, ...c, L.a, ...c, a, ...c, a], head * 16); head = (head + 1) % SEG; dirty = true;
        }
        Object.assign(L, { on: true, x, z, l, r, a });
      }
      // ---- what the wheel throws up
      if (!ground) return; let rate = 0, kind = 0, alpha = 0, size = 1, life = 1, up = .5;
      if (snow > .25 && sp > 3) { rate = sp * 1.1 * (1 + w.slip * 2); kind = 2; alpha = .16; size = 1.3; life = .8; up = 1; }
      else if (wet > .35 && sp > 7) { rate = Math.min(26, sp * .75) * (w.f < 0 ? 1 : .5); kind = 0; alpha = .055 * wet + .03 * smooth(12, 30, sp); size = 1.5; life = .75; up = 1.1; }
      else if (soft && sp > 2.5) { rate = (sp * .5 + w.slip * 16) * (1 - wet); kind = 1; alpha = .10 + .10 * w.slip; size = 1.5; life = 1.3; }
      else if (w.slip > .3) { rate = w.slip * 15 * (1 - wet); kind = 0; alpha = .15 * w.slip; size = 1.7; life = 1.5; up = .7; }
      debt[i] += rate * dt; while (debt[i] >= 1) { debt[i] -= 1; const j = () => Math.random() - .5; emit(x + j() * .3, w.g + .12, z + j() * .3, car.vx * .22 + j() * 1.3, up * (.5 + Math.random()), car.vz * .22 + j() * 1.3, .35, size * (1.3 + Math.random()), life * (.7 + Math.random() * .6), alpha, kind, w.g); }
    });
    if (dirty) { P.clearUpdateRanges(); C.clearUpdateRanges(); if (head > first) { P.addUpdateRange(first * 12, (head - first) * 12); C.addUpdateRange(first * 16, (head - first) * 16); } P.needsUpdate = C.needsUpdate = true; }

    car3.set(car.x, car.y - .45, car.z); fwd.set(car.fx, car.fz);
    let n = 0; for (let i = list.length - 1; i >= 0; i--) if ((list[i].t += dt) > list[i].life) list.splice(i, 1);
    for (const p of list) {
      const k = Math.exp(-1.6 * dt), f = p.t / p.life; p.vx *= k; p.vz *= k; p.vy = p.vy * k + (p.kind > 5 ? -3.4 : p.kind > 3 ? -13 : p.kind === 2 ? -.6 : .12) * dt; if (p.kind > 5) { p.x += Math.sin(p.t * 9 + p.seed * 40) * .9 * dt; p.z += Math.cos(p.t * 7 + p.seed * 30) * .9 * dt; } p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const s = lerp(p.s0, p.s1, Math.sqrt(f));
      A.array.set([p.x, p.y + s * .28, p.z, s], n * 4); B.array.set([p.kind, p.g, p.seed, p.alpha * smooth(0, .08, f) * (1 - f) ** 1.4], n * 4); n++;
    }
    g.instanceCount = n; puffs.visible = n > 0; if (n) { for (const q of [A, B]) { q.clearUpdateRanges(); q.addUpdateRange(0, n * 4); q.needsUpdate = true; } }
  };
  update.clear = () => { col.fill(0); C.clearUpdateRanges(); C.needsUpdate = true; list.length = 0; for (const l of last) l.on = false; };
  update.puff = emit; update.impact = impact; update.dust = dust; update.bolt = bolt; update.chip = chipAtPoint; update.beam = (i, a, b, w) => lay(rays[i], 0, a.x, a.y, a.z, b.x, b.y, b.z, w, .03); update.glow = (i, p, s, life = .03) => lay(rays[2 + i], 2, p.x, p.y, p.z, p.x, p.y, p.z, s, life); update.tracer = (a, b) => lay(rays[6 + shotAt++ % 8], 1, a.x, a.y, a.z, b.x, b.y, b.z, .022, Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / 520 + .02); update.trail = (x, y, z, s, alpha) => emit(x, y, z, j() * .6, j() * .6, j() * .6, s * .4, s * 2.6, .9 + Math.random() * .5, alpha, 0, y - 9); update.soot = (x, y, z, k) => emit(x + j() * .3, y + j() * .3, z + j() * .3, j() * .9, j() * .9, j() * .9, .3 + .4 * k, 2.2 + 1.6 * k, 1.1 + Math.random() * .7, .55 * k, 3, y - 9); return update;
}
