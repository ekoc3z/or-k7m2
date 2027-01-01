// Pedestrians: they walk the mapped pavements, chat, sit at the cafes, wait for cars and jump aside. Too slow? They fly, land, get up and run.
import * as THREE from 'three';
import { U, patch, clamp, damp, margin } from './common.js';

const MAX = 220, NEAR = 34, FAR = 125, TAU = Math.PI * 2, CELL_ = 40, { sin, cos, hypot, abs, floor, min } = Math;
const TOPS = ['#1d2536', '#17181b', '#5a5f66', '#b9a88a', '#e4e1da', '#3f5876', '#4b5338', '#6d2430', '#b98a2f', '#7a8a94', '#8c4a35', '#2f5a52', '#a8485a', '#d9d2c2'], LEGS = ['#27364f', '#1b1c20', '#3a4a63', '#6f6552', '#4d5157', '#8d7f66', '#20242c'], SKIN = ['#e8c3a4', '#d9a985', '#c18d68', '#8f5f41', '#5f3d2a', '#efd0b6'], HAIR = ['#2a1c14', '#171310', '#6b4a2b', '#b08a4e', '#8d8b88', '#4a2f1e', '#7c3a1c'], BROLLY = ['#15171b', '#1e2b45', '#8a1f28', '#15171b', '#2e4a3c'];
const hex = c => parseInt(c.slice(1), 16), pick = a => hex(a[Math.random() * a.length | 0]), LONG = 1, PACK = 2, SKIRT = 4, UMB = 8, SIT = 16, TALK = 32, FLY = 64;

// ================================================================ one body, all options in one mesh; unused parts fold away
/** Lofts rings [y, x, z, rx, rz] into a closed tube. part = limb, col = colour slot, opt = option bit. */
function body(detail) {
  const P = [], A = [], I = []; const loft = (rings, seg, part, col, opt = 0, cap = true) => {
    const o = P.length / 3; for (const [y, x, z, rx, rz] of rings) for (let i = 0; i < seg; i++) { const a = i / seg * TAU; P.push(x + cos(a) * rx, y, z + sin(a) * rz); A.push(part, col, opt); }
    const up = rings.at(-1)[0] > rings[0][0]; for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < seg; i++) { const a = o + r * seg + i, b = o + r * seg + (i + 1) % seg, c = a + seg, d = b + seg; up ? I.push(a, c, b, b, c, d) : I.push(a, b, c, b, d, c); }
    if (cap) for (const [r, f] of [[0, !up], [rings.length - 1, up]]) for (let i = 1; i < seg - 1; i++) { const a = o + r * seg; f ? I.push(a, a + i + 1, a + i) : I.push(a, a + i, a + i + 1); }
  };
  const hi = detail > 0, n = hi ? 10 : 6, m = hi ? 8 : 5;
  loft([[.86, 0, 0, .11, .155], [.95, .005, 0, .125, .165], [1.08, .005, 0, .105, .145], [1.25, .012, 0, .125, .175], [1.40, 0, 0, .115, .19], [1.475, -.008, 0, .075, .12], [1.50, -.005, 0, .05, .055]], n, 0, 2);      // torso
  loft([[1.47, 0, 0, .048, .05], [1.56, .008, 0, .046, .048]], m, 9, 0); loft(hi ? [[1.535, .035, 0, .035, .04], [1.56, .025, 0, .068, .058], [1.61, .015, 0, .088, .070], [1.67, .008, 0, .096, .076], [1.72, .0, 0, .088, .070], [1.755, -.004, 0, .05, .042], [1.762, -.004, 0, .01, .01]] : [[1.54, .025, 0, .05, .05], [1.64, .01, 0, .095, .075], [1.73, 0, 0, .08, .065], [1.76, 0, 0, .02, .02]], n, 9, 0);      // neck, head
  loft([[1.60, -.052, 0, .055, .066], [1.66, -.028, 0, .086, .083], [1.715, -.014, 0, .096, .083], [1.765, -.012, 0, .070, .058], [1.782, -.012, 0, .02, .02]], n, 9, 1); loft([[1.42, -.075, 0, .035, .075], [1.52, -.07, 0, .045, .085], [1.63, -.045, 0, .065, .088], [1.70, -.03, 0, .085, .088]], m, 9, 1, LONG);      // short hair, long hair
  if (hi) loft([[1.603, .10, 0, .016, .012], [1.625, .098, 0, .012, .009], [1.65, .092, 0, .006, .006]], 5, 9, 0);
  for (const s of [-1, 1]) {
    const L = s < 0 ? 1 : 3, R = s < 0 ? 5 : 7, z = s * .088, a = s * .205; loft([[.94, 0, z, .092, .082], [.72, .008, z, .074, .072], [.50, .004, z * .98, .056, .055]], m, L, 3); loft([[.52, .004, z * .98, .056, .055], [.36, -.012, z * .96, .055, .052], [.10, -.004, z * .95, .040, .040]], m, L + 1, 3);
    loft([[.105, -.004, z * .95, .046, .042], [.06, .02, z * .95, .080, .046], [.012, .048, z, .128, .050], [.0, .048, z, .126, .049]], m, L + 1, 4);
    loft([[1.455, 0, a * .88, .040, .036], [1.41, 0, a, .056, .050], [1.28, 0, a * 1.06, .046, .043], [1.14, .004, a * 1.09, .040, .038]], m, R, 2); loft([[1.155, .004, a * 1.09, .040, .038], [1.02, .008, a * 1.10, .035, .033], [.90, .012, a * 1.10, .027, .025]], m, R + 1, 2); loft([[.905, .012, a * 1.10, .024, .020], [.85, .018, a * 1.10, .034, .018], [.80, .018, a * 1.09, .026, .014], [.785, .018, a * 1.09, .01, .008]], hi ? 6 : 4, R + 1, 0);
  }
  loft([[1.02, 0, 0, .118, .155], [.86, 0, 0, .155, .185], [.62, 0, 0, .185, .205], [.56, 0, 0, .186, .206]], n, 0, 2, SKIRT, false); loft([[.57, 0, 0, .18, .20], [.90, 0, 0, .14, .17]], n, 0, 2, SKIRT, false);      // coat or skirt, with an inside
  loft([[1.02, -.17, 0, .06, .12], [1.08, -.19, 0, .085, .145], [1.30, -.18, 0, .080, .14], [1.42, -.145, 0, .05, .11]], m, 0, 5, PACK);
  loft([[1.24, .312, .235, .010, .010], [2.10, .13, .10, .007, .007]], 4, 10, 6, UMB); const rib = hi ? 8 : 6; loft([[1.88, .13, .10, .56, .56], [2.02, .13, .10, .40, .40], [2.11, .13, .10, .16, .16], [2.135, .13, .10, .01, .01]], rib, 10, 6, UMB, false); loft([[2.10, .13, .10, .15, .15], [2.01, .13, .10, .39, .39], [1.88, .13, .10, .555, .555]], rib, 10, 6, UMB, false);
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aPart', new THREE.Float32BufferAttribute(A, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}

const POSE = /* glsl */`
  attribute vec3 aPart; attribute vec4 aT, aM, aC;      // aT = place and heading; aM = phase, stride, height, options + shade; aC = coat, trousers, skin, hair
  vec3 rgb( float c ) { return pow( vec3( floor( c / 65536. ), floor( mod( c, 65536. ) / 256. ), mod( c, 256. ) ) / 255., vec3( 2.2 ) ); }
  bool has( float f, float b ) { return mod( floor( f / b ), 2. ) > .5; }
  void turn( inout vec3 p, inout vec3 n, vec2 o, float a ) { float c = cos( a ), s = sin( a ); vec2 d = p.xy - o; p.xy = o + vec2( d.x * c - d.y * s, d.x * s + d.y * c ); n.xy = vec2( n.x * c - n.y * s, n.x * s + n.y * c ); }
  void pose( out vec3 p, out vec3 n ) {
    p = position; n = normal; float part = floor( aPart.x + .5 ), ph = aM.x, amp = aM.y, f = floor( aM.w ), seed = fract( aM.w ); bool sit = has( f, 16. ), brolly = has( f, 8. ), talk = has( f, 32. ), fly = has( f, 64. );
    if ( aPart.z > .5 && ! has( f, aPart.z ) ) { p = vec3( 0., 1., 0. ); }
    float th = fly ? 0. : .43 * amp, side = part < 2.5 || ( part > 4.5 && part < 6.5 ) ? 1. : - 1., s = sin( ph ) * side, idle = sin( uTime * .9 + seed * 40. );
    float leg = sit ? 1.42 : th * s, knee = sit ? - 1.45 : - ( .05 + ( .35 + .45 * amp ) * min( 1., amp ) * 1.35 * pow( max( 0., cos( ph + .35 ) * side ), 1.4 ) );
    float fl = uTime * 10. + seed * 60.; if ( fly ) { leg = .22 * side + amp * .85 * sin( fl + side * 1.7 ); knee = - .25 - amp * ( .55 + .55 * sin( fl * 1.2 + side ) ); }      // amp = how wildly they flail
    if ( part > .5 && part < 4.5 ) { if ( mod( part, 2. ) < .5 ) turn( p, n, vec2( .004, .51 ), knee ); turn( p, n, vec2( 0., .92 ), leg ); }
    if ( part > 4.5 && part < 8.5 ) {
      float up = - th * .95 * s + ( sit ? .55 : 0. ), fo = .16 + .30 * amp + ( sit ? 1.0 : 0. ) + max( 0., amp - 1. ) * 1.1; if ( talk && side < 0. ) { fo += .75 + .55 * sin( uTime * 2.3 + seed * 60. ); up += .15; } if ( brolly && side < 0. ) { up = .35; fo = 1.9; } if ( fly ) { up = .5 * side + amp * 1.3 * sin( fl * .9 + side * 2. ); fo = .25 + amp * ( .5 + .5 * sin( fl * 1.4 - side ) ); }
      if ( mod( part, 2. ) < .5 ) turn( p, n, vec2( .004, 1.148 ), fo ); turn( p, n, vec2( 0., 1.42 ), up ); if ( fly ) { float e = - side * ( .55 + .75 * amp ), c = cos( e ), z = sin( e ), h = p.y - 1.42, w = p.z + side * .205; p.y = 1.42 + h * c - w * z; p.z = - side * .205 + h * z + w * c; }
    }
    if ( part > 8.5 && part < 9.5 ) { float q = talk ? .12 * sin( uTime * 1.7 + seed * 30. ) : .10 * idle, c = cos( q ), z = sin( q ); p.xz = vec2( p.x * c + p.z * z, - p.x * z + p.z * c ); n.xz = vec2( n.x * c + n.z * z, - n.x * z + n.z * c ); }
    if ( aPart.z == 4. ) p.x += s * th * .16 * smoothstep( 1., .56, position.y );
    if ( ! fly && ( part < .5 || part > 4.5 ) ) { float lean = .03 * amp + max( 0., amp - 1. ) * .22 + ( sit ? - .06 : 0. ); turn( p, n, vec2( 0., .92 ), - lean ); p.z += .006 * idle * ( p.y - .9 ); }
    p.y -= sit ? .455 : .90 * ( 1. - cos( th * sin( ph ) ) ); if ( fly ) turn( p, n, vec2( 0., .95 ), ph ); p *= aM.z;
    float c = cos( aT.w ), z = sin( aT.w ); p = vec3( p.x * c + p.z * z, p.y, - p.x * z + p.z * c ) + aT.xyz; n = vec3( n.x * c + n.z * z, n.y, - n.x * z + n.z * c );
  }`;

function materials() {
  const m = patch(new THREE.MeshStandardMaterial({ roughness: .85 }), 'people', {
    vHead: POSE + 'varying vec3 vC; varying float vS; varying float vI;', vNormal: 'vec3 pP, pN; pose( pP, pN ); vec3 objectNormal = pN;',
    vMain: `transformed = pP; vI = mod( floor( floor( aM.w ) / 128. ), 2. ); float slot = floor( aPart.y + .5 ); float sd = fract( aM.w ); vS = slot; vC = slot < .5 ? rgb( aC.z ) : slot < 1.5 ? rgb( aC.w ) : slot < 2.5 ? rgb( aC.x ) : slot < 3.5 ? rgb( aC.y ) : slot < 4.5 ? mix( vec3( .02 ), vec3( .45, .43, .40 ), step( .62, sd ) ) : slot < 5.5 ? mix( vec3( .03, .035, .045 ), rgb( aC.x ) * .5, step( .5, sd ) ) : ( sd < .5 ? vec3( .012 ) : sd < .7 ? vec3( .012, .025, .07 ) : sd < .88 ? vec3( .30, .015, .02 ) : vec3( .03, .10, .06 ) );`,
    fHead: 'varying vec3 vC; varying float vS; varying float vI;',
    color: 'diffuseColor.rgb = vC; if ( vI > .5 ) { vec3 lu = normalize( ( vec4( normalize( vNormal ), 0. ) * viewMatrix ).xyz ); gEmit += vC * vec3( 1., .88, .74 ) * ( .09 + .22 * ( .5 + .5 * lu.y ) ) * mix( 1., 1.5, uNight ); } else { vec3 un = normalize( ( vec4( normalize( vNormal ), 0. ) * viewMatrix ).xyz ); float sn = uSnow * smoothstep( .55, .95, un.y ) * step( .5, vS ) * .7; diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .8, .83, .88 ), sn ); }',
    rough: 'roughnessFactor = vS > 5.5 ? mix( .55, .25, uWet ) : vS < .5 ? .6 : vS > .5 && vS < 1.5 ? .55 : .88;',
  });
  const d = new THREE.MeshDepthMaterial(); d.customProgramCacheKey = () => 'peopleDepth'; d.onBeforeCompile = s => { s.uniforms.uTime = U.uTime; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;' + POSE).replace('#include <begin_vertex>', 'vec3 pP, pN; pose( pP, pN ); vec3 transformed = pP;'); };
  return { m, d };
}

export function buildPeople(scene, world) {
  // ---- the drawn lists: detailed bodies close by, simple ones further off
  let used = 0; const pool = new THREE.InstancedInterleavedBuffer(new Float32Array((MAX + 390) * 12), 12).setUsage(THREE.DynamicDrawUsage), P = pool.array;      // one buffer, one upload
  const { m, d } = materials(), lists = [[1, 130], [0, MAX + 260]].map(([detail, cap]) => {
    const g = body(detail), at = used * 12; used += cap; ['aT', 'aM', 'aC'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(pool, 4, at + i * 4))); g.instanceCount = 0; const o = new THREE.Mesh(g, m); o.customDepthMaterial = d; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.matrixAutoUpdate = false;
    const L = { g, at, o, cap, n: 0 }; o.onBeforeShadow = (r, q, c, sc) => { g.instanceCount = sc.right < (detail ? 60 : 30) ? L.n : 0; }; o.onAfterShadow = () => { g.instanceCount = L.n; }; scene.add(o); return L;
  });
  const draw = (l, x, y, z, a, ph, amp, h, f, c) => { const L = lists[l]; if (L.n >= L.cap) return; const i = L.at + L.n++ * 12; P[i] = x; P[i + 1] = y; P[i + 2] = z; P[i + 3] = a; P[i + 4] = ph; P[i + 5] = amp; P[i + 6] = h; P[i + 7] = f; P.set(c, i + 8); };

  // ---- the pavements: polylines, what joins at their ends, and a grid of places to appear
  // squares have no mapped paths: add straight strolls across them
  const across = []; for (let t = 0; t < 26000 && across.length < 700; t++) { const x = (Math.random() - .5) * 1900, z = (Math.random() - .5) * 1900; if (world.surfaceAt(x, z) !== 4) continue; const a = Math.random() * TAU, l = 14 + Math.random() * 34; let n = 0; while (n < l && world.surfaceAt(x + cos(a) * n, z + sin(a) * n) === 4) n += 1; if (n < 12 || world.blocked(x, z, .5) || world.ray(x, z, cos(a), sin(a), n) < n - .1) continue; across.push([x, z, x + cos(a) * (n - 1), z + sin(a) * (n - 1)]); }
  const own = world.graph.walks.length, walks = world.graph.walks.concat(across).map((p, k) => { const c = [0]; for (let i = 2; i < p.length; i += 2) c.push(c.at(-1) + hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1])); return { p, c, len: c.at(-1), ends: [[], []], sq: k >= own }; }).filter(w => w.len > 3);
  const key = (x, z, s) => floor((x + 2000) / s) * 4096 + floor((z + 2000) / s), hash = new Map(), spots = new Map(), into = (map, k, v) => (map.get(k) || map.set(k, []).get(k)).push(v);
  walks.forEach((w, q) => { for (let i = 0; i < w.p.length; i += 2) into(hash, key(w.p[i], w.p[i + 1], 4), [q, i / 2]); for (let s = 3; s < w.len; s += 9) { const [x, z] = point(w, s); if (margin(x, z) > 30) into(spots, key(x, z, CELL_), [q, s, x, z]); } });
  walks.forEach((w, q) => { for (const e of [0, 1]) { const i = e ? w.p.length - 2 : 0, x = w.p[i], z = w.p[i + 1]; const R = w.sq ? 14 : 3.5, n = w.sq ? 4 : 1; for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) for (const [r, k] of hash.get(key(x + a * 4, z + b * 4, 4)) || []) { const dx = walks[r].p[k * 2] - x, dz = walks[r].p[k * 2 + 1] - z, l = hypot(dx, dz); if (r !== q && l < R && (l < 3.5 || world.ray(x, z, dx / l, dz / l, l) > l - .1)) w.ends[e].push([r, walks[r].c[k]]); } } });
  function point(w, s) { const { p, c } = w; s = clamp(s, 0, w.len); let i = 0; while (i < c.length - 2 && c[i + 1] < s) i++; const t = (s - c[i]) / (c[i + 1] - c[i] || 1), dx = p[i * 2 + 2] - p[i * 2], dz = p[i * 2 + 3] - p[i * 2 + 1], l = hypot(dx, dz) || 1; return [p[i * 2] + dx * t, p[i * 2 + 1] + dz * t, dx / l, dz / l]; }

  const seats = new Map(); for (const s of world.seats || []) into(seats, key(s[0], s[2], CELL_), s);
  const folk = Array.from({ length: MAX }, () => ({ on: false, x: 1e5, y: 0, z: 1e5, vx: 0, vz: 0, a: 0, ph: 0, amp: 0, flee: 0, wait: 0, fl: 0, c: [0, 0, 0, 0] })), F = new THREE.Vector3(); let density = 1, target = 0, fresh = true, tick = 0; const was = new THREE.Vector3();
  const dress = q => { q.sex = Math.random() < .5; q.h = (q.sex ? 1.0 : .94) + (Math.random() - .5) * .11; q.f = (q.sex ? 0 : Math.random() < .75 ? LONG : 0) | (Math.random() < .28 ? PACK : 0) | (!q.sex && Math.random() < .35 ? SKIRT : Math.random() < .12 ? SKIRT : 0); q.seed = .02 + Math.random() * .96; q.umb = Math.random() < .62; q.c = [pick(TOPS), pick(LEGS), pick(SKIN), pick(HAIR)]; q.pace = 1.15 + Math.random() * .45; };
  const put = (q, w, s, dir, off) => { const [x, z, dx, dz] = point(walks[w], s); let ox = x - dz * off * dir, oz = z + dx * off * dir; if (world.blocked(ox, oz, .35)) { off = 0; ox = x; oz = z; if (world.blocked(x, z, .25)) return false; } Object.assign(q, { on: true, w, s, dir, off, x: ox, z: oz, y: world.baseY(ox, oz, world.levelOf(ox, oz, dx, dz)), a: Math.atan2(-dz * dir, dx * dir), ph: Math.random() * TAU, amp: 1, fl: 0, alert: .3 + Math.random() * .75, flee: 0, wait: 0, stand: 0, vx: 0, vz: 0, turned: 0 }); return true; };
  const seen = (cam, x, z) => { const dx = x - cam.position.x, dz = z - cam.position.z, l = hypot(dx, dz) || 1; return (dx * F.x + dz * F.z) / l > .35; };
  const spawn = (cam) => {
    const ang = Math.random() * TAU, r = fresh ? 8 + 95 * Math.sqrt(Math.random()) : 48 + Math.random() * 62, x = cam.position.x + cos(ang) * r, z = cam.position.z + sin(ang) * r, list = spots.get(key(x, z, CELL_)); if (!list) return; const [w, spot] = list[Math.random() * list.length | 0], s = clamp(spot + (Math.random() - .5) * 9, .5, walks[w].len - .5), [sx, sz] = point(walks[w], s), far = hypot(sx - cam.position.x, sz - cam.position.z);
    if (far > FAR - 8 || !fresh && far < 85 && seen(cam, sx, sz) || Math.random() > .22 + .78 * Math.exp(-hypot(sx - 60, sz) / 420)) return; if (world.surfaceAt(sx, sz) > 5) return;
    for (const e of folk) if (e.on && abs(e.x - sx) < 1.8 && abs(e.z - sz) < 1.8) return;      // not on top of somebody
    const q = folk.find(q => !q.on); if (!q) return; dress(q); const wide = world.surfaceAt(sx, sz) === 4 ? 2.6 : .7; if (!put(q, w, s, Math.random() < .5 ? 1 : -1, (Math.random() - .3) * wide)) return;
    if (Math.random() < .34) { const e = folk.find(e => !e.on); if (e) { dress(e); if (put(e, w, s, q.dir, q.off + .72)) { e.pace = q.pace; e.a = q.a; if (Math.random() < .4) { q.stand = e.stand = 8 + Math.random() * 40; const a = Math.atan2(-(e.z - q.z), e.x - q.x); q.a = a; e.a = a + Math.PI; } } } }
  };

  // ---- knocked off their feet
  const launch = (q, vx, vy, vz) => {
    if (q.fl === 0 || q.fl === 3) { q.cy = q.y + .95 * q.h; q.ph = 0; q.a = Math.atan2(-vz, vx) + (Math.random() < .5 ? Math.PI : 0) + (Math.random() - .5) * .9; } else q.cy += .1;
    const s = hypot(vx, vz), k = Math.min(1, 34 / (s + .01)); q.fl = 1; q.vx = vx * k; q.vz = vz * k; q.vy = Math.min(24, vy); q.spin = (Math.random() < .5 ? -1 : 1) * (2.5 + Math.min(9, s * .3 + vy * .25) * (.6 + .6 * Math.random())); q.amp = 1; q.tm = 0; q.flee = q.stand = 0; api.hits++; api.power = Math.max(api.power, s + vy);
  };
  const back = q => {      // on their feet again: the nearest pavement they can walk to
    let best = 1e9; for (let r = 0; r < 7 && best > 1e8; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (Math.max(abs(a), abs(b)) === r) for (const [w, i] of hash.get(key(q.x + a * 4, q.z + b * 4, 4)) || []) { const dx = walks[w].p[i * 2] - q.x, dz = walks[w].p[i * 2 + 1] - q.z, d = hypot(dx, dz) || .01; if (d < best && world.ray(q.x, q.z, dx / d, dz / d, d) > d - .1) { best = d; q.w = w; q.s = walks[w].c[i]; } }
    if (best > 1e8) q.stand = 1e9;
  };
  const tumble = (q, dt) => {
    q.tm += dt; const h = q.h;
    if (q.fl === 1) {
      q.vy -= 14 * dt; const x = q.x + q.vx * dt, z = q.z + q.vz * dt, feet = q.cy - .3; if (world.wallAt(x, z, feet) || margin(x, z) < 5) { const s = hypot(q.vx, q.vz); if (s > 5) api.thuds.push([q.x, q.cy, q.z, s]); q.vx *= -.3; q.vz *= -.3; q.spin *= -.6; } else { q.x = x; q.z = z; }
      q.cy += q.vy * dt; q.ph += q.spin * dt; const fl = world.floorAt(q.x, q.z, q.cy), low = fl + (.14 + .8 * abs(cos(q.ph))) * h;
      if (q.cy < low) {
        const v = -q.vy; q.cy = low; if (v > 3.2) { q.vy = v * .33; q.vx *= .72; q.vz *= .72; q.spin *= .65; api.thuds.push([q.x, fl, q.z, v]); }
        else { q.vy = 0; const s = hypot(q.vx, q.vz), k = Math.max(0, 1 - 8.5 * dt / (s + .001)); q.vx *= k; q.vz *= k; q.spin *= Math.exp(-14 * dt); const to = (Math.round(q.ph / Math.PI - .5) + .5) * Math.PI; q.ph += (to - q.ph) * (1 - Math.exp(-8 * dt)); q.cy = fl + (.14 + .8 * abs(cos(q.ph))) * h; q.amp = damp(q.amp, .12, 5, dt); if (s < .4 && abs(to - q.ph) < .1) { q.fl = 2; q.tm = 0; q.lie = .8 + Math.random() * 2.2; q.roof = fl > world.groundY(q.x, q.z) + .5; q.vx = q.vz = 0; } }
      } else q.amp = damp(q.amp, 1, 6, dt);
    } else if (q.fl === 2) { q.amp = damp(q.amp, q.tm > q.lie - .5 ? .3 : 0, 5, dt); if (q.tm > q.lie && !q.roof) { q.fl = 3; q.tm = 0; q.ph = Math.atan2(sin(q.ph), cos(q.ph)); q.from = q.ph; q.low = q.cy; } }
    else { const k = Math.min(1, q.tm / .75), e = k * k * (3 - 2 * k), g = q.room ?? world.baseY(q.x, q.z, q.low); q.ph = q.from * (1 - e); q.amp = .25 * sin(k * Math.PI); q.cy = Math.max(q.low + (g + .95 * h - q.low) * e, g + (.14 + .8 * abs(cos(q.ph))) * h * .94); if (k === 1) { q.fl = 0; q.y = g; q.amp = 0; q.ph = 0; if (q.room !== undefined) return; back(q); const dx = q.x - hero.x, dz = q.z - hero.z, d = hypot(dx, dz) || 1; q.fx = dx / d; q.fz = dz / d; q.flee = q.stand ? 0 : 1.6 + Math.random() * 1.6; } }
    if (q.fl) q.y = q.cy - .95 * h;
  };
  // ---- cafe guests, made up from their seat's position
  let hour = 14, wetDay = false, hero = { x: 0, z: 0 }; const up = new Set(), full = () => wetDay || hour <= 9 || hour >= 23.3 ? 0 : (hour > 11 && hour < 21 ? .46 : .25) * (.3 + .7 * density);
  const guest = s => { const f = full(), r = abs(sin(s[0] * 12.9898 + s[2] * 78.233) * 43758.5453) % 1; if (r > f || up.has(s)) return null; const n = r * 9973 / .46, p = a => hex(a[floor(n * 7.3 + a.length * 3) % a.length]); return { h: .95 + (n % 1) * .08, f: (n % 2 < 1 ? LONG : 0), talk: n % 3 < 1.4 ? TALK : 0, seed: .02 + (n * .37 % 1) * .96, c: [p(TOPS), p(LEGS), p(SKIN), p(HAIR)] }; };
  const tables = (x, z, r, f) => { const n = Math.ceil(r / CELL_); for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) for (const s of seats.get(key(x + a * CELL_, z + b * CELL_, CELL_)) || []) f(s); };
  const rouse = s => { const g = guest(s); if (!g) return null; let q = folk.find(q => !q.on); if (!q) { let far = 0; for (const o of folk) { const d = o.fl ? 0 : hypot(o.x - s[0], o.z - s[2]); if (d > far) { far = d; q = o; } } } if (!q) return null; up.add(s); Object.assign(q, { on: true, x: s[0], y: s[1], z: s[2], a: s[3], h: g.h, f: g.f, seed: g.seed, umb: false, c: g.c, pace: 1.3, dir: 1, off: 0, fl: 0, alert: .6, flee: 0, wait: 0, stand: 0, w: 0, s: 0 }); return q; };

  // ---- people inside the houses of rooms.js: they stay there, walk their round, and get up again where they belong
  const inn = (world.insiders || []).map((s, i) => { const q = { on: true, ph: i, amp: 0, fl: 0, vx: 0, vz: 0, k: 0, rest: 2 + i % 4 }; dress(q); const own = q.c; if (s.sex !== undefined) q.sex = s.sex; Object.assign(q, s, { home: [s.x, s.z, s.a], f: 128 | (q.sex ? 0 : LONG) }); q.c = own.map((c, j) => s.c?.[j] ? hex(s.c[j]) : c); q.own = s; return q; }), IN = { seated: 0 };
  const indoors = (dt, cam) => {
    for (const q of inn) {
      const d = hypot(q.x - cam.position.x, q.z - cam.position.z); if (d > 75) continue; let talk = q.talk && (q.seed + uT * .05) % 1 < .6, sit = q.sit && !q.up;
      q.own.away = q.up; if (q.fl) { tumble(q, dt); q.up = true; } else if (q.path && !q.up) {      // to and fro between the points of the path
        const to = q.path[q.k], dx = to[0] - q.x, dz = to[1] - q.z, l = hypot(dx, dz); if (l < .12) { q.amp = damp(q.amp, 0, 7, dt); if ((q.rest -= dt) < 0) { q.k = (q.k + 1) % q.path.length; q.rest = q.k % 2 ? .05 : 3 + 6 * Math.random(); } } else { const v = min(1.25, l * 3 + .2), a = Math.atan2(-dz, dx); q.x += dx / l * v * dt; q.z += dz / l * v * dt; q.a += Math.atan2(sin(a - q.a), cos(a - q.a)) * (1 - Math.exp(-7 * dt)); q.amp = damp(q.amp, 1, 7, dt); q.ph += v * dt * TAU / 1.45; }
      } else if (q.up) { const dx = q.home[0] - q.x, dz = q.home[1] - q.z, l = hypot(dx, dz); if (l < .1) { [q.x, q.z, q.a] = q.home; q.up = false; q.y = q.room; } else { const a = Math.atan2(-dz, dx); q.y = damp(q.y, q.room, 10, dt); q.x += dx / l * 1.3 * dt; q.z += dz / l * 1.3 * dt; q.a += Math.atan2(sin(a - q.a), cos(a - q.a)) * (1 - Math.exp(-7 * dt)); q.amp = 1; q.ph += 1.3 * dt * TAU / 1.45; } }
      else if (q.run) { q.amp = damp(q.amp, 1.25, 5, dt); q.ph += q.run * dt * TAU / 2.5; } else q.amp = damp(q.amp, 0, 7, dt);
      const x = q.x - cam.position.x, z = q.z - cam.position.z; if (d > 20 && (x * F.x + z * F.z) / d < .1) continue; draw(d < NEAR ? 0 : 1, q.x, q.y, q.z, q.a, q.ph, q.amp, q.h, (q.f | (q.fl ? FLY : (sit ? SIT : 0) | (talk ? TALK : 0))) + q.seed, q.c);
      if (q.mirror && d < 30) { const m = q.mirror(q); if (m) draw(1, m[0], q.y, m[1], m[2], q.ph, q.amp, q.h, (q.f | (q.fl ? FLY : (sit ? SIT : 0) | (talk ? TALK : 0))) + q.seed, q.c); }
    }
  }; let uT = 0;

  const api = {
    hits: 0, power: 0, thuds: [],
    /** Throws everyone within r outwards; test(dx, dz) can narrow it. Those just outside run. Returns how many flew. */
    blast(x, y, z, r, power, test, vx = 0, vz = 0) {
      const n = api.hits, go = q => { const dx = q.x - x, dz = q.z - z, d = hypot(dx, dz) || .3; if (d < r && abs(q.y - y) < 6 && (!test || test(dx / d, dz / d))) { const k = power * (1 - .55 * d / r); launch(q, dx / d * k + vx, k * (.42 + .3 * Math.random()), dz / d * k + vz); } else if (d < r * 2 + 14 && !q.fl) { q.fx = dx / d; q.fz = dz / d; q.flee = 1.5 + Math.random() * 2.5; q.stand = 0; } };
      tables(x, z, r + 2, s => { const dx = s[0] - x, dz = s[2] - z, d = hypot(dx, dz) || .3; if (d < r * 1.3 && (!test || test(dx / d, dz / d))) rouse(s); }); for (const q of folk) if (q.on) go(q); for (const q of inn) { const dx = q.x - x, dz = q.z - z, d = hypot(dx, dz) || .3; if (d < r && abs(q.y - y) < 2.5 && (!test || test(dx / d, dz / d))) { const k = min(9, power) * (1 - .55 * d / r); launch(q, dx / d * k + vx * .4, k * .5, dz / d * k + vz * .4); } } return api.hits - n;
    },
    /** Music: everybody within r metres dances for so many seconds. */
    dance(x, y, z, r, sec) { for (const q of folk) if (q.on && !q.fl && (q.x - x) ** 2 + (q.z - z) ** 2 < r * r && abs(q.y - y) < 8) { q.jig = sec; q.flee = 0; } tables(x, z, r * .6, s => { if (Math.random() < .25) rouse(s); }); },
    people: folk, setDensity(k) { density = k; }, near(x, z, r, out) { out.length = 0; for (const q of folk) if (q.on && !q.stand && q.fl !== 1 && (q.x - x) ** 2 + (q.z - z) ** 2 < r * r) out.push(q); return out; },
    /** Nobody within r metres: for the moment a film camera is set up there. */
    clear(x, z, r) { for (const q of folk) if (q.on && (q.x - x) ** 2 + (q.z - z) ** 2 < r * r) { q.on = false; q.fl = 0; q.x = q.z = 1e5; } },
    /** 0 to 1: how lively it sounds here. */
    density(x, z) { let n = 0; for (const q of folk) if (q.on && (q.x - x) ** 2 + (q.z - z) ** 2 < 900) n++; return clamp((n + api.seated * .5) / 26); }, seated: 0,
    update(dt, player, cam, time, state) {
      if (was.distanceToSquared(cam.position) > 6400) fresh = true; was.copy(cam.position);      // moved elsewhere at once: fill the streets there
      cam.getWorldDirection(F); const hl = hypot(F.x, F.z) || 1; F.x /= hl; F.z /= hl; hero = player; const px = player.x, pz = player.z, walker = player.halfL < 1, sp = hypot(player.vx, player.vz), h = hour = state.hour ?? 14, day = h < 5.5 ? .05 : h < 8 ? .35 : h < 19 ? 1 : h < 22 ? .6 : .25;
      target = Math.round(MAX * density * day * (1 - .45 * (state.rain || 0)) * (1 - .25 * (state.snow || 0))); let on = 0; for (const q of folk) on += q.on;
      if (fresh) { for (const q of folk) if (q.on && hypot(q.x - cam.position.x, q.z - cam.position.z) > FAR) { q.on = false; q.x = q.z = 1e5; } on = 0; for (const q of folk) on += q.on; }
      for (let k = fresh ? 1400 : 5; k-- && on < target;) { spawn(cam); if (fresh || k === 0) { on = 0; for (const q of folk) on += q.on; } } fresh = false; tick++;
      const rain = (state.rain || 0) > .15; wetDay = rain || (state.snow || 0) >= .1; if (fresh) up.clear(); if (!player.high && sp > (walker ? 8 : 2.2)) { const c = cos(player.heading), s = sin(player.heading); tables(px, pz, 6, e => { const u = (e[0] - px) * c - (e[2] - pz) * s, v = (e[0] - px) * s + (e[2] - pz) * c; if (abs(u) < player.halfL + .5 && abs(v) < player.halfW + .45) rouse(e); }); }
      for (let i = 0; i < MAX; i++) {
        const q = folk[i]; if (!q.on) continue; const cx = q.x - cam.position.x, cz = q.z - cam.position.z, cd = hypot(cx, cz); if (cd > FAR || on > target + 12 && cd > 40 && !seen(cam, q.x, q.z)) { q.on = false; q.x = q.z = 1e5; on--; continue; }
        // ---- a car coming? step aside, quickly
        const rx = q.x - px, rz = q.z - pz, rd = hypot(rx, rz);
        if (rd < 34 && abs(q.y - player.y) < 6) {
          const tc = sp > 1.5 ? (rx * player.vx + rz * player.vz) / (sp * sp) : -1, mx = rx - player.vx * tc, mz = rz - player.vz * tc, miss = hypot(mx, mz);
          if (sp > (walker ? 7 : 1.5) && tc > -.1 && tc < q.alert && miss < 2.0 || player.horn && rd < 13 && tc > 0) { if (q.flee <= 0) { let ux = mx / (miss || 1), uz = mz / (miss || 1); if (miss < .25) { ux = -player.vz / (sp || 1); uz = player.vx / (sp || 1); if (i & 1) { ux = -ux; uz = -uz; } } if (world.blocked(q.x + ux * 1.6, q.z + uz * 1.6, .3) && !world.blocked(q.x - ux * 2.6, q.z - uz * 2.6, .3)) { ux = -ux; uz = -uz; } q.fx = ux; q.fz = uz; } q.flee = .75; q.stand = 0; }
          const c = cos(player.heading), s = sin(player.heading), u = rx * c - rz * s, v = rx * s + rz * c, HL = player.halfL + .38, V = player.halfW + .38;      // never inside the car
          if (abs(u) < HL && abs(v) < V && !player.high && !(q.fl === 1 && q.tm < .5)) { if (sp > (walker ? 8 : 2.6)) { const o = (v / V) * sp * .35, f = .95 + Math.random() * .3; launch(q, player.vx * f + o * s, 1.6 + sp * (.24 + .14 * Math.random()), player.vz * f + o * c); tumble(q, dt); continue; } if (q.fl) { tumble(q, dt); continue; } const k = Math.sign(v) || 1, nx = q.x + (V - abs(v)) * k * s, nz = q.z + (V - abs(v)) * k * c; if (world.blocked(nx, nz, .2)) { q.on = false; q.x = q.z = 1e5; continue; } q.x = nx; q.z = nz; q.fx = k * s; q.fz = k * c; q.flee = .75; q.stand = 0; }
        }
        if (q.fl) { tumble(q, dt); continue; }
        const own = player.car; if (own) { const ox = q.x - own.x, oz = q.z - own.z; if (ox * ox + oz * oz < 9 && abs(q.y - own.y) < 3) { const c = cos(own.a), s = sin(own.a), u = ox * c - oz * s, v = ox * s + oz * c, V = own.hw + .35; if (abs(u) < own.hl + .35 && abs(v) < V) { const k = (V - abs(v)) * (Math.sign(v) || 1); q.x += k * s; q.z += k * c; } } }
        if (q.jig > 0) { q.jig -= dt; q.vx = q.vz = 0; q.beat = (q.beat ?? i) + dt * TAU / .72; q.a += dt * (i & 1 ? 2.6 : -2.6) * (.6 + .4 * sin(q.beat * .5)); q.ph += dt * 8.7; q.amp = damp(q.amp, 1.15, 9, dt); q.hop = abs(sin(q.beat)) * .34; if (q.jig <= 0) q.hop = 0; continue; }
        let vx = 0, vz = 0, want = 0, face = q.a;
        if (q.flee > 0) { q.flee -= dt; if (q.flee <= 0) back(q); vx = q.fx * 4.4; vz = q.fz * 4.4; if (world.blocked(q.x + q.fx * .5, q.z + q.fz * .5, .28)) { const t = vx; vx = -vz * .7; vz = t * .7; if (world.blocked(q.x + vx * .12, q.z + vz * .12, .28)) vx = vz = 0; } want = 1.75; }
        else if (q.stand > 0) { q.stand -= dt; }
        else {
          const w = walks[q.w], [tx, tz, dx, dz] = point(w, q.s + q.dir * 1.3), gx = tx - dz * q.off * q.dir - q.x, gz = tz + dx * q.off * q.dir - q.z, l = hypot(gx, gz) || 1; vx = gx / l * q.pace; vz = gz / l * q.pace; want = clamp(q.pace / 1.3, .6, 1.25);
          if (l < 2.6) q.s += q.dir * q.pace * dt; if (q.s < 0 || q.s > w.len) { const o = w.ends[q.s < 0 ? 0 : 1], e = o.length && o[Math.random() * o.length | 0]; if (e) { q.w = e[0]; q.s = e[1]; q.dir = e[1] < 1 ? 1 : e[1] > walks[e[0]].len - 1 ? -1 : Math.random() < .5 ? 1 : -1; } else { q.dir = -q.dir; q.s = clamp(q.s, 0, w.len); } }
          // look before stepping off the kerb
          if (cd < 70 && world.surfaceAt(q.x + vx * .8, q.z + vz * .8) > 5 && world.surfaceAt(q.x, q.z) <= 5) { let busy = false; const chk = (x, z, ux, uz) => { const ex = q.x - x, ez = q.z - z, v = hypot(ux, uz), d = hypot(ex, ez); if (v > 1.2 && d < 7 + v * 3.2 && ex * ux + ez * uz > .55 * d * v) busy = true; }; chk(px, pz, player.vx, player.vz); for (const c of world.traffic?.cars || []) if (c.on) chk(c.x, c.z, c.vx, c.vz); if (busy) { vx = vz = 0; want = 0; if ((q.wait += dt) > 14) { q.wait = 0; q.dir = -q.dir; } } }
          // around lamps, benches and each other
          if (cd < 45 && want) { const f = world.furniture; if (f) for (const j of f.near(q.x, q.z)) { const o = f.colliders[j]; const ex = q.x - o.x, ez = q.z - o.z, e = hypot(ex, ez) || 1, r = (o.r || .2) + .42; if (e < r && !o.gone) { const side = ex * -vz + ez * vx > 0 ? 1 : -1; vx += (ex / e * .9 - vz * side * .5) * (1 + (r - e) * 2); vz += (ez / e * .9 + vx * side * .3) * (1 + (r - e) * 2); } } for (const o of folk) if (o !== q && o.on) { const ex = q.x - o.x, ez = q.z - o.z, e = ex * ex + ez * ez; if (e < .36 && e > 1e-4) { const k = .5 / Math.sqrt(e); vx += ex * k; vz += ez * k; } } }
        }
        const k = 1 - Math.exp(-(q.flee > 0 ? 12 : 6) * dt); q.vx += (vx - q.vx) * k; q.vz += (vz - q.vz) * k; const v = hypot(q.vx, q.vz); q.x += q.vx * dt; q.z += q.vz * dt; if (v > .3) face = Math.atan2(-q.vz, q.vx); const da = Math.atan2(sin(face - q.a), cos(face - q.a)); q.a += da * (1 - Math.exp(-(q.flee > 0 ? 14 : 7) * dt));
        q.amp = damp(q.amp, v < .15 ? 0 : want, 7, dt); q.ph += v * dt * TAU / (3.6 * q.h * Math.max(.18, sin(.43 * Math.max(.35, q.amp))) * (q.amp > 1.4 ? 1.35 : 1)); if (q.ph > 1e3) q.ph -= TAU * 100; if (cd < 60 || (tick + i) % 4 === 0) q.y = damp(q.y, world.baseY(q.x, q.z, q.y + .3), 14, cd < 60 ? dt : dt * 4);
      }
      // ---- draw lists
      for (const L of lists) L.n = 0; for (const q of folk) if (q.on) { const x = q.x - cam.position.x, z = q.z - cam.position.z, d = hypot(x, z); if (d > 26 && (x * F.x + z * F.z) / d < .1) continue; draw(d < NEAR ? 0 : 1, q.x, q.y + (q.jig > 0 && !q.fl ? q.hop || 0 : 0), q.z, q.a, q.ph, q.amp, q.h, (q.f | (q.fl ? FLY : (rain && q.umb && q.flee <= 0 ? UMB : 0) | (q.stand > 0 ? TALK : 0))) + q.seed, q.c); }
      api.seated = 0; if (seats.size && full()) tables(cam.position.x, cam.position.z, 80, s => { const x = s[0] - cam.position.x, z = s[2] - cam.position.z, d = hypot(x, z); if (d > 80 || d > 28 && (x * F.x + z * F.z) / d < .1) return; const g = guest(s); if (!g) return; if (d < 28) api.seated++; if (d < 14 || (x * F.x + z * F.z) / d > .1) draw(d < NEAR * .7 ? 0 : 1, s[0], s[1], s[2], s[3], 0, 0, g.h, (SIT | g.f | g.talk) + g.seed, g.c); });
      if (inn.length) { uT += dt; indoors(dt, cam); }
      pool.clearUpdateRanges(); for (const L of lists) { L.g.instanceCount = L.n; L.o.visible = L.n > 0; if (L.n) pool.addUpdateRange(L.at, L.n * 12); } pool.needsUpdate = true;
    },
  };
  world.people = api; return api;
}
