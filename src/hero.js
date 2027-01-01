// The player on foot: runs, climbs houses, slams the ground, throws cars, turns into the Bahkauv to leap, flies with the storm axe or on the robot's boosters, swings on the Roof runner's hook.
import * as THREE from 'three';
import { U, patch, clamp, lerp, smooth, damp, margin, keepIn } from './common.js';
import { flame } from './effects.js';
import { NAMES, BODIES, joints, axe, gun, ANK, BALL } from './bodies.js';
import { SEAT } from './bike.js';
import { Hook } from './hook.js';
import { GIFTS } from './gifts.js';

const { sin, cos, hypot, abs, PI, sign, max, min, exp } = Math, TAU = PI * 2, wrap = a => Math.atan2(sin(a), cos(a));
/** Every body has its own skeleton pose over the same bones, so changing shape never interrupts the movement. */
function model(scene) {
  const glow = { value: 1 }, swell = { value: 0 }, flash = { value: 0 }, indoors = { value: 0 }, mat = patch(new THREE.MeshStandardMaterial({ roughness: .5, metalness: 0, side: THREE.DoubleSide }), 'hero', {
    vHead: 'attribute vec3 aC, aK; varying vec3 vC, vK, vO; uniform float uSwell;', vMain: 'vC = aC; vK = aK; vO = position; transformed += objectNormal * uSwell; if ( aK.z > 9.5 && aK.z < 10.5 ) transformed += objectNormal * ( sin( position.y * 41. + uTime * 9. ) * .5 + sin( position.x * 37. + position.z * 31. - uTime * 6. ) * .5 ) * ( .0022 + aK.x * .03 );', fHead: 'varying vec3 vC, vK, vO; uniform float uSuit, uFlash, uIn; float gBump = 0., gMetal = 0., gRough = .5, gFuzz = .25;',
    color: /* glsl */`
      float kd = floor( vK.z + .5 ), nigh = smoothstep( 3.6, 1.0, length( vW - cameraPosition ) ); vec3 cc = vC; vec2 a2 = vec2( vO.x * .8 + vO.z, vO.y ), b2 = vec2( vO.z * .8 - vO.x, vO.y ); gRough = vK.x;
      if ( kd < .5 ) {}
      else if ( kd < 2.5 ) { float f = noise( a2 * vec2( 17., 14. ) + 3. ) * .62 + noise( b2 * vec2( 37., 29. ) ) * .38, w = kd < 1.5 ? sin( vO.y * 1400. ) * sin( a2.x * 1400. ) : sin( ( a2.x + a2.y ) * 1700. ); gBump = f * .0034 + w * .00012 * nigh; cc *= .74 + .46 * f + .13 * w * nigh * nigh; gFuzz = .85; if ( kd > 1.5 ) cc = mix( cc, cc * 1.9 + .02, .5 * smoothstep( .45, .8, noise( a2 * vec2( 8., 5. ) ) ) * smoothstep( .95, .75, vO.y ) * smoothstep( .1, .4, vO.y ) ); }      // cloth, jeans worn pale at the thighs
      else if ( kd < 3.5 ) { float f = noise( a2 * 70. ) - .5; cc *= 1. + f * vec3( .06, .14, .13 ); gBump = noise( a2 * 520. ) * .00012 * nigh; gRough = mix( .58, .40, noise( a2 * 24. ) ); gFuzz = .45; }
      else if ( kd < 4.5 ) { float f = noise( vec2( a2.x * 210., vO.y * 11. + a2.x * 30. ) ) * .6 + noise( vec2( b2.x * 420., vO.y * 19. ) ) * .4; cc *= .45 + 1.1 * f; gBump = f * .0021; gFuzz = .6; }
      else if ( kd < 5.5 ) { float s = smoothstep( .70, .78, noise( a2 * vec2( 26., 150. ) ) ) * smoothstep( .5, .7, noise( b2 * 9. ) ), d = smoothstep( .75, .0, vO.y ) * noise( a2 * vec2( 22., 9. ) ); cc *= .95 + .08 * noise( a2 * 30. ); cc = mix( cc, cc * .45 + .03, s * .55 * nigh ); cc = mix( cc, vec3( .11, .095, .08 ), d * .34 ); gRough = mix( vK.x, .62, max( s * .5, d * .6 ) ); gMetal = .18; }      // painted armour: scratches, dust from the street
      else if ( kd < 6.5 ) { float f = noise( vec2( a2.x * 30., vO.y * 420. ) ); gMetal = 1.; gRough = vK.x * ( .75 + .6 * noise( a2 * 26. ) ); cc *= .82 + .30 * f; }
      else if ( kd < 7.5 ) { float w = sin( a2.x * 620. ) * sin( vO.y * 620. ); cc *= .85 + .35 * smoothstep( -.2, .5, w ) * nigh + .12 * noise( a2 * 30. ); gBump = w * .0004 * nigh; }
      else if ( kd < 8.5 ) { float f = noise( a2 * 62. ) * .6 + noise( b2 * 130. ) * .4, g = abs( f - .5 ) * 2., soft = vK.x < .5 ? .30 : 1.; cc *= mix( 1.12, .70 + .75 * smoothstep( 0., .5, g ), soft ); gBump = smoothstep( 0., .45, g ) * .0026 * soft; gRough = vK.x * mix( 1.25, .8, g ); gFuzz = .5; }      // leather and hide
      else if ( kd > 14.5 ) {      // a shadow: black, and frayed away like smoke towards the ground
        float n = noise( a2 * vec2( 15., 5. ) + vec2( 0., uTime * .9 ) ) * .62 + noise( b2 * vec2( 34., 13. ) + vec2( uTime * .3, uTime * 1.7 ) ) * .38; if ( vK.x > .85 && n < 1.02 * smoothstep( .62, -.10, vO.y ) ) discard; cc = vec3( .004, .003, .007 ); gRough = 1.; gMetal = 1.; gFuzz = 0.; }
      else if ( kd > 13.5 ) { gRough = .95; gFuzz = 0.; }      // drawn with a pen, see below
      else if ( kd > 12.5 ) {      // paper: printed (rough .9), blank (.75) or the red and blue edge of an airmail envelope (.4)
        float r = ( vO.y + vO.x * .35 ) * 104., q = fract( r ), big = step( .80, fract( floor( r / 9. ) * .37 ) ), r2 = r / 4.5, far = smoothstep( 9., 2.5, length( vW - cameraPosition ) ), w = smoothstep( .38, .44, noise( vec2( a2.x * 96., floor( r ) * 7.3 ) ) ) * smoothstep( .18, .32, q ) * smoothstep( .86, .70, q ) * step( .07, fract( a2.x * 6.5 + .5 ) ); { float t = fract( r2 ); w = mix( w, smoothstep( .40, .44, noise( vec2( a2.x * 30., floor( r2 ) * 5.1 ) ) ) * smoothstep( .22, .28, t ) * smoothstep( .82, .76, t ) * 1.25, big ); }      // body text, and now and then a headline
        cc *= .93 + .09 * noise( a2 * 5. );
        if ( vK.x > .8 ) cc = mix( cc, vec3( .10, .10, .11 ), mix( .17 + .22 * big * step( .25, fract( r2 ) ), w * .66, far ) ); else if ( vK.x < .5 ) { float s = fract( ( vO.y + vO.x + abs( vO.z ) ) * 9. ); cc = s < .28 ? vec3( .60, .030, .035 ) : s > .5 && s < .78 ? vec3( .025, .075, .34 ) : cc; } gRough = .86; gBump = noise( a2 * 90. ) * .0004 * nigh; gFuzz = .35; }
      else if ( kd > 11.5 ) {      // old bronze: verdigris where the rain runs, bare metal between
        float f = noise( a2 * 7. + 2. ) * .6 + noise( b2 * 21. ) * .4, g = noise( vec2( a2.x * 36., vO.y * 4.5 ) ) * .6 + noise( b2 * 88. ) * .4, d = noise( b2 * vec2( 52., 9. ) + 4. ), w = smoothstep( .30, .95, f * .55 + g * .30 + d * .32 ) * ( .35 + .65 * smoothstep( .35, .65, d ) ); cc *= .60 + .85 * f; cc = mix( cc, vec3( .105, .250, .200 ) * ( .55 + .8 * g ), w * .80 ); gMetal = mix( .90, .25, w ); gRough = mix( vK.x * ( .8 + .5 * f ), .74, w ); gBump = f * .0016 + w * g * .0014; gFuzz = .3; }
      else if ( kd > 10.5 ) {      // gingerbread: a cracked crust with pores, crystals of brown sugar in it
        float f = noise( a2 * 23. ) * .55 + noise( b2 * 61. ) * .45, g = noise( a2 * 170. + b2 * 40. ), p = smoothstep( .66, .82, noise( b2 * 48. + 7. ) ), q = smoothstep( .80, .86, g ) * nigh; cc *= .62 + .72 * f; cc = mix( cc, cc * .45, p * .6 ); cc = mix( cc, vec3( .62, .30, .08 ), q * .7 ); gBump = f * .0045 - p * .0022 + q * .001; gRough = mix( mix( .42, .8, f ), .12, q ); gFuzz = .45; }
      else if ( kd > 9.5 ) {      // hot spring water: light runs down through it
        float f = noise( a2 * vec2( 15., 7. ) + vec2( uTime * .25, uTime * 2.1 ) ), g = noise( b2 * vec2( 13., 6. ) + vec2( uTime * -.2, uTime * 1.6 ) ), w = pow( max( 0., 1. - abs( f - g ) * 2.6 ), 6. ); cc = mix( cc * ( .55 + .9 * f ), cc * 2.2 + vec3( .05, .11, .11 ), w * .55 ); gBump = ( f + g ) * .0075; gRough = .09; gFuzz = 1.5; }
      else { float f = noise( a2 * vec2( 12., 27. ) + 5. ) * .65 + noise( b2 * vec2( 30., 16. ) ) * .35; gBump = f * .0072; cc *= .82 + .34 * f; gRough = mix( .22, .46, f ); gFuzz = .4; }      // coated raincoat
      diffuseColor.rgb = cc * ( 1. - vK.y * .6 ); gEmit = vC * vK.y * uSuit * mix( 1.5, 1.1, uNight ) + vec3( 1., .62, .25 ) * uFlash * mix( 1., .025, uNight ); gAO = mix( 1., .2, uIn ); gEmit += cc * vec3( 1., .70, .42 ) * ( uIn * mix( .10, .42, uNight ) );`,
    rough: 'roughnessFactor = mix( gRough, gRough * .45, uWet * ( 1. - uIn ) );',
    normal: /* glsl */`metalnessFactor = gMetal; if ( kd > 12.5 && kd < 13.5 ) { normal = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) ); if ( dot( normal, vViewPosition ) < 0. ) normal = - normal; } if ( gBump != 0. ) { vec3 px = dFdx( - vViewPosition ), py = dFdy( - vViewPosition ), r1 = cross( py, normal ), r2 = cross( normal, px ); float dt = dot( px, r1 ) * faceDirection; normal = normalize( abs( dt ) * normal - sign( dt ) * ( dFdx( gBump ) * r1 + dFdy( gBump ) * r2 ) ); }
      if ( kd > 14.5 ) { float nv = 1. - abs( dot( normal, normalize( vViewPosition ) ) ); gEmit += ( vec3( .30, .05, .85 ) * pow( nv, 4.2 ) * .95 + vec3( .020, .004, .055 ) * nv * nv ) * mix( 1., .40, uNight ) * ( .75 + .5 * noise( vec2( a2.x * 6., vO.y * 4. - uTime * 1.4 ) ) ); }
      #if NUM_DIR_LIGHTS > 0
      if ( kd > 13.5 && kd < 14.5 ) {      // pen and ink: hatching instead of shade, a black line round everything
        float nl = .5 + .5 * dot( normal, directionalLights[ 0 ].direction ), nv = abs( dot( normal, normalize( vViewPosition ) ) ), sh = nl * .75 + .30 - ( 1. - dot( cc, vec3( .5, .3, .2 ) ) ) * .78, wide = smoothstep( 3., 1.2, length( vViewPosition ) ), face = smoothstep( 1.57, 1.60, vO.y ) * step( .5, cc.r ), fq = mix( mix( 46., 92., wide ), 130., face ); sh += .20 * face;
        float u = abs( fract( ( vO.y + a2.x * 1.15 ) * fq ) - .5 ) * 2., v = abs( fract( ( vO.y - a2.x * 1.15 ) * fq ) - .5 ) * 2., w1 = clamp( ( .66 - sh ) * 1.5, 0., 1.1 ), w2 = clamp( ( .36 - sh ) * 1.9, 0., 1.1 ), ink = max( 1. - smoothstep( w1 - .16, w1 + .10, u ), 1. - smoothstep( w2 - .16, w2 + .10, v ) );
        ink = max( ink * step( .02, w1 ), smoothstep( .36, .26, nv ) ); vec3 q = mix( cc, vec3( .010, .010, .014 ), ink ); diffuseColor.rgb = q; gEmit += q * uFogSky * .45; }
      #endif
      { float rim = 1. - abs( dot( normal, normalize( vViewPosition ) ) ); gEmit += ( cc * .8 + .06 ) * uFogSky * rim * rim * rim * gFuzz * ( 1. - uIn * .75 ); if ( uIn > 0. ) { float lampN = .5 + .5 * dot( normal, normalize( ( viewMatrix * vec4( .3, .8, .35, 0. ) ).xyz ) ); gEmit += cc * vec3( 1., .78, .54 ) * ( uIn * mix( .10, .85, uNight ) * lampN * lampN ); } }` }, { uSuit: glow, uSwell: swell, uFlash: flash, uIn: indoors });
  mat.userData.shiny = true; const bones = NAMES.map(n => { const b = new THREE.Bone(); b.name = n; return b; }), B = Object.fromEntries(NAMES.map((n, i) => [n, bones[i]])), root = new THREE.Group(), made = {}; root.add(bones[0]); root.visible = false; root.rotation.order = 'YZX'; scene.add(root);
  const frame = J => { for (const n of NAMES) { const [p, x, y, z] = J[n], q = p ? J[p] : [0, 0, 0, 0]; B[n].position.set(x - q[1], y - q[2], z - q[3]); if (p) B[p].add(B[n]); } };
  // shaft along the forearm's x; one axe for the hand, one for the back
  const steel = axe(), hand = new THREE.Mesh(steel, mat), back = new THREE.Mesh(steel, mat); for (const o of [hand, back]) { o.castShadow = true; o.frustumCulled = false; o.visible = false; } B.chest.add(back); back.position.set(-.185, .10, -.05); { const x = new THREE.Vector3(-.10, .86, .50).normalize(), z = new THREE.Vector3(-1, 0, 0).addScaledVector(x, x.x).normalize(); back.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z)); }      // slung across the back
  // the robot: a gun that folds over the right shoulder, flames under the soles and calves
  const arm = new THREE.Group(), [house, spin] = gun().map(g => { const o = new THREE.Mesh(g, mat); o.castShadow = true; o.frustumCulled = false; arm.add(o); return o; }); arm.visible = false; arm.rotation.order = 'ZYX'; B.chest.add(arm);
  const jets = [['footL', .04, -.108, .036], ['footR', .04, -.108, .036], ['shinL', -.104, -.34, .024], ['shinR', -.104, -.34, .024]].map(([b, x, y, r]) => { const o = flame(U); o.position.set(x, y, 0); o.r = r; B[b].add(o); return o; });
  // the scarf: a chain of points pulled along behind the neck
  const n = 11, sp = new THREE.BufferGeometry(), S = { p: Array.from({ length: n }, () => new THREE.Vector3()), o: Array.from({ length: n }, () => new THREE.Vector3()), n }; sp.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3).setUsage(THREE.DynamicDrawUsage)); sp.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 6), 3).setUsage(THREE.DynamicDrawUsage));
  sp.setAttribute('aC', new THREE.Float32BufferAttribute(Array.from({ length: n * 2 }, (_, i) => i > n * 2 - 5 ? [.75, .62, .42] : [.78, .20, .030]).flat(), 3)); sp.setAttribute('aK', new THREE.Float32BufferAttribute(Array.from({ length: n * 2 }, () => [.8, 0, 1]).flat(), 3)); sp.setIndex(Array.from({ length: n - 1 }, (_, i) => [0, 1, 2, 2, 1, 3].map(k => k + i * 2)).flat()); const scarf = new THREE.Mesh(sp, mat); scarf.frustumCulled = false; scarf.castShadow = true; scarf.visible = false; scene.add(scarf);
  const m = { root, B, glow, swell, flash, indoors, hand, back, scarf, S, arm, spin, jets, name: '',
    /** Built the first time it is needed. */
    wear(name) {
      if (m.name === name) return; const J = BODIES[name][1], turn = bones.map(b => b.quaternion.clone()), at = B.hips.position.clone(); m.J = joints(J); frame(m.J);
      if (!made[name]) { for (const b of bones) b.quaternion.identity(); const o = made[name] = new THREE.SkinnedMesh(tailor(name), mat); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; bones[0].removeFromParent(); bones[0].updateMatrixWorld(true); o.bind(new THREE.Skeleton(bones), new THREE.Matrix4()); root.add(bones[0], o); }
      bones.forEach((b, i) => b.quaternion.copy(turn[i])); if (m.name) B.hips.position.copy(at); for (const k in made) made[k].visible = k === name; m.name = name; B.foreR.add(hand); m.grip = name === 'Bahkauv' ? [.02, -.41, 0] : [.02, (J.wri ?? .985) - m.J.foreL[2] - .068, 0]; if (J.wri) B.head.position.y -= .018; m.hip = m.J.legL[2]; m.knee = m.J.shinL[2]; m.hz = m.J.legR[3];
    },
    /** Shoulder, elbow, hip and knee helpers turn half as far as their joint. */
    half() { for (const [a, b] of [['cap', 'arm'], ['elb', 'fore'], ['but', 'leg'], ['kne', 'shin']]) for (const s of ['L', 'R']) { const q = B[b + s].quaternion, h = B[a + s].quaternion, k = q.w < 0 ? -1 : 1; h.set(q.x * k, q.y * k, q.z * k, q.w * k + 1).normalize(); }
    } };
  return m;
}

// ================================================================ motion: feet are planted on the ground and the legs solved to reach them; everything else follows springs
// Angles in radians. Arms and legs: a, h > 0 swing forwards; o, s spread sideways; e, k bend elbow and knee; f turns the foot. low = hips dropped, in metres
const shelf = {};
/** The body of a character, made once; all of them while the game loads, so that changing never stutters. */
export const tailor = name => shelf[name] ??= BODIES[name][0]();
const LOLL = .15;      // sitting, the hips roll back this far
const REST = { lean: 0, roll: 0, head: 0, pitch: 0, low: 0, aL: .02, aR: .02, oL: .13, oR: .13, eL: .28, eR: .28, twist: 0, hL: .1, hR: .1, kL: -.2, kR: -.2, sL: .04, sR: .04, fL: .1, fR: .1, sw: 0, go: 0, kneel: 0, tuck: 0, hold: 1, tip: 0, bank: 0, wrist: 0, sit: 0, gaze: 0, yL: 0, yR: 0, tL: 0, tR: 0 }, KEYS = Object.keys(REST);
const AIR = {      // F = the leg in front at take-off, B = the other one
  leapUp: { lean: .10, head: .15, aB: 2.75, eB: .12, oB: .10, aF: -.55, eF: .75, oF: .35, hF: 1.25, kF: -1.55, hB: -.22, kB: -.35, fF: -.35, fB: -.7 }, leapDown: { lean: -.18, head: -.30, aF: .55, aB: .75, oF: 1.35, oB: 1.35, eF: .55, eB: .55, hF: .95, kF: -1.20, hB: .15, kB: -.75, sL: .14, sR: .14, fF: -.2, fB: -.5 },
  runUp: { lean: -.16, head: .12, aB: 1.15, eB: 1.25, oB: .20, aF: -.85, eF: 1.0, oF: .30, hF: 1.12, kF: -1.15, hB: -.62, kB: -.70, fF: 0, fB: -.75 }, runDown: { lean: -.14, head: -.05, aF: .10, aB: .55, oF: .75, oB: .75, eF: .8, eB: .8, hF: .82, kF: -.62, hB: -.12, kB: -.95, fF: .1, fB: -.4 },
  hopUp: { lean: .04, head: .15, aF: 1.55, aB: 1.55, oF: .30, oB: .30, eF: .7, eB: .7, hF: .10, kF: -.25, hB: .02, kB: -.22, fF: -.6, fB: -.6 }, hopDown: { lean: -.10, head: -.10, aF: .5, aB: .5, oF: .85, oB: .85, eF: .6, eB: .6, hF: .55, kF: -.95, hB: .38, kB: -.88, fF: -.1, fB: -.1 },
  reach: { hF: .42, kF: -.50, hB: .16, kB: -.42, fF: .05, fB: .05 }, hover: { lean: .06, head: -.02, aL: .25, eL: .62, oL: .62, aR: .62, eR: .95, oR: .70, hL: .92, kL: -1.35, hR: -.06, kR: -.42, sL: .10, sR: .07, fL: -.55, fR: -.75, wrist: .25 }, fly: { lean: .12, head: .95, aL: -.32, eL: .22, oL: .20, aR: 2.98, eR: .06, oR: .02, hL: .10, kL: -.28, hR: -.06, kR: -.10, sL: .03, sR: .03, fL: -1.05, fR: -1.1, wrist: 1.42 },
  jetHover: { lean: .05, head: .02, aL: -.16, eL: .42, oL: .46, aR: -.16, eR: .42, oR: .46, hL: .30, kL: -.52, hR: .02, kR: -.20, sL: .09, sR: .09, fL: -.22, fR: -.30 }, jetFly: { lean: .06, head: .95, aL: -.30, eL: .14, oL: .17, aR: -.30, eR: .14, oR: .17, hL: .02, kL: -.08, hR: -.02, kR: -.05, sL: .05, sR: .05, fL: -.28, fR: -.28 },
  ropeIn: { lean: -.06, head: .25, hL: .30, kL: -.95, hR: -.25, kR: -.62, sL: .08, sR: .05, fL: -.6, fR: -.9 }, ropeOut: { lean: .22, head: -.05, hL: 1.35, kL: -.55, hR: 1.02, kR: -.95, sL: .07, sR: .06, fL: -.35, fR: -.5 },
  slam: { lean: .28, head: -.45, aF: 2.75, aB: 2.75, oF: 0, oB: 0, eF: .75, eB: .75, hF: .95, hB: .75, kF: -1.7, kB: -1.55, sL: .14, sR: .14, fF: -.3, fB: -.3 },
};
const V = new THREE.Vector3(), U_ = new THREE.Vector3(), Q_ = new THREE.Quaternion(), BODY = [['head', 0, .12, .15], ['chest', -.06, .38, .17], ['chest', 0, .1, .15], ['hips', -.04, 0, .16], ['shinL', 0, 0, .08], ['shinR', 0, 0, .08], ['footL', .13, -.05, .05], ['footR', .13, -.05, .05], ['footL', -.05, -.05, .05], ['footR', -.05, -.05, .05], ['foreL', 0, -.28, .06], ['foreR', 0, -.28, .06]];
const table = (T, x) => { let i = 1; while (i < T.length - 1 && T[i][0] < x) i++; const [a, b] = T[i - 1], [c, d] = T[i]; return lerp(b, d, clamp((x - a) / (c - a))); }, CYCLE = [[0, .75], [1, 1.16], [1.65, 1.56], [2.5, 2.05], [4, 2.80], [6, 3.55], [9, 4.5], [13, 5.6], [19, 7.4]];      // metres per two steps, for legs of .905 m from hip to ankle
// How a foot moves, fitted to the joint angles of walking and running people. on, off: pitch at touch-down and push-off; rise: when the heel leaves; toe: how far the toes bend; lift, kick: height and heel-up in the swing; h, A, t: height of the hips, its swing, when it is lowest
const WALK = { front: .374, on: .36, flat: .20, off: 1.15, rise: .50, pw: 1.75, toe: .45, toe0: .72, s0: 0, s1: .84, kick: .08, kx: .60, kb: .55, ky: .45, lift: .048, lp: .72, h: .976, A: .016, t: .025 }, RUN = { front: .33, on: .06, flat: .15, off: 1.15, rise: .34, pw: 1.5, toe: .75, toe0: .55, s0: .10, s1: .92, kick: .35, kx: .33, kb: .22, ky: .55, lift: .28, lp: .74, h: .917, A: .022, t: .1195 }, GAIT = { ...WALK }, TIP = .075, HEEL = -.065;

// The running leg in the air, pose by pose: [share of the swing, thigh forwards, knee bent, foot against the shin], in degrees: push-off, heel up behind, folded through, knee high, reaching out
const SWING = [[.14, -24, 46, -32], [.25, -13, 88, -24], [.37, 12, 116, -12], [.49, 37, 116, -2], [.61, 54, 92, 4], [.74, 56, 55, 6], [.87, 46, 24, 4]].map(([s, h, k, f]) => { const u = (.239 + s * .761) * 2, R = PI / 180, y = RUN.h + .02 - RUN.A * cos((u / 2 - RUN.t) * 2 * TAU); return [s, .46 * sin(h * R) + .445 * sin((h - k) * R), y - .46 * cos(h * R) - .445 * cos((h - k) * R), (h - k + f) * R]; });
/** A smooth line through points [s, value], with given slopes at both ends. */
function spline(P, s, m0, m1) {
  let i = 1; while (i < P.length - 1 && P[i][0] < s) i++; const m = j => { if (!j) return m0; if (j === P.length - 1) return m1; const a = P[j][0] - P[j - 1][0], b = P[j + 1][0] - P[j][0]; return ((P[j][1] - P[j - 1][1]) / a * b + (P[j + 1][1] - P[j][1]) / b * a) / (a + b); }, [a, A] = P[i - 1], [b, B] = P[i], w = b - a, t = (s - a) / w, q = t * t, c = q * t;
  return A * (2 * c - 3 * q + 1) + m(i - 1) * w * (c - 2 * q + t) + B * (3 * q - 2 * c) + m(i) * w * (c - q);
}
/** A foot on the ground: s = 0 touches down .. 1 pushes off, X = where the ankle would be with the sole flat. [ankle ahead, height, pitch, bend of the toes] */
function stand(s, X, g) {
  const a = g.on * (1 - smooth(0, g.flat, s)) - g.off * clamp((s - g.rise) / (1 - g.rise)) ** g.pw, c = cos(a), n = sin(a); if (a > 0) return [X + HEEL - HEEL * c - ANK * n, ANK * c - HEEL * n, a, 0];
  const b = -g.toe * smooth(g.toe0, 1.05, s); return [X + BALL + TIP * (1 - cos(b)) - BALL * c - ANK * n, ANK * c - TIP * sin(b) - BALL * n, a, max(0, b - a)];
}
/** The same over a whole cycle: u < D on the ground, then it swings through without a jerk at either end. */
function foot(u, S, D, g, run) {
  const X = g.front * S * D; if (u < D) return stand(u / D, X - S * u, g); const W = 1 - D, s = (u - D) / W, e = 1e-3, q = s * s, c = q * s, A = stand(1, X - S * D, g), A0 = stand(1 - e / D, X - S * (D - e), g), B = stand(0, X, g), B1 = stand(e / D, X - S * e, g);
  const h = (i, ka, kb) => A[i] * (2 * c - 3 * q + 1) + (A[i] - A0[i]) / e * W * ka * (c - 2 * q + s) + B[i] * (3 * q - 2 * c) + (B1[i] - B[i]) / e * W * kb * (c - q); const o = [h(0, g.kx, g.kb), h(1, g.ky, .3) + g.lift * sin(PI * s ** g.lp) ** 2, lerp(A[2], B[2], smooth(g.s0, g.s1, s)) - g.kick * sin(PI * clamp(s / .55)) ** 2, A[3] * (1 - smooth(0, .4, s))];
  if (run > 0) for (let i = 0; i < 3; i++) { const k = i ? 1 : S / 3.55; o[i] = lerp(o[i], spline([[0, A[i]], ...SWING.map(q => [q[0], q[i + 1] * k]), [1, B[i]]], s, (A[i] - A0[i]) / e * W * .6, (B1[i] - B[i]) / e * W * .6), run); } return o;
}

/** Two bones reaching for d: [sideways, forwards, bend], s = which way the middle joint folds. */
function reach(x, y, z, a, b, s) {
  const D = min(hypot(x, y, z), (a + b) * .995), e = s * Math.acos(clamp((D * D - a * a - b * b) / (2 * a * b), -1, 1)), q = Math.atan2(b * sin(e), a + b * cos(e)), t = Math.asin(clamp(-z / (D * cos(q)), -1, 1)); return [t, Math.atan2(x, -y) - Math.atan2(sin(q), cos(q) * cos(t)), e];
}

/** The same with the elbow pushed towards (px, py, pz): [forwards, own axis, sideways] for a ZXY rotation of the upper arm, and the bend. */
function elbow(x, y, z, a, b, px, py, pz) {
  const D0 = hypot(x, y, z), D = min(D0, (a + b) * .995), k = (x * px + y * py + z * pz) / (D0 * D0); px -= k * x; py -= k * y; pz -= k * z; const P = hypot(px, py, pz) || 1, ca = clamp((a * a + D * D - b * b) / (2 * a * D), -1, 1), sa = Math.sqrt(1 - ca * ca), m = ca / D0, n = sa / P;
  const u = V.set(x * m + px * n, y * m + py * n, z * m + pz * n), w = U_.set(x * D / D0 - u.x * a, y * D / D0 - u.y * a, z * D / D0 - u.z * a).normalize(), e = Math.acos(clamp(u.dot(w), -1, 1)), Z = w.crossVectors(u, w).normalize(), X = [-(u.y * Z.z - u.z * Z.y), -(u.z * Z.x - u.x * Z.z), -(u.x * Z.y - u.y * Z.x)];
  return [Math.asin(clamp(-u.z, -1, 1)), Math.atan2(-X[2], Z.z), Math.atan2(u.x, -u.y), e];
}

const M4 = new THREE.Matrix4(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), Q3 = new THREE.Quaternion(), E1 = new THREE.Euler(), X1 = new THREE.Vector3(), Y1 = new THREE.Vector3(), Z1 = new THREE.Vector3(), T1 = new THREE.Vector3(), ZAX = new THREE.Vector3(0, 0, 1), YAX = new THREE.Vector3(0, 1, 0);
/** Turns a leg (bones a and b long) so that the ankle comes to t, the knee towards pole, both seen from the hips. Writes the turn of the thigh to q, gives back the bend of the knee. */
function aim(t, pole, a, b, q) {
  const far = t.length(), soft = (a + b) * .985, d = max(.16, far > soft ? soft + (a + b) * .0145 * (1 - exp((soft - far) / ((a + b) * .0145))) : far), ca = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), sa = Math.sqrt(1 - ca * ca); t.multiplyScalar(1 / (far || 1)); X1.copy(pole).addScaledVector(t, -pole.dot(t)).normalize();
  Y1.copy(t).multiplyScalar(-ca).addScaledVector(X1, -sa); X1.addScaledVector(Y1, -X1.dot(Y1)).normalize(); Z1.crossVectors(X1, Y1); q.setFromRotationMatrix(M4.makeBasis(X1, Y1, Z1)); return Math.acos(clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1)) - PI;
}

export class Hero {
  constructor(scene, world, skin = 'Local') { this.world = world; this.scene = scene; this.gifts = {}; this.up = 0; this.m = model(scene); this.line = new Hook(scene, this.m.scarf.material); this.size = 1; this.grow = this.axe = 0; this.skin = skin; this.m.wear(this.skin); this.size = BODIES[this.skin][2]; this.next = null; this.armed = false; this.p = { ...REST }; this.pv = Object.fromEntries(KEYS.map(k => [k, 0])); Object.assign(this, { on: false, x: 0, y: 0, z: 0, ev: [] }); this.reset(); }
  reset() { Object.assign(this, { vx: 0, vy: 0, vz: 0, ax: 0, az: 0, w: 0, a: this.a || 0, mode: 'ground', charge: 0, hold: 0, ph: .6, landT: 0, hitT: 9, hitSide: 1, climbT: 0, pc: 0, dip: 0, dv: 0, xo: 0, yo: 0, zo: 0, xv: 0, yv: 0, zv: 0, rollT: 9, flipT: 9, spins: 1, soot: 0, dash: 0, foL: 0, foR: 0, lead: 1, big: false, tame: 1, acc: 0, drop: 0, was: true, buf: 0, bufP: 0, wind: 0, lift: 0, zap: 9, by: 0, burn: 0, busy: 0, gunW: 0, rayW: 0, jet: 0, gunT: 0, rayT: 0, turnT: 0 }); this.line.reset(); for (const k in this.gifts) this.gifts[k].hide(); this.up = 0; Object.assign(this.p, REST); for (const k of KEYS) this.pv[k] = 0; }
  get speed() { return hypot(this.vx, this.vz); }
  enter(x, z, a) { const g = this.gift, keep = g?.pulse && !g.rides && { on: g.on, go: g.go, slow: g.slow }, W = g?.world, was = W && { ...W }; this.reset(); if (keep) Object.assign(g, keep); if (W) Object.assign(W, was);      // stopped time stays stopped when he gets out
    Object.assign(this, { on: true, x, z, y: this.world.groundY(x, z), a }); this.m.root.visible = true; }
  /** On the bike: goes where it goes, hands on the bars, feet on the pegs. The robot may shoot from there. */
  ride(b, dt, i) {
    const can = this.bot && !this.next; this.gun = can && !!i.gun; this.ray = can && !!i.ray; this.busy = this.gun || this.ray ? .4 : max(0, this.busy - dt); this.shape(dt, i); Object.assign(this, { mode: 'ride', armed: false, hold: 0, charge: 0, wind: 0, drop: 0, rollT: 9, landT: 0, hitT: 9, x: b.x, y: b.y, z: b.z, a: b.a, w: b.w, vx: b.vx, vy: b.vy, vz: b.vz }); if (this.line.on) this.line.hide(); this.gift?.ride(this); this.sit(b, dt); this.extras(dt, i);
  }
  sit(b, dt) {
    const { m, size: K } = this, { B, root } = m, fast = this.tuck = damp(this.tuck || 0, smooth(12, 60, b.speed) * .7 + .3 * b.boost, 4, dt), tall = b.tall, th = -lerp(lerp(.80, 1.10, fast), .92, tall), G = V.set(SEAT[0] - .02 * fast + .17 * tall, SEAT[1] + .055 * tall - b.dip * 1.1 * tall - m.hip - .02, b.lean * .04); const hx = G.x, hy = G.y, hz = G.z;
    root.scale.setScalar(K); root.rotation.copy(b.root.rotation); root.position.copy(G.applyMatrix4(b.body.matrixWorld)); B.hips.position.set(0, m.hip + .02, 0); B.hips.rotation.set(0, 0, 0); B.toeL.rotation.z = B.toeR.rotation.z = 0; B.handL.quaternion.identity(); B.handR.quaternion.identity(); B.fingL.rotation.x = -1.3; B.fingR.rotation.x = 1.3; B.chest.rotation.set(0, b.turn * .25, th, 'YZX'); B.head.rotation.set(-b.lean * .25, b.st * .30, -th * .82, 'YZX'); b.fork.updateMatrix();
    for (const s of ['L', 'R']) {
      U_.copy(b['grip' + s]).applyMatrix4(b.fork.matrix); let x = U_.x - hx, y = U_.y - hy - m.hip - .02 - B.chest.position.y; const c = cos(th), n = sin(th), P = B['arm' + s].position, A = reach(x * c + y * n - P.x, -x * n + y * c - P.y, U_.z - hz - P.z, -B['fore' + s].position.y, -m.grip[1], 1); B['arm' + s].rotation.set(A[0], 0, A[1], 'ZXY'); B['fore' + s].rotation.set(0, 0, A[2]);
      const L = B['leg' + s].position, d = s === 'L' ? -1 : 1, Q = b.ankle(d), F = reach(Q[0] - hx - L.x, Q[1] - hy - m.hip - .02 - L.y, Q[2] - hz - L.z, -B['shin' + s].position.y, -B['foot' + s].position.y, -1); B['leg' + s].rotation.set(F[0], 0, F[1], 'ZXY'); B['shin' + s].rotation.z = F[2]; B['foot' + s].rotation.z = clamp(-.12 - F[1] - F[2], -1.25, .95);
    }
    this.zap = 9; this.aim = 0; this.track = 0; for (const n of 'xyz') this[n + 'o'] = this[n + 'v'] = 0; root.updateMatrixWorld(true);
  }
  leave() { this.on = false; this.m.root.visible = this.m.scarf.visible = false; this.line.hide(); this.gift?.ride(this); }
  get beast() { return this.m.name === 'Bahkauv'; }
  get R() { return .36 + .20 * (this.size - 1); }
  /** On the couch: q = { x, y, z, a, out: [x, z] }, out = where the feet stand before and after. Any movement key gets up again. */
  rest(q) { Object.assign(this, { mode: 'sit', seat: { ...q, up: 0 }, vx: 0, vy: 0, vz: 0, charge: 0, hold: 0, gun: false, ray: false, busy: 0 }); }
  /** Sitting: both hands lie flat on the thighs, elbows bent outwards, whatever the body's proportions. */
  lap(q) {
    const { B } = this.m, r = this.m.name === 'Bahkauv' ? .19 : .108, c = cos(q.lean), n = sin(q.lean);
    for (const [s, d, D] of [['L', -1, .22], ['R', 1, .17]]) {
      const H = q['h' + s], f = q['s' + s], L = B['leg' + s].position, P = B['arm' + s].position, l = D * cos(f), x = L.x + l * sin(H) + r * cos(H), y = L.y - l * cos(H) + r * sin(H) - B.chest.position.y, z = L.z + d * (D * sin(f) - .012);
      const A = elbow(x * c + y * n - P.x, -x * n + y * c - P.y, z - P.z, -B['fore' + s].position.y, -this.m.grip[1], -.6, -.4, d * .75); q['o' + s] = -d * A[0]; q['y' + s] = A[1]; q['a' + s] = A[2]; q['e' + s] = A[3]; q['t' + s] = .62;
    }
  }
  stand() { if (this.mode === 'sit' && !this.seat.up) this.seat.up = 1e-3; }
  /** Another body. The change itself is a short burst of growing or shrinking. */
  dress(skin) { if (skin === (this.next || this.m.name)) return; this.gift?.off(this); this.up = 0; const big = skin === 'Bahkauv'; if (big || this.beast) this.ev.push(['turn', big ? 1 : .5]); this.next = this.skin = skin; if (this.mode === 'climb' && !this.climbs) this.mode = 'air'; this.grow = 0; this.hold = this.charge = 0; if (!this.storm) { this.armed = false; this.wind = 0; } if (!this.hook) { this.line.let(this, 0); this.line.out = false; } if (this.mode === 'fly') { if (this.storm) this.arm(true); else if (!this.bot) { this.mode = 'air'; this.big = true; this.lift = 0; } } }
  /** The giant leaps, the robot has boosters, beams and a gun, the Storm rider has the axe, the Local is just a person with a fast bike. */
  get giant() { return this.skin === 'Bahkauv'; }
  /** Only these two get up a wall. */
  get climbs() { return this.giant || this.hook; }
  get bot() { return this.skin === 'Robot'; }
  get storm() { return this.skin === 'Storm rider'; }
  get hook() { return this.skin === 'Roof runner'; }
  /** The later characters keep what they can do in gifts.js; made when one is first played. */
  get gift() { return GIFTS[this.skin] && (this.gifts[this.skin] ??= new GIFTS[this.skin](this.scene, this.m.scarf.material)); }
  /** 1: the axe comes into the hand or goes away. */
  arm(on = !this.armed) { if (!this.storm) { this.ev.push(['empty', 1]); return; } if (!on) { if (this.wind > 0) return; if (this.mode === 'fly') { this.mode = 'air'; this.big = true; this.lift = 0; } }      // in the air: lets go of the sky as well
    if (on && !this.armed) this.ev.push(['call', 1]); this.armed = on; }


  /** i: { f, s, run, jump, duck, act } and the camera's heading. Events for sound, dust and damage land in this.ev. */
  step(dt, i, yaw, o) { this.view = yaw; const vx = this.vx, vz = this.vz, can = this.bot && !this.next && this.mode !== 'climb' && this.landT <= 0 && this.rollT >= .8; this.gun = can && !!i.gun; this.ray = can && !!i.ray; this.busy = this.gun || this.ray ? .4 : max(0, this.busy - dt); this.shape(dt, i); if (this.gift?.on && this.gift.large && this.world.roomAt?.(this.x, this.z, this.y + .3)) this.gift.stop(this); this.gift?.feel?.(dt, this, i); for (let n = Math.ceil(dt * max(8, hypot(this.speed, this.vy)) / .28), k = 0, h = dt / n; k < n; k++) this.tick(h, i, yaw, o); if (this.bot) { if (i.act && this.mode !== 'fly') this.strike(o); } else if (this.hook) { this.line.slingshot(dt, this, o, yaw, i.pitch || 0, !!i.ray && this.mode !== 'sit'); if (i.act) this.strike(o); } else if (this.gift) { if (i.ray && !this.next) this.gift.click(this, o, yaw, i.pitch || 0); if (i.act) this.strike(o); } else if (i.bolt || i.act && this.mode === 'fly') this.thunder(o, yaw, i.pitch || 0); else if (i.act) this.strike(o); const c = cos(this.a), s = -sin(this.a); this.acc = damp(this.acc, ((this.vx - vx) * c + (this.vz - vz) * s) / dt, 9, dt); this.pose(dt, i); this.line.draw(dt, this, o, yaw, i.pitch || 0, elbow); this.gift?.draw(dt, this, o, o.marks); if (this.gift?.lifts) this.up = this.gift.up; }
  tick(dt, i, yaw, o) {
    if (this.mode === 'sit') {
      this.world.enter?.(this.x, this.z, this.y, 1); const q = this.seat, up = q.up > 0, t = up ? q.out : [q.x, q.z]; this.x = damp(this.x, t[0], up ? 6 : 7, dt); this.z = damp(this.z, t[1], up ? 6 : 7, dt); this.y = damp(this.y, q.y, 12, dt); this.face(q.a, 8, dt); if (!up && !q.keep && (i.f || i.s || i.jump && !this.was)) this.stand(); this.was = i.jump;
      if (up && (q.up += dt) > .55) { this.mode = 'ground'; this.vx = this.vz = this.ax = this.az = 0; } return;
    }
    const w = this.world, c = cos(yaw), s = sin(yaw), l = hypot(i.f, i.s) || 1, grip = this.hook && !this.next && this.line.out && i.jump && this.burn > .16 && this.mode !== 'climb'; let dx = (c * i.f + s * i.s) / l, dz = (-s * i.f + c * i.s) / l, want = min(1, hypot(i.f, i.s)); if (grip && !want) { dx = c; dz = -s; want = 1; } this.hitT += dt; this.landT = max(0, this.landT - dt); if (this.rollT < 1) { this.rollT += dt / .62; }
    if (this.wind > 0 && (this.wind -= dt) <= 0) { this.mode = 'fly'; this.big = false; this.lift = 1.7; this.vy = 50; this.ax = this.az = this.by = 0; this.yv -= 50; this.hold = this.charge = 0; this.ev.push(['launch', 1]); }
    this.burn = i.jump ? this.burn + dt : 0; const G = this.gift; if (G?.on && G.rides && this.mode === 'air') { this.mode = 'gift'; G.air = true; }
    if (this.hook && !this.next) {      // Space held with the hook out: from roof to roof
      const L = this.line; if (grip) { if (i.ray && !L.was && L.ready && this.mode !== 'ground') L.sling(this, Math.atan2(-dz, dx)); else L.hold(this, dt, Math.atan2(-dz, dx), !w.roomAt?.(this.x, this.z, this.y)); } else { if (L.on) L.let(this); L.grip = L.loaded = false; L.flow = max(0, L.flow - dt * (this.mode === 'air' ? .1 : .8)); }
      if (this.soot > 0) { this.soot -= dt; this.ev.push(['soot', this.soot / 1.5]); }
    }
    if (this.mode === 'ground') {
      const v = this.speed, duck = i.duck && !i.run;
      // the body turns, and the path bends with it: no sliding sideways
      // while shooting the legs carry him sideways or backwards and the chest stays on the target
      const hot = this.busy > 0; let way = 0; this.back = 1; if (hot) { if (want) { way = wrap(Math.atan2(-dz, dx) - yaw); if (abs(way) > 1.8) { way = wrap(way + PI); this.back = -1; } } this.face(yaw + clamp(way, -.9, .9), 9, dt); } else if (want) this.face(Math.atan2(-dz, dx), lerp(9, 5.5, smooth(4, 16, v)), dt); else this.face(this.charge > 0 ? yaw : this.a, 7, dt); const e = want && !hot ? cos(wrap(Math.atan2(-dz, dx) - this.a)) : 1, fx = cos(this.a), fz = -sin(this.a);
      const top = want * (this.hold > .13 ? 1.2 : duck ? 1.35 : (hot ? i.run ? 5.6 : 2.6 : i.run ? 7.2 : 1.65) * (this.giant ? 1.6 : this.gift?.stride || 1)) * lerp(.25, 1, smooth(-.6, .8, e)) * (this.landT > .1 || this.wind > 0 ? .2 : 1); let mx = hot ? dx : dx * .35 + fx * .65, mz = hot ? dz : dz * .35 + fz * .65; const ml = hypot(mx, mz) || 1; mx /= ml; mz /= ml;
      const k = this.rollT < 1 ? 1.6 : want ? i.run ? 3.2 : 5.5 : this.landT > 0 ? 8 : lerp(7, 3.6, smooth(4, 15, v)), r = 4 * k; this.ax += ((mx * top - this.vx) * k - this.ax) * (1 - exp(-r * dt)); this.az += ((mz * top - this.vz) * k - this.az) * (1 - exp(-r * dt)); this.vx += this.ax * dt; this.vz += this.az * dt; if (!want && this.speed < .04) this.vx = this.vz = 0; this.vy = 0;
      const go = p => this.leap(p, want ? dx : c, want ? dz : -s, want); this.buf -= dt; if (this.wind > 0) this.hold = this.charge = 0; else if (!this.giant) { if (i.jump && !this.was || this.buf > 0) go(0); } else if (i.jump) this.load(dt); else if (this.hold > 0) go(this.charge); else if (this.buf > 0) go(this.bufP);
    } else if (this.mode === 'climb') {
      this.climbT += dt; this.vx = -this.nx * 1.5; this.vz = -this.nz * 1.5; this.keep = max(0, (this.keep || 0) - dt); this.vy = damp(this.vy, want || this.keep ? max(11, this.dash * .7) : -1.5, 8, dt); this.face(Math.atan2(this.nz, -this.nx), 12, dt); if (i.jump && !this.was) { this.mode = 'air'; this.big = true; this.vx = this.nx * 13; this.vz = this.nz * 13; this.vy = 17; this.ev.push(['leap', .2]); }
    } else if (this.mode === 'fly') { if (this.bot) this.boost(dt, i, yaw); else this.fly(dt, i, yaw); }
    else if (this.mode === 'swing') this.line.tick(dt, this, i, dx, dz, want);
    else if (this.mode === 'gift') G.tick(dt, this, i, dx, dz, want, o, yaw);
    else {
      this.buf -= dt; if (this.mode === 'slam') this.hold = this.charge = 0; else if (!this.giant) { if (i.jump && !this.was) { this.buf = .2; this.bufP = 0; } } else if (i.jump) this.load(dt); else if (this.hold > 0) { if (!this.big && this.charge >= .04) this.leap(this.charge, want ? dx : c, want ? dz : -s, want); else { this.buf = .2; this.bufP = this.charge; this.hold = this.charge = 0; } }
      this.vy -= (this.mode === 'slam' ? 60 : this.big ? this.vy > 0 ? 20 : 27 : lerp(24, 17, smooth(0, 3.5, 3.5 - abs(this.vy)))) * dt; const v = this.speed, air = this.big ? 22 : 9; this.vx += dx * want * air * dt; this.vz += dz * want * air * dt; const n = this.speed, cap = max(v, this.big ? 9 : 4); if (n > cap) { this.vx *= cap / n; this.vz *= cap / n; }
      if (n > 2 && this.mode !== 'slam') this.face(Math.atan2(-this.vz, this.vx), 4, dt); else this.w *= exp(-4 * dt);
    }
    this.was = i.jump; this.vy = max(this.vy, -85);
    let nx = this.x + this.vx * dt, nz = this.z + this.vz * dt; if (margin(nx, nz) < 12) { [nx, nz] = keepIn(nx, nz, 12); this.edge = 1; }
    // ---- walls: feel around the body, push out along the average of what is solid
    // a sloped roof is a road, as it is for the bike: there a row of tiles or a dormer is rolled over, not run into
    const fits = this.mode === 'ground' || this.mode === 'air' || this.mode === 'slam' || this.mode === 'gift', fv = this.speed || 1; if (fits && this.y > w.baseY(this.x, this.z, this.y) + 1.2 && [0, 1, 2].some(q => w.tiltAt(this.x + this.vx / fv * q, this.z + this.vz / fv * q, this.y))) this.tilt = .4; else this.tilt = max(0, (this.tilt || 0) - dt);
    const lee = fits && this.tilt > 0 ? 1.5 : 0, R = this.R; w.enter?.(this.x, this.z, this.y, this.size); let ax = 0, az = 0;
     for (let k = 0; k < 12; k++) { const t = k / 12 * TAU; if (w.wallAt(nx + cos(t) * R, nz + sin(t) * R, this.y + lee)) { ax -= cos(t); az -= sin(t); } }
    const hit = hypot(ax, az); this.wall = false;
    if (hit > .01) {
      const ux = ax / hit, uz = az / hit; let q = 0; while (q < 8 && w.wallAt(nx - ux * (R - .02), nz - uz * (R - .02), this.y)) { nx += ux * .06; nz += uz * .06; q++; } const vn = this.vx * ux + this.vz * uz;
      if (vn < 0) { this.vx -= ux * vn; this.vz -= uz * vn; } { const k = this.mode === 'climb' ? .2 : 1, a = lerp(this.nx || 0, ux, k), b = lerp(this.nz || 0, uz, k), l = hypot(a, b) || 1; this.nx = a / l; this.nz = b / l; } this.wall = true;
      if (this.mode === 'climb') { if (!want && !this.keep && this.y < w.baseY(this.x, this.z, this.y) + .3) this.mode = 'ground'; }
      else if (this.mode === 'fly') { if (vn < -4) this.vy = max(this.vy, min(this.bot ? 46 : 26, 6 - vn * .6)); }      // up and over the house
      else if (this.mode === 'gift') G.wall(this, vn, ux, uz, o);
      else if (this.mode === 'swing') { if (-vn > 9 && -vn > .75 * hypot(this.vx - ux * vn, this.vz - uz * vn) + 4 ) { this.line.let(this, 0); this.mode = 'climb'; this.climbT = 0; this.dash = grip ? -vn : 0; this.vy = max(this.vy, 9); this.keep = 1.2; this.ev.push(['cling', .05]); } else if (vn < -1) { const t = this.speed, k = t > 1 ? min(1.6, hypot(t, vn * .8) / t) : 1; this.vx = this.vx * k + ux * 3; this.vz = this.vz * k + uz * 3; } }      // straight on: runs up the house. Along it: pushes off and keeps the speed
      else if (this.climbs && this.mode !== 'slam' && want && -(dx * ux + dz * uz) > .55 && (this.mode === 'air' ? this.vy < 14 : i.run && vn < -2) && w.wallAt(nx - ux * (R + .12), nz - uz * (R + .12), this.y + 1) && !w.roomAt?.(nx, nz, this.y)) {      // railings and rooms are not for climbing
        if (vn < -14) this.ev.push(['cling', clamp(-vn / 45)]); this.dash = grip ? -vn : 0; this.mode = 'climb'; this.climbT = 0; this.charge = this.hold = 0; }
    } else if (this.mode === 'climb' && !w.wallAt(nx - this.nx * (R + .49), nz - this.nz * (R + .49), this.y)) { this.mode = 'air'; this.big = false; this.vy = this.vy > 0 ? 6.5 : 0; const f = want || this.keep ? max(5.5, this.dash * .8) : 1; if (this.dash > 9) { this.vy = 9; this.big = true; } this.dash = 0; this.vx = -this.nx * f; this.vz = -this.nz * f; }      // over the edge, and on with the speed he came with
    // ---- cars, lamps, trees
    let lid = -1e9; const push = (bx, bz, ba, hl, hw, top, kick) => { if (G?.on && G.over) return;
      const X = nx - bx, Z = nz - bz, C = cos(ba), S = sin(ba), u = X * C - Z * S, v = X * S + Z * C, pu = hl + R - .02 - abs(u), pv = hw + R - .02 - abs(v); if (pu <= 0 || pv <= 0) return; if (this.y >= top - .45) { lid = max(lid, top); return; }
      const vn = this.speed; if (kick && vn > 9) { kick(this.vx, this.vz, vn); const k = this.mode === 'gift' ? G.keep : .8; this.vx *= k; this.vz *= k; return; } if (pu < pv) { const g = sign(u) * pu; nx += C * g; nz -= S * g; } else { const g = sign(v) * pv; nx += S * g; nz += C * g; } };
    const T = o.traffic, level = (x, z) => w.baseY(x, z, this.y); if (this.y < level(nx, nz) + 3.4) {
      if (T) { for (const j of T.parked.near(nx, nz, 4, this.tmp ||= [])) { if (T.parked.held.has(j)) continue; const p = T.parked.get(j, this.one ||= {}); if (abs(p.y - this.y) < 4 && p.y < level(p.x, p.z) + 1.9) push(p.x, p.z, p.heading, p.halfL, p.halfW, level(p.x, p.z) + 1.42, (vx, vz, v) => { T.parked.push(j, vx * .9, vz * .9, (Math.random() - .5) * 4, 2 + v * .22); this.ev.push(['ram', clamp(v / 24)]); }); } T.cars.forEach((p, j) => { if (p.on && p.state !== 3 && abs(p.x - nx) < 8 && abs(p.z - nz) < 8 && abs(p.y - this.y) < 4 && p.y < level(p.x, p.z) + 1.9) push(p.x, p.z, p.heading, p.halfL, p.halfW, level(p.x, p.z) + 1.42, (vx, vz, v) => { T.push(j, vx * .9, vz * .9, (Math.random() - .5) * 4, 2 + v * .22); this.ev.push(['ram', clamp(v / 24)]); }); }); }
      const q = o.car; if (abs(q.y - this.y) < 4) push(q.x, q.z, q.a, q.hl, q.hw, q.y + .7, null); const b = o.bike; if (b && abs(this.y - b.y) < 1.5) push(b.x, b.z, b.a, .80 * b.size, .14 * b.size, b.y + .80 * b.size, null);
      const F = w.furniture; if (F && this.y < w.groundY(nx, nz) + 2 && this.y > w.groundY(nx, nz) - 3) for (const j of F.near(nx, nz)) { const p = F.colliders[j]; if (p.gone) continue; const X = nx - p.x, Z = nz - p.z, d = hypot(X, Z) || .01, r = p.r + .32; if (d < r) { if (p.light && this.speed > 5) { F.knock(p.i, this.vx * 1.2, this.vz * 1.2); p.gone = true; this.ev.push(['light', .5]); } else { nx += X / d * (r - d); nz += Z / d * (r - d); } } }
    }
    this.x = nx; this.z = nz;
    // ---- floor, and the ceiling of a passage
    if (this.vy > 0 && w.coverAt(nx, nz) && w.roofAt(nx, nz) > this.y + 2) { const c = w.groundY(nx, nz) + w.headroom(nx, nz) - 1.9; if (this.y + this.vy * dt > c) this.vy = max(0, (c - this.y) / dt); }
    { const c = w.lidY(nx, nz, this.y) - 1.9 * this.size; if (this.y + this.vy * dt > c && this.vy > 0) { this.vy = max(0, (c - this.y) / dt); if (this.mode === 'climb') this.mode = 'air'; } }
    const ride = lee ? w.rideAt(nx, nz, this.y) : -1e9, g = max(ride > -1e8 ? ride : w.floorAt(nx, nz, this.y), lid); if (ride > -1e8 && this.y < g - .05 && this.vy > 0) this.vy = 0;      // up into the slope: that is where he lands
    if (this.mode === 'ground') { if (g < this.y - .55 - this.speed * dt * 1.2) { this.mode = 'air'; this.big = false; this.vy = 0; this.lead = cos(this.ph * TAU) > 0 ? 1 : -1; } else { this.yo += this.y - g; this.y = g; } }
    else if (this.mode === 'gift') {
      if (!G.air) { if (g < this.y - .5 - this.speed * dt * 1.2) { G.air = true; this.vy = clamp(G.slope, 0, 11); } else { G.slope = damp(G.slope, (g - this.y) / dt, 9, dt); this.yo += this.y - g; this.y = g; } }
      if (G.air) { this.y += this.vy * dt; if (this.y <= g && this.vy <= 0) { const v = -this.vy; this.y = g; this.vy = G.slope = 0; G.air = false; G.land(this, v, o); } }
    } else if (this.mode === 'fly' && (this.y + this.vy * dt > g || this.vy > -20 && !i.duck && this.speed > 5)) { this.y += this.vy * dt; if (this.y < g + .25 && !i.duck && this.speed > 5) { this.y = max(this.y, g); this.vy = max(this.vy, (g + .25 - this.y) * 9); } }      // skims the ground
    else { this.y += this.vy * dt; if (this.y <= g && this.vy <= 0) { const v = -this.vy, slam = this.mode === 'slam', deep = this.mode === 'climb'; this.y = g; this.vy = 0; if (this.mode === 'fly') this.lift = 0; if (this.mode === 'swing') this.line.let(this, 0); if (G?.on && G.rides) { this.mode = 'gift'; G.air = false; G.land(this, v, o); return; } this.mode = 'ground'; this.ax = this.az = 0; this.dv += min(12, v * .42); this.ph = this.speed > 1.5 ? (this.lead > 0 ? .02 : .52) : .6; if (!deep && v > 3) { const k = clamp((v - 9) / 46); const on = want && !slam && v > (this.hook ? 9 : 13) && this.speed > (this.hook ? 5 : 9); this.rollT = on ? 0 : 9; this.landT = !on && (v > 20 || slam) ? .30 + .45 * k + (slam ? .2 : 0) : 0; if (v > (this.hook ? 34 : 20) || slam) this.shock(slam ? .55 + .45 * clamp(v / 75) : k * .8, o); else this.ev.push(['step', .6]); } } }
  }
  face(a, k, dt) { this.w += (clamp(wrap(a - this.a) * k, -9, 9) - this.w) * (1 - exp(-4 * k * dt)); this.a += this.w * dt; }

  /** The giant with Space down: a click is a jump, from .16 s on it charges a leap, on the ground and in the air. */
  load(dt) { this.hold += dt; if (this.hold > .16) this.charge = min(1, this.charge + dt / 1.05); }
  leap(p, dx, dz, want) {
    this.hold = this.charge = this.buf = 0; this.mode = 'air'; this.lead = cos(this.ph * TAU) > 0 ? 1 : -1; this.big = p >= .04; if (!this.big) { this.vy = this.speed > 4 ? 8.6 : 7.4; this.yv -= this.vy; this.ev.push(['hop', .3]); return; }
    const big = this.beast ? 1.22 : 1, f = lerp(9, 46, p) * (want ? 1 : .8) * big, up = lerp(12, 40, p) * big; this.xv -= dx * f - this.vx; this.zv -= dz * f - this.vz; this.yv -= up - this.vy; this.vx = dx * f; this.vz = dz * f; this.vy = up; this.ev.push(['leap', p]);
  }

  // ---------------------------------------------------------------- the storm axe
  /** Q: calls the axe and goes up; once more lets go of the sky. */
  /** In a room there is no space for waves, wheels and horses. */
  get tight() { const t = this.gift?.large && !!this.world.roomAt?.(this.x, this.z, this.y + .3); if (t) this.ev.push(['say', 1, 0, 0, 'Not enough room in here']); return t; }
  /** F: switches the way of moving on or off, for those who have Q for something else. */
  move() { if (this.mode !== 'sit' && !this.next && this.gift?.move && (this.gift.on || !this.tight)) this.gift.move(this); }
  flight() { if (this.mode === 'sit') return; if (this.gift) { if (!this.next && (this.gift.on || !this.tight)) this.gift.toggle(this); return; } if (this.hook) { const L = this.line; L.out = !L.out; this.ev.push([L.out ? 'hookout' : 'hookin', 1]); return; } if (this.mode === 'fly') { this.mode = 'air'; this.big = true; this.lift = 0; return; } if (this.wind > 0) return; if (this.bot) { this.vy = max(this.vy, 17); this.ax = this.az = 0; this.by = 0; this.mode = 'fly'; this.big = false; this.lift = .9; this.ev.push(['ignite', 1]); return; } this.arm(true); if (!this.armed) return; if (this.mode === 'ground') this.wind = .46; else { this.wind = 1e-4; } }
  fly(dt, i, yaw) {
    const cp = cos(i.pitch || 0), sp = sin(i.pitch || 0), c = cos(yaw), s = sin(yaw), l = max(1, hypot(i.f, i.s)), top = i.run ? 62 : 27, f = i.f / l * top * (i.f < 0 ? .45 : 1), r = i.s / l * top * .55; this.lift = max(0, this.lift - dt); this.hold = this.charge = 0;
    const X = c * cp * f + s * r, Z = -s * cp * f + c * r, high = this.y - this.world.baseY(this.x, this.z, this.y), up = sp * f + (i.jump ? 15 : 0) - (i.duck ? 13 : 0), Y = high > 230 ? min(up, (260 - high) * .5) : up, k = this.lift > 0 ? 1.55 : f || r || up ? 2.3 : 2.8, q = 4 * k, e = 1 - exp(-q * dt);      // acceleration itself is smoothed: no jerk when a key goes down
    this.ax += ((X - this.vx) * k - this.ax) * e; this.az += ((Z - this.vz) * k - this.az) * e; this.by += ((Y - this.vy) * k - this.by) * (this.lift > 1.2 ? 1 : e); this.vx += this.ax * dt; this.vz += this.az * dt; this.vy += this.by * dt; this.face(yaw, 6, dt);
  }
  /** The robot's boosters: Space rises, C sinks, WASD moves level, with Shift he shoots off to where you look. Let go of everything and he hovers. */
  boost(dt, i, yaw) {
    let f = i.f, r = i.s; const run = i.run, w = this.world; if (run && !f && !r && !i.jump && !i.duck) f = 1; const l = max(1, hypot(f, r)), top = run ? 100 : 21, look = i.pitch || 0, p = run && f > 0 ? sign(look) * max(0, abs(look) - .10) : 0; f *= top / l * (f < 0 && run ? .6 : 1); r *= top / l * (run ? .6 : .9); this.lift = max(0, this.lift - dt); this.hold = this.charge = 0;
    const c = cos(yaw), s = sin(yaw), X = c * cos(p) * f + s * r, Z = -s * cos(p) * f + c * r, high = this.y - w.baseY(this.x, this.z, this.y); let up = sin(p) * f + (i.jump ? run ? 44 : 16 : 0) - (i.duck ? run ? 40 : 14 : 0); if (high > 230) up = min(up, (260 - high) * .5);
    if (this.speed > 24 && !i.duck) for (const t of [.06, .12, .19, .27, .36, .46, .58]) { const roof = w.roofAt(this.x + this.vx * t, this.z + this.vz * t) + 1.6; if (roof > this.y) up = max(up, min(75, (roof - this.y) / (t * .6))); }      // up and over whatever stands in the way
    const k = this.lift > 0 ? 1.5 : run ? 2.1 : f || r || up ? 2.8 : 3.2, q = 4 * k, e = 1 - exp(-q * dt), ky = up > 45 ? 9 : k; this.ax += ((X - this.vx) * k - this.ax) * e; this.az += ((Z - this.vz) * k - this.az) * e; this.by += ((up - this.vy) * ky - this.by) * (1 - exp(-4 * ky * dt)); this.vx += this.ax * dt; this.vz += this.az * dt; this.vy += this.by * dt;
    const v = this.speed; if (run && v > 12) { if (!this.fast) { this.fast = true; this.ev.push(['ignite', 1]); } this.face(Math.atan2(-this.vz, this.vx), 7, dt); } else { this.fast = false; this.face(yaw, 6, dt); } this.push = clamp(.42 + hypot(this.ax, this.by + 5, this.az) * .010 + (run && v > 12 ? .55 : 0) + (i.jump ? .22 : 0) - (i.duck ? .22 : 0), .15, 1.5);
  }
  /** What the ray from the eye meets first: { d, kind, j }, kinds: miss, wall, folk, car, parked, own. */
  cast(o, eye, D, t0, far = 260) {
    const w = this.world, hit = { d: far, kind: 'miss', j: -1 }, solid = d => { const x = eye.x + D.x * d, y = eye.y + D.y * d, z = eye.z + D.z * d; return y < w.baseY(x, z, y) || w.solidAt(x, y, z); }, near = [], T = o.traffic; let last = t0, seek = 0;
    const box = (kind, j, x, y, z, a, hl, hw) => { const X = eye.x - x, Y = eye.y - y, Z = eye.z - z, C = cos(a), S = sin(a); let lo = t0, hi = hit.d; for (const [p, q, m, n] of [[X * C - Z * S, D.x * C - D.z * S, -hl, hl], [Y, D.y, 0, 1.45], [X * S + Z * C, D.x * S + D.z * C, -hw, hw]]) { if (abs(q) < 1e-6) { if (p < m || p > n) return; continue; } const a = (m - p) / q, b = (n - p) / q; lo = max(lo, min(a, b)); hi = min(hi, max(a, b)); } if (lo < hi && lo > t0) Object.assign(hit, { d: lo, kind, j }); };
    for (let d = t0; d < far; d += .3 + d * .005) {
      if (margin(eye.x + D.x * d, eye.z + D.z * d) < 0) { hit.d = d; break; } if (solid(d)) { let a = last, b = d; for (let n = 0; n < 6; n++) { const m = (a + b) / 2; if (solid(m)) b = m; else a = m; } Object.assign(hit, { d: a, kind: 'wall' }); break; } last = d;
      if (T && d > seek) { seek = d + 4; const x = eye.x + D.x * d, z = eye.z + D.z * d; if (eye.y + D.y * d < w.groundY(x, z) + 5) for (const j of T.parked.near(x, z, 5.5, this.tmp2 ||= [])) if (!near.includes(j)) near.push(j); }
    }
    for (const j of near) if (!T.parked.held.has(j)) { const p = T.parked.get(j, this.one ||= {}); box('parked', j, p.x, p.y, p.z, p.heading, p.halfL, p.halfW); } if (T) T.cars.forEach((p, j) => { if (p.on && p.state !== 3) box('car', j, p.x, p.y, p.z, p.heading, p.halfL, p.halfW); }); const q = o.car; box('own', 0, q.x, q.y - .42, q.z, q.a, q.hl, q.hw);
    if (o.people) for (const p of o.people.people) if (p.on && p.fl !== 1) { const X = p.x - eye.x, Y = p.y + .95 - eye.y, Z = p.z - eye.z, d = X * D.x + Y * D.y + Z * D.z; if (d > t0 && d < hit.d + .3 && X * X + Y * Y + Z * Z - d * d < (.5 + d * .004) ** 2) Object.assign(hit, { d: d - .15, kind: 'folk', j: p }); }
    return hit;
  }
  /** Hand beams and shoulder gun, once a frame when the camera stands. Leaves the point aimed at in this.goal. */
  shoot(dt, o, eye, D) {
    if (!this.busy) { this.goal = null; this.lit = false; return; } const h = this.cast(o, eye, D, max(0, (this.x - eye.x) * D.x + (this.y + 1.3 - eye.y) * D.y + (this.z - eye.z) * D.z) + .9), g = (this.goal ||= new THREE.Vector3()).copy(D).multiplyScalar(h.d).add(eye), P = o.people, T = o.traffic, F = this.world.furniture, { kind: K, j } = h, r = () => Math.random() - .5;
    const shove = (v, spin, up) => { if (K === 'parked') T.parked.push(j, D.x * v, D.z * v, r() * spin, up); else if (K === 'car') T.push(j, D.x * v, D.z * v, r() * spin, up); else if (K === 'own') { o.car.vx += D.x * v * .4; o.car.vz += D.z * v * .4; } }, lamps = R => { if (F) for (const n of [...F.near(g.x, g.z)]) { const p = F.colliders[n]; if (p.light && !p.gone && hypot(p.x - g.x, p.z - g.z) < R && g.y < this.world.groundY(p.x, p.z) + 6) { F.knock(p.i, D.x * 12, D.z * 12); p.gone = true; this.ev.push(['light', .5]); } } };
    if (this.gun && this.gunW > .8) { this.gunT -= dt; if (this.gunT <= 0) { this.gunT = max(this.gunT + .07, 0); shove(.8, .7, 0); lamps(.6); if (K === 'folk') P.blast(j.x, j.y, j.z, .5, 6, null, D.x * 7, D.z * 7); else if (K !== 'miss') P?.blast(g.x, g.y - .5, g.z, .7, 5, null, D.x * 4, D.z * 4); const s = .05 + h.d * .003; this.ev.push(['round', 1, K, 0, [g.x + r() * s, g.y + r() * s, g.z + r() * s]]); } } else this.gunT = 0;
    const was = this.lit; if ((this.lit = this.ray && this.rayW > .75) && !was) this.ev.push(['pew', 1]); if (this.lit) { this.rayT -= dt; if (this.rayT <= 0) { this.rayT = .1; shove(3.4, 2.4, K === 'own' ? 0 : 2.6); lamps(1.5); if (K !== 'miss') P?.blast(g.x, g.y - .6, g.z, 1.7, 11, null, D.x * 9, D.z * 9); this.ev.push(['burn', 1, K, 0, [g.x, g.y, g.z]]); } } else this.rayT = 0;
  }
  /** Lightning from the axe to whatever the camera looks at. */
  thunder(o, yaw, pitch) {
    if (!this.armed) { this.ev.push(['empty', 1]); return; } if (this.zap < .55 || this.wind > 0) return; this.zap = 0; if (this.mode === 'ground') this.a = yaw; const w = this.world, dx = cos(yaw) * cos(pitch), dy = sin(pitch), dz = -sin(yaw) * cos(pitch), h = this.y + 1.5 * this.size; let x, y, z, d = 3;
    for (; d < 170; d += .5) { x = this.x + dx * d; y = h + dy * d; z = this.z + dz * d; if (margin(x, z) < 0 || y < w.baseY(x, z, y) || w.solidAt(x, y, z)) break; } if (d >= 170) { this.ev.push(['bolt', .4, 0, 0, [x, y, z]]); return; }
    y = max(w.baseY(x, z, y), min(y + .6, w.floorAt(x, z, y + .6))); this.ev.push(['bolt', 1, 0, 0, [x, y, z]]); this.shock(.42, o, { x, y, z });
  }
  shape(dt, i) {
    this.zap += dt;
    const m = this.m; if (this.next) { this.grow += dt / .30; const g = this.grow, big = this.next === 'Bahkauv' || this.beast; if (g >= .5 && m.name !== this.next) m.wear(this.next); m.swell.value = big ? (g < .5 ? .05 * smooth(0, .5, g) : -.035 * (1 - smooth(.5, 1, g))) : 0; m.flash.value = (big ? .45 : .25) * max(0, 1 - abs(g - .5) * 2.4); if (g >= 1) { this.next = null; m.swell.value = m.flash.value = 0; } }
    // the size follows a spring that overshoots a little
    const to = BODIES[this.next || m.name][2]; for (let k = 0; k < 2; k++) { this.sv = ((this.sv || 0) + (to - this.size) * 260 * dt / 2) * exp(-19 * dt / 2); this.size += this.sv * dt / 2; }
    this.axe = damp(this.axe, this.armed ? 1 : 0, this.armed ? 16 : 10, dt); m.hand.visible = this.axe > .03; m.hand.scale.setScalar(this.axe * 1.06); m.back.visible = m.name === 'Storm rider' && !m.hand.visible;
    this.gunW = damp(this.gunW, this.gun || this.busy > .15 && this.gunW > .5 ? 1 : 0, 13, dt); this.rayW = damp(this.rayW, this.ray ? 1 : 0, this.ray ? 16 : 8, dt); this.turnT = damp(this.turnT, this.gun ? 46 : 0, this.gun ? 12 : 3, dt);
    this.jet = damp(this.jet, this.mode === 'fly' && this.bot ? this.push || .5 : 0, this.mode === 'fly' ? 9 : 14, dt); for (const o of m.jets) { o.visible = m.name === 'Robot' && this.jet > .03; o.scale.set(o.r * (.9 + .25 * this.jet), (o.r > .03 ? .30 : .20) + (o.r > .03 ? .95 : .6) * this.jet * this.jet, o.r * (.9 + .25 * this.jet)); o.material.uniforms.uP.value = min(1, this.jet * 2.2); }
  }

  /** Everything around is thrown away from the landing, or from where lightning strikes. */
  shock(k, o, at = this, quiet = false) {
    const r = 5 + 15 * k, P = o.people, T = o.traffic, F = this.world.furniture, { x, y, z } = at; let n = P ? P.blast(x, y, z, r, 9 + 15 * k) : 0, m = 0; if (y > this.world.baseY(x, z, y) + 3) { if (!quiet) this.ev.push(['shock', k, 0, 0, [x, y, z]]); return; }
    const kick = (px, pz, f) => { const dx = px - x, dz = pz - z, d = hypot(dx, dz) || 1; if (d > r) return; const q = (1 - .7 * d / r) * k; f(dx / d * q * 17, dz / d * q * 17, (Math.random() - .5) * 5 * q, 4 + 12 * q); m++; };
    if (T) { for (const j of [...T.parked.near(x, z, r, [])]) kick(T.parked.X[j], T.parked.Z[j], (a, b, c, d) => T.parked.push(j, a, b, c, d)); T.cars.forEach((c, j) => { if (c.on) kick(c.x, c.z, (a, b, e, d) => T.push(j, a, b, e, d)); }); }
    if (F) for (const j of [...F.near(x, z)]) { const p = F.colliders[j], dx = p.x - x, dz = p.z - z, d = hypot(dx, dz) || 1; if (p.light && !p.gone && d < r * .8) { F.knock(p.i, dx / d * 14 * k, dz / d * 14 * k); p.gone = true; } }
    if (!quiet) this.ev.push(['shock', k, n, m, [x, y, z]]);
  }

  /** In the air: dive. On the ground: a punch that sends whatever stands in front flying. */
  strike(o) {
    if (this.mode === 'air' && this.y > this.world.floorAt(this.x, this.z, this.y) + 2.2) { this.mode = 'slam'; this.vx *= .25; this.vz *= .25; this.vy = min(this.vy, 6); this.ev.push(['dive', 1]); return; }
    if (this.mode !== 'ground' && this.mode !== 'gift' || this.hitT < .38) return; this.hitT = 0; this.hitSide = -this.hitSide; const fx = cos(this.a), fz = -sin(this.a), T = o.traffic, F = this.world.furniture, v = this.speed, pow = 13 + v * .7; this.vx += fx * 4; this.vz += fz * 4; let n = o.people ? o.people.blast(this.x, this.y, this.z, 4.4, pow, (a, b) => a * fx + b * fz > .45, fx * 5, fz * 5) : 0, m = 0;
    const ahead = (px, pz) => { const dx = px - this.x, dz = pz - this.z, d = hypot(dx, dz); return d < 5 && (dx * fx + dz * fz) / (d || 1) > .5; };
    if (T) { for (const j of [...T.parked.near(this.x, this.z, 5, [])]) if (ahead(T.parked.X[j], T.parked.Z[j])) { T.parked.push(j, fx * pow, fz * pow, (Math.random() - .5) * 5, 7.5); m++; } T.cars.forEach((c, j) => { if (c.on && ahead(c.x, c.z)) { T.push(j, fx * pow, fz * pow, (Math.random() - .5) * 5, 7.5); m++; } }); }
    if (F) for (const j of [...F.near(this.x, this.z)]) { const p = F.colliders[j]; if (p.light && !p.gone && ahead(p.x, p.z) && hypot(p.x - this.x, p.z - this.z) < 3.4) { F.knock(p.i, fx * 15, fz * 15); p.gone = true; m++; } } this.ev.push(['punch', n + m ? 1 : .3, n, m]);
  }

  /** Critically damped: starts and stops softly, never overshoots. */
  spring(n, to, w, dt) { const x = this.p[n] - to, v = this.pv[n], e = exp(-w * dt), t = (v + w * x) * dt; this.p[n] = to + (x + t) * e; this.pv[n] = (v - w * t) * e; }

  pose(dt, i) {
    const { p, m, world, size: K } = this, leg = (m.hip - ANK) / .905, v = this.speed / (K * leg), t = U.uTime.value, ground = this.mode === 'ground', q = { ...REST }; let k = 11;
    if (!ground && this.p.hold < .06) { this.ph = v > 1.5 ? (this.lead > 0 ? .02 : .52) : .6; this.pc = v; }      // in the air the stride waits, ready for the landing
    const pace = this.pc = !ground ? this.pc : max(v, abs(this.w) > .8 && v < .6 ? min(1, abs(this.w) * .28) : 0), run = this.rn = damp(this.rn || 0, smooth(1.9, 3.7, pace), 11, dt), fast = smooth(8, 18, pace), duck = ground && i.duck && !i.run ? 1 : 0, S = table(CYCLE, pace) * (duck ? .85 : 1), D = min(.62, .94 / S);
    if (ground) {
      if (pace < .05 && p.go < .05) this.ph = .6; else { const was = Math.floor(this.ph * 2); this.ph += pace * dt / S * (this.busy ? this.back : 1); if (Math.floor(this.ph * 2) !== was) this.ev.push(['foot', clamp(.05 + pace * .010 - duck * .05)]); this.ph = (this.ph % 1 + 1) % 1; }
      const turn = clamp(this.w * v * .030, -.26, .26), push = clamp(this.acc * .016, -.18, .20), b = sin(t * 1.6) * (1 - smooth(0, 1, pace)), lean = -.05 * smooth(.5, 1.5, pace) - .36 * run - .20 * fast - push;
      Object.assign(q, { go: smooth(.05, .9, pace), sw: smooth(.1, 1.3, pace) * (duck ? .5 : 1), lean: lean + b * .010, roll: turn, head: -.9 * lean + b * .008, aL: -.02 - .20 * run, aR: -.02 - .20 * run, eL: lerp(lerp(.30, .44, smooth(.3, 1.2, pace)), 1.40, run) + b * .02, eR: lerp(lerp(.30, .44, smooth(.3, 1.2, pace)), 1.40, run) + b * .02, oL: lerp(lerp(.07, .15, smooth(.3, 1.2, pace)), .30, run) + b * .010, oR: lerp(lerp(.07, .15, smooth(.3, 1.2, pace)), .30, run) + b * .010, yL: -lerp(.22, .58, run), yR: lerp(.22, .58, run) });
      if (duck) Object.assign(q, { low: .29, lean: -.56 - push, head: .42, aL: .30, aR: .30, eL: .95, eR: .95, oL: .22, oR: .22 });
      if (this.hold > 0) { const c = this.hold < .16 ? .30 * smooth(0, .12, this.hold) : lerp(.30, 1, smooth(0, 1, this.charge)), j = sin(t * 60) * .012 * this.charge; Object.assign(q, { low: max(q.low, .42 * c), lean: -.72 * c + j, head: .52 * c, aL: -.95 * c + j, aR: -.95 * c - j, eL: .28 + .8 * c, eR: .28 + .8 * c, oL: .13 + .32 * c, oR: .13 + .32 * c, sL: .04 + .10 * c, sR: .04 + .10 * c, sw: 0 }); k = this.hold < .16 ? 20 : 9; }
      if (this.landT > 0) { Object.assign(q, { kneel: 1, low: .44, lean: -.98, head: .72, aR: 1.0, eR: .10, oR: .10, aL: -1.25, eL: .45, oL: .65, sw: 0 }); k = 24; } else if (this.rollT < .80) { Object.assign(q, { tuck: 1, hold: 0, lean: -1.05, head: -.55, aL: 1.05, aR: 1.05, eL: 1.35, eR: 1.35, oL: .25, oR: .25, hL: 1.95, hR: 1.75, kL: -2.25, kR: -2.1, fL: -.3, fR: -.3, sw: 0, low: 0 }); k = 20; } else if (p.kneel > .02) k = 7;
      if (this.wind > 0) { Object.assign(q, { low: .20, lean: -.10, head: .55, aR: 2.95, eR: .10, oR: .05, aL: -.45, eL: .7, oL: .50, wrist: 1.35, sw: 0, sL: .14, sR: .14 }); k = 17; } else if (this.axe > .3 && !this.hold && !this.landT && this.rollT > 1) { q.eR = max(q.eR, .55); q.wrist = .35; }
    } else if (this.mode === 'fly') {
      // upright and ready while hovering; with speed the body lies down along the way it flies, axe first
      const s3 = hypot(this.speed, this.vy), jet = this.bot, e = jet ? smooth(16, 70, s3) : smooth(5, 21, s3), up = Math.atan2(this.vy, max(.01, this.speed * sign(this.vx * cos(this.a) - this.vz * sin(this.a) || 1))), side = (this.vx * sin(this.a) + this.vz * cos(this.a)) / 30, w = 1 - e; { const a = jet ? AIR.jetHover : AIR.hover, b = jet ? AIR.jetFly : AIR.fly; for (const n in a) q[n] = lerp(a[n], b[n], e); }
      const f = sin(t * 9) * (jet ? .012 : .05) * e, b = sin(t * 1.9) * w; q.hold = 0; q.hL += f + b * .05; q.hR -= f - b * .03; q.kR -= b * .06; q.oL += b * .06; q.aR += b * .04; q.lean += b * .015; q.pitch = -clamp(PI / 2 - clamp(up, -1.45, PI / 2), 0, 2.7) * e * .93 - clamp((this.vx * cos(this.a) - this.vz * sin(this.a)) / 30, -.3, .3) * w; q.head = lerp(q.head, .95 * smooth(0, 1.2, -q.pitch), e); q.roll = clamp(side, -.4, .4) * w; q.bank = clamp(-this.w * .55 + side * .7, -.95, .95) * e; q.tip = 1; k = 7.5; this.bob = damp(this.bob || 0, b * .13, 8, dt);
    } else if (this.mode === 'sit') { const b = sin(t * 1.5) * .012; if (!this.seat.up) Object.assign(q, { hold: 0, sit: 1, lean: (this.play?.lean ?? -.03) + b, head: -.03, twist: .03, hL: 1.47 - LOLL + (m.hip - .95) * 1.4, hR: 1.49 - LOLL + (m.hip - .95) * 1.4, kL: -1.30, kR: -1.44, sL: .20, sR: .17, fL: -.17, fR: -.05 }), this.seat.pose ? Object.assign(q, REST, this.seat.pose()) : this.lap(q); k = this.seat.up ? 8 : 7;
    } else if (this.mode === 'climb') { const s = sin(this.climbT * 11), c = clamp(this.vy / 11, .1, 1); Object.assign(q, { hold: 0, lean: -.05, head: .45, aL: 2.25 + .40 * s * c, aR: 2.25 - .40 * s * c, eL: .80 - .55 * s * c, eR: .80 + .55 * s * c, oL: .35, oR: .35, hL: .95 - .55 * s * c, hR: .95 + .55 * s * c, kL: -1.5 + .35 * s * c, kR: -1.5 - .35 * s * c, sL: .3, sR: .3 }); k = 24; }
    else if (this.mode === 'gift') k = this.gift.pose(this, q, t, i);
    else if (this.mode === 'swing') {
      // hangs from the rope: legs trail on the way down, kick forwards on the way up
      const [f, u, r] = this.line.lean(this), e = smooth(-.55, .55, f), P = AIR.ropeOut, R = AIR.ropeIn, w = sin(t * 2.6) * .07; for (const n in R) q[n] = lerp(P[n], R[n], e); q.hold = 0; q.tip = 1; q.hL += w; q.hR -= w; q.pitch = -clamp(Math.atan2(f, max(.3, u)), -.85, 1.05) * .8; q.head += .55 * max(0, -q.pitch); q.roll = clamp(r * .8, -.45, .45); k = 8.5;
    } else if (this.flipT < .44 * this.spins + .22 && this.mode === 'air') { Object.assign(q, { hold: 0, lean: -.95, head: -.5, aL: 1.0, aR: 1.0, eL: 1.3, eR: 1.3, oL: .25, oR: .25, hL: 1.9, hR: 1.75, kL: -2.2, kR: -2.05, fL: -.4, fR: -.4, tip: 1 }); k = 15;
    } else {
      const slam = this.mode === 'slam', kind = this.big ? 'leap' : v > 2.4 ? 'run' : 'hop', e = this.big ? smooth(9, -6, this.vy) : smooth(4, -4.5, this.vy), A = AIR[kind + 'Up'], B = AIR[kind + 'Down'], gap = (this.y - world.floorAt(this.x, this.z, this.y)) / K, near = this.vy < 0 && !slam ? smooth(.30, .08, gap * K / -this.vy) : 0, F = this.lead > 0 ? 'L' : 'R', H = F === 'L' ? 'R' : 'L', name = n => n[1] === 'F' ? n[0] + F : n[1] === 'B' ? n[0] + H : n;
      for (const n in slam ? AIR.slam : A) q[name(n)] = slam ? AIR.slam[n] : lerp(A[n], B[n] ?? A[n], e); for (const n in AIR.reach) q[name(n)] = lerp(q[name(n)], AIR.reach[n], near); q.hold = near; const w = sin(t * 5) * .09 * e; q.oL += w; q.oR += w; q.pitch = this.big && !slam ? -clamp(v / 46) * lerp(.7, .22, e) : 0; k = slam ? 15 : this.big ? 8.5 : 12;
    }
    if (this.play) { const { lean } = q; Object.assign(q, this.play); if (this.mode === 'sit') q.lean = lean; k = min(k, 7.5); }      // a cutscene moves arms and head
    for (const n of KEYS) this.spring(n, q[n], n === 'hold' ? this.mode === 'sit' ? 9 : ground ? 26 : 17 : n === 'go' || n === 'sw' ? 18 : k, dt);
    // ---- landing: the hips sink and come back up
    { const w = 12.5, a = -w * w * this.dip - 2 * .85 * w * this.dv; this.dv += a * dt; this.dip = clamp(this.dip + this.dv * dt, -.03, .42); }
    for (const n of 'xyz') { const w = n === 'y' ? 26 : 20, e = exp(-w * dt), t = (this[n + 'v'] + w * this[n + 'o']) * dt; this[n + 'o'] = clamp((this[n + 'o'] + t) * e, -1.2, 1.2); this[n + 'v'] = (this[n + 'v'] - w * t) * e; }
    // ---- hips
    const g = GAIT; for (const n in WALK) g[n] = lerp(WALK[n], RUN[n], run); const go = p.go, f = this.ph, foL = foot(f, S, D, g, run), foR = foot((f + .5) % 1, S, D, g, run), ca = cos(this.a), sa = sin(this.a), wide = m.hz * lerp(1.20, lerp(.80, .74, run), go);
    if (ground) for (const [n, o, s] of [['foL', foL, -1], ['foR', foR, 1]]) { const x = o[0] * go * K * leg, z = s * wide * K, h = clamp((world.floorAt(this.x + ca * x + sa * z, this.z - sa * x + ca * z, this.y) - this.y) / K, -.32, .32); this[n] = damp(this[n], h, 16, dt); } else { this.foL *= exp(-9 * dt); this.foR *= exp(-9 * dt); }
    const wave = a => cos((f - a) * TAU), sink = min(p.low + this.dip, .52), slope = min(0, this.foL, this.foR), hy = lerp(m.hip - .013, (g.h - g.A * cos(2 * (f - g.t) * TAU) - ANK) * leg + ANK, go * (1 - p.tuck)) - sink + slope * .9 * p.hold, hx = -.10 * sink; this.drop = damp(this.drop, sink * p.hold + .50 * p.sit, 30, dt);
    // the pelvis: over the standing foot, its free side a little lower, each hip forward with its leg. Standing still the weight goes from one leg to the other now and then
    const { B, root } = m, calm = (1 - go) * p.hold * (1 - p.kneel) * smooth(.25, 0, p.low), rest = calm * Math.tanh(2.4 * (sin(t * .33) + .4 * sin(t * .79 + 1))), tilt = -lerp(.03, .11, run) * go, list = lerp(.060, .080, run) * wave(.17) * go - .040 * rest, yaw = -lerp(.085, .17, run) * wave(-.13 * run) * go - .05 * rest, side = (-.024 * (1 - .75 * run) * wave(.30) * go + .024 * rest) * p.hold;
    B.hips.position.set(lerp(0, hx, p.hold), lerp(m.hip, hy, p.hold) + .02, side); B.hips.rotation.set(p.roll * (1 - p.hold) + list * p.hold, yaw * p.hold + p.bank, LOLL * p.sit + tilt * p.hold); Q3.copy(B.hips.quaternion).invert();
    const cl = this.cl = damp(this.cl || 0, this.mode === 'climb' ? 1 : 0, 14, dt), use = max(p.hold, cl), up = sin(this.climbT * 11) * clamp(this.vy / 11, .1, 1);
    for (const [s, o, fo, d] of [['L', foL, this.foL, -1], ['R', foR, this.foR, 1]]) {
      // where the ankle should be: gait, blended with the kneeling pose after a hard landing
      let x = lerp(lerp(-.018 * d, o[0] * leg, go) - .03 * fast * go, s === 'L' ? .26 : -.34, p.kneel) + (p.low > .2 ? (s === 'L' ? .07 : -.09) * (1 - go) * (1 - p.kneel) * smooth(.2, .36, p.low) : 0), y = lerp(ANK, ANK + (o[1] - ANK) * leg, go) * (1 - p.kneel) + ANK * p.kneel + fo, a = lerp(o[2] * go, s === 'L' ? 0 : -1.0, p.kneel), toe = o[3] * go * (1 - p.kneel);
      { let e = a * p.kneel; if (p.low > .2 && s === 'R') { const c = -.42 * (1 - go) * smooth(.2, .36, p.low); if (c < a) { a = c; e = c; } } if (e < 0) { const c = cos(e), n = sin(e); x += BALL - BALL * c - ANK * n; y += ANK * c - BALL * n - ANK; toe = max(toe, -e); } }      // kneeling and crouching on the ball of the foot
      x = lerp(x, .145, cl); y = lerp(y, m.hip * .375 + .19 * d * up, cl); a = lerp(a, .40, cl); toe *= 1 - cl; const out = lerp(.17, lerp(.10, .04, run), go) * (1 - cl), T = T1.set(x, y, lerp(d * wide * (1 + .5 * p.kneel), d * m.hz * 2.1, cl)).sub(B.hips.position).applyQuaternion(Q3).sub(B['leg' + s].position), bend = aim(T, V.set(lerp(cos(out), .30, cl), .25 * cl, d * lerp(sin(out), .92, cl)).applyQuaternion(Q3), m.hip - m.knee, m.knee - ANK, Q1), L = B['leg' + s].quaternion.setFromEuler(E1.set(-d * p['s' + s], 0, p['h' + s], 'ZXY')).slerp(Q1, use), knee = lerp(p['k' + s], bend, use); B['shin' + s].rotation.set(0, 0, knee);
      Q2.multiplyQuaternions(B.hips.quaternion, L).multiply(Q1.setFromAxisAngle(ZAX, knee)).invert().multiply(Q1.setFromAxisAngle(YAX, -d * out)).multiply(Q1.setFromAxisAngle(ZAX, a)); B['foot' + s].quaternion.setFromAxisAngle(ZAX, clamp(p['f' + s], -1.25, .95)).slerp(Q2, use); B['toe' + s].rotation.z = toe * use;
    }
    // ---- upper body: counter-swing, elbows trail a little
    let { aL, aR, eL, eR, oL, oR, twist, lean } = p; let { yL, yR } = p, nod = 0;
    // arms and shoulders turn round together with the legs: walking at touch-down, running when the legs are furthest apart in the air. The arm behind opens and its elbow goes out, the one in front folds across the chest
    { const at = lerp(.035, -.20, run), w = p.sw * wave(at), r = run * w, A = lerp(.33, .70, run) * w, F = p.sw * lerp(.20, .50, run) * wave(at + .05); aL -= A; aR += A; eL -= F; eR += F; const bL = run * p.sw * (.5 + .5 * wave(at)) ** 2, bR = run * p.sw * (.5 - .5 * wave(at)) ** 2; oL += .58 * bL - .08 * run; oR += .58 * bR - .08 * run; yL += .68 * bL; yR -= .68 * bR; twist += (lerp(.13, .46, run) * w - yaw) * p.hold; nod = .045 * run * p.sw * cos(2 * (f - .16) * TAU) * p.hold; lean -= tilt * p.hold + nod; }
    if (this.hitT < .42) { const e = this.hitT < .10 ? smooth(-.02, .10, this.hitT) : 1 - smooth(.15, .42, this.hitT), T = this.hitSide > 0; lean -= .20 * e; twist = lerp(twist, T ? .75 : -.75, e); const far = [1.62, .03, -.08], back = [-.75, 1.6, .2]; [aR, eR, oR] = (T ? far : back).map((x, j) => lerp([aR, eR, oR][j], x, e)); [aL, eL, oL] = (T ? back : far).map((x, j) => lerp([aL, eL, oL][j], x, e)); }
    let wR = 0; if (this.gift?.hands) { const u = { aL, aR, eL, eR, oL, oR, yL, yR, twist, lean, wR }; this.gift.hands(this, (n, v, e) => { u[n] = lerp(u[n], v, e); }, i.pitch || 0); ({ aL, aR, eL, eR, oL, oR, yL, yR, twist, lean, wR } = u); }
    { const e = this.tray = damp(this.tray || 0, this.carry > 0 && this.mode !== 'sit' ? 1 : 0, 10, dt); this.carry = (this.carry || 0) - dt; if (e > .01) [aL, aR, eL, eR, oL, oR, yL, yR] = [.42, .42, 1.22, 1.22, .05, .05, .12, -.12].map((v, j) => lerp([aL, aR, eL, eR, oL, oR, yL, yR][j], v, e)); }      // a tray in both hands
    if (this.zap < .5) { const e = smooth(0, .07, this.zap) * (1 - smooth(.24, .5, this.zap)), pt = PI / 2 + (i.pitch || 0) - lean - p.pitch; aR = lerp(aR, clamp(pt, -.5, 3.1), e); eR = lerp(eR, .05, e); oR = lerp(oR, .04, e); twist = lerp(twist, .45, e); this.aim = e; } else this.aim = 0;
    const tip = lerp(.035, .12, run) * p.sw * wave(.10) * p.hold; B.chest.rotation.set(-p.roll * .6 * (1 - p.hold) - list * .8 * p.hold - tip, twist, lean, 'YZX'); B.head.rotation.set(tip * .8, -(twist + yaw * p.hold) * .85 + p.gaze, p.head + nod, 'YZX'); B.armL.rotation.set(oL, yL, aL, 'ZXY'); B.armR.rotation.set(-oR, yR, aR, 'ZXY'); B.foreL.rotation.set(0, -p.tL, max(.04, eL), 'ZYX'); B.foreR.rotation.set(0, p.tR, max(.04, eR), 'ZYX'); { const e = .10 * p.sw * wave(.18), free = p.hold * (1 - p.sit); B.handL.rotation.set(-.16 * free, 0, (.05 - e) * free); B.handR.rotation.set(.16 * free * (1 - this.axe), 0, (.05 + e) * free * (1 - this.axe) + wR); const c = this.hitT < .42 || this.line.w > .3 || this.line.ws > .3 || this.line.out || this.gift?.sword ? 1.3 : this.mode === 'sit' ? 0 : ground ? .10 + .32 * run * p.sw : .5; this.fist = damp(this.fist || 0, c, c > 1.2 ? 30 : 9, dt); B.fingL.rotation.x = -this.fist; B.fingR.rotation.x = lerp(this.fist, 1.25, this.axe); }
    this.track = this.goal && this.mode === 'ground' ? damp(this.track || 0, 1, 12, dt) : damp(this.track || 0, 0, 7, dt); if (this.track > .01) { if (this.goal) this.look = Math.atan2(-(this.goal.z - this.z), this.goal.x - this.x); B.chest.rotation.y = lerp(twist, clamp(wrap(this.look - this.a), -1.15, 1.15), this.track); B.head.rotation.y *= 1 - this.track; }
    // a roll turns the tucked body once around its middle, with whatever is lowest resting on the ground
    this.flipT += dt; const spin = this.rollT < 1 ? -TAU * smooth(.06, .94, this.rollT) : this.flipT < .44 * this.spins + .36 && this.mode === 'air' ? -TAU * this.spins * smooth(.02, .44 * this.spins + .34, this.flipT) : 0, mid = spin + p.pitch * p.tip, cx = .95 * K * sin(mid); root.scale.setScalar(K); root.position.set(this.x + this.xo + ca * cx, this.y + this.yo + this.up + .95 * K * (1 - cos(mid)) + (this.bob || 0) * p.tip - (m.hip - .55) * K * p.sit, this.z + this.zo - sa * cx); root.rotation.set(-p.roll * p.hold, this.a + (this.gift?.skew || 0), p.pitch + spin);
    if (p.tuck > .01) { root.updateMatrixWorld(true); let low = 1e9; for (const [n, x, y, r] of BODY) low = min(low, V.set(x, y, 0).applyMatrix4(B[n].matrixWorld).y - r * K); root.position.y += (this.y - low) * smooth(0, .5, p.tuck); }
    this.extras(dt, i);
  }
  /** Gun, beams, axe, scarf and the light in the suit, whatever the body is doing. */
  extras(dt, i) {
    const { p, m } = this, { B } = m;
    if (m.arm.visible = m.name === 'Robot') {      // arms and gun turn to the very point the camera looks at
      const W = this.gunW, R = this.rayW, at = (x, y, z) => { V.set(x, y, z); B.chest.localToWorld(V); U_.copy(this.goal).sub(V).normalize().applyQuaternion(Q_); return U_; }; let a = 1.95, b = 0; B.chest.getWorldQuaternion(Q_).invert();
      if (this.goal) { for (const [s, g] of [['L', -1], ['R', 1]]) if (R > .01) { const d = at(0, .43, g * .245), A = B['arm' + s].rotation; let z = Math.atan2(d.x, -d.y); if (z < -2) z += TAU; A.x = lerp(A.x, Math.asin(clamp(-d.z, -1, 1)) - g * .30, R); A.z = lerp(A.z, z, R); B['fore' + s].rotation.z = lerp(B['fore' + s].rotation.z, .03, R); } const d = at(-.03, .63, .20); this.gz = Math.atan2(d.y, d.x); this.gy = Math.asin(clamp(-d.z, -1, 1)); if (this.gz < -2) this.gz += TAU; }
      a = lerp(a, this.gz || 0, W); b = lerp(0, this.gy || 0, W); m.arm.position.set(lerp(-.215, -.03, W), lerp(.44, .63, W), lerp(.15, .20, W)); m.arm.rotation.set(0, b, a); if (this.gun && this.gunW > .8) m.arm.position.x -= .02 * Math.random(); m.spin.rotation.x += this.turnT * dt;
    }
    m.glow.value = damp(m.glow.value, 1 + 5 * this.charge + (this.mode === 'slam' ? 5 : 0) + (this.hitT < .3 ? 2.5 : 0) + (this.zap < .3 ? 5 : 0) + (this.mode === 'fly' ? .8 : 0) + 3 * this.rayW, 8, dt);
    if (m.hand.visible) { m.hand.position.set(...m.grip); m.hand.rotation.set(0, 0, -lerp(p.wrist, 1.35, this.aim)); m.hand.updateMatrixWorld(true); this.tip = m.hand.localToWorld((this.tip || new THREE.Vector3()).set(.80, .25, 0)); }
    m.half(); if (m.scarf.visible = m.name === 'Storm rider') this.scarf(dt);
  }
  /** A chain of points hung from the neck: gravity, air from the front, a little flutter. */
  scarf(dt) {
    const { S, B, scarf } = this.m, { p, o, n } = S, L = .115, e = S.e ||= p.map(q => q.clone()); B.chest.updateWorldMatrix(true, false); V.set(-.115, .475, -.03).applyMatrix4(B.chest.matrixWorld); if (p[0].distanceTo(V) > 4) for (let i = 0; i < n; i++) { p[i].copy(V); p[i].y -= i * L; o[i].copy(p[i]); }
    const h = min(dt, .03), t = U.uTime.value, sx = sin(this.a), sz = cos(this.a), sp = hypot(this.speed, this.vy), fl = 2.5 + min(28, sp * 1.1), fw = this.flap = (this.flap || 0) + h * (5 + sp * .22); p[0].copy(V); o[0].copy(V);
    for (let i = 1; i < n; i++) { const q = p[i], b = o[i], d = exp(-3.2 * h), x = q.x, y = q.y, z = q.z, w = sin(fw - i * .95) * fl * (i / n), u = cos(fw * .85 - i * .8) * fl * .45 * (i / n); q.x += (x - b.x) * d + sx * w * h * h; q.y += (y - b.y) * d + (-9.8 + u + (sp > 5 ? 5 : 0)) * h * h; q.z += (z - b.z) * d + sz * w * h * h; b.set(x, y, z); e[i].copy(q); }
    // never through the back, never longer than it is
    const bx = V.x + cos(this.a) * .095, bz = V.z - sin(this.a) * .095, low = this.y + .04; for (let r = 0; r < 5; r++) for (let i = 1; i < n; i++) { const a = p[i - 1], q = p[i]; V.copy(q).sub(a); const l = V.length() || 1; q.copy(a).addScaledVector(V, L / l); if (i > 1) { V.copy(a).multiplyScalar(2).sub(p[i - 2]); q.lerp(V, .12); } if (this.mode !== 'fly' || sp < 8) { const X = q.x - bx, Z = q.z - bz, D = hypot(X, Z), R = .24; if (D < R && q.y > low) { const c = D > .02 ? 1 / D : 0; q.x = bx + (c ? X * c : -cos(this.a)) * R; q.z = bz + (c ? Z * c : sin(this.a)) * R; } } if (q.y < low) q.y = low; }
    for (let i = 1; i < n - 1; i++) o[i].addScaledVector(V.copy(p[i + 1]).sub(e[i + 1]), .9);      // what pulled the next link back also pulls on this one, or the end cracks like a whip
    const P = scarf.geometry.attributes.position, N = scarf.geometry.attributes.normal; for (let i = 0; i < n; i++) { const a = p[max(0, i - 1)], b = p[min(n - 1, i + 1)], w = .055 + .035 * i / n, tw = sin(t * 2.2 - i * .5) * .5; V.set(sx * cos(tw), sin(tw), sz * cos(tw)); const q = p[i]; P.setXYZ(i * 2, q.x - V.x * w, q.y - V.y * w, q.z - V.z * w); P.setXYZ(i * 2 + 1, q.x + V.x * w, q.y + V.y * w, q.z + V.z * w); V.cross(U_.copy(b).sub(a)).normalize(); N.setXYZ(i * 2, V.x, V.y, V.z); N.setXYZ(i * 2 + 1, V.x, V.y, V.z); } P.needsUpdate = N.needsUpdate = true;
  }
}
