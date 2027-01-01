// Time of day and weather: scattering sky, clouds, stars, sun with three shadow cascades, rain and snow.
import * as THREE from 'three';
import { U, GLSL, clamp, lerp, smooth, rand } from './common.js';

const RE = 6371e3, RA = 6471e3, KR = [5.5e-6, 13e-6, 22.4e-6], KM = 18e-6, HR = 8e3, HM = 1.2e3, G = .76, SUN = 22;
const SCATTER = /* glsl */`
vec2 rsi( vec3 o, vec3 d, float r ) { float b = dot( o, d ), c = dot( o, o ) - r * r, h = b * b - c; if ( h < 0. ) return vec2( 1e5, - 1e5 ); h = sqrt( h ); return vec2( - b - h, - b + h ); }
vec3 scatter( vec3 d, vec3 s ) {
  vec3 o = vec3( 0., ${RE.toFixed(1)} + 200., 0. ); vec2 p = rsi( o, d, ${RA.toFixed(1)} ); vec2 q = rsi( o, d, ${(RE - 2000).toFixed(1)} ); float far = q.x > 0. && q.x < q.y ? min( p.y, q.x ) : p.y;
  float st = far / 18., t = 0., mu = dot( d, s ), g = ${G}, pr = 3. / 50.2655 * ( 1. + mu * mu ), pm = 3. / 25.1327 * ( ( 1. - g * g ) * ( mu * mu + 1. ) ) / ( pow( 1. + g * g - 2. * mu * g, 1.5 ) * ( 2. + g * g ) );
  vec3 kr = vec3( ${KR.join(',')} ), R = vec3( 0. ), M = vec3( 0. ), oz = vec3( 2.1e-6, 5.2e-6, .24e-6 ); float dr = 0., dm = 0.;
  for ( int i = 0; i < 18; i ++ ) {
    vec3 x = o + d * ( t + st * .5 ); float h = length( x ) - ${RE.toFixed(1)}, a = exp( - h / ${HR.toFixed(1)} ) * st, b = exp( - h / ${HM.toFixed(1)} ) * st; dr += a; dm += b;
    float js = rsi( x, s, ${RA.toFixed(1)} ).y / 8., jt = 0., jr = 0., jm = 0.;
    for ( int j = 0; j < 8; j ++ ) { float jh = max( 0., length( x + s * ( jt + js * .5 ) ) - ${RE.toFixed(1)} ); jr += exp( - jh / ${HR.toFixed(1)} ) * js; jm += exp( - jh / ${HM.toFixed(1)} ) * js; jt += js; }
    vec3 at = exp( - ( ${KM} * ( dm + jm ) + kr * ( dr + jr ) + oz * ( dr + jr ) * .6 ) ); R += a * at; M += b * at; t += st;
  }
  vec3 T = exp( - ( kr * dr + ${KM} * dm ) ), ms = vec3( .36, .44, .56 ) * pow( smoothstep( - .10, .75, s.y ), .8 ) * ( 1. - T );        // light scattered more than once
  return ${SUN.toFixed(1)} * ( pr * kr * R + pm * ${KM} * M ) + ms;
}`;

/** Sunlight colour at the ground for a sun elevation (radians). */
function sunColor(el) {
  const s = Math.max(-.05, Math.sin(el)), am = 1 / (s + .15 * Math.pow(Math.max(.02, 93.885 - (90 - el * 57.3)), -1.253)), k = smooth(-.03, .06, s);
  return KR.map((r, i) => Math.exp(-(r * HR + KM * HM * 1.1 + [2.1e-6, 5.2e-6, .24e-6][i] * HR * .6) * Math.min(am, 38)) * k);
}

export class Sky {
  constructor(scene, renderer) {
    this.scene = scene; this.r = renderer; this.hour = 15.5; this.day = 172; this.cloud = .35; this.over = 0; this.last = 1e9;
    this.lut = new THREE.WebGLRenderTarget(256, 128, { type: THREE.HalfFloatType, wrapS: THREE.RepeatWrapping, depthBuffer: false }); this.lut.texture.minFilter = this.lut.texture.magFilter = THREE.LinearFilter;
    const quad = new THREE.PlaneGeometry(2, 2), vs = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0., 1. ); }';
    this.uni = { uSun: { value: new THREE.Vector3() }, uMoon: { value: new THREE.Vector3() }, uCloud: { value: .4 }, uOver: { value: 0 }, uSunCol: { value: new THREE.Color() }, uEnv: { value: 0 }, uGrey: { value: new THREE.Color() }, uGround: { value: new THREE.Color() }, uFlash: { value: 0 } };
    U.uLut.value = this.lut.texture; this.lutScene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.lutScene.add(new THREE.Mesh(quad, new THREE.ShaderMaterial({ uniforms: this.uni, vertexShader: vs, depthTest: false, fragmentShader: `varying vec2 vUv; uniform vec3 uSun; ${SCATTER}
      void main() { float a = vUv.x * 6.2831853, e = ( vUv.y * 2. - 1. ); e = sign( e ) * e * e * 1.5707963; vec3 d = vec3( cos( e ) * cos( a ), max( sin( e ), - .02 ), cos( e ) * sin( a ) ); gl_FragColor = vec4( scatter( normalize( d ), normalize( uSun ) ), 1. ); }` })));
    const dome = new THREE.ShaderMaterial({ uniforms: { ...U, ...this.uni }, side: THREE.BackSide, depthWrite: false, depthTest: true, vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * mat4( mat3( modelViewMatrix ) ) * vec4( position, 1. ); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 vD; uniform vec3 uSun, uMoon, uSunCol, uGrey, uGround; uniform float uCloud, uOver, uEnv, uFlash; ${GLSL}
      vec3 sky( vec3 d ) { return skyLut( atan( d.z, d.x ) / 6.2831853, asin( clamp( d.y, - 1., 1. ) ) ); }
      float dens( vec2 p ) { float w = noise( p * .35 + 9. ), f = noise( p * 1.0 ) * .5 + noise( p * 2.1 + 4. ) * .26 + noise( p * 4.3 + 1.7 ) * .14 + noise( p * 9.1 ) * .07 + noise( p * 19. ) * .035; float c = mix( .78, .30, uCloud ) - ( w - .5 ) * .35; return smoothstep( c, c + .28, f ); }
      void main() {
        vec3 d = normalize( vD ); float up = max( d.y, .0 );
        vec3 c = sky( vec3( d.x, max( d.y, .001 ), d.z ) );
        float night = smoothstep( .04, - .16, uSun.y ); c += night * mix( vec3( .0105, .0095, .0100 ), vec3( .0012, .0021, .0052 ), pow( up, .35 ) );       // city glow
        float mu = dot( d, uSun );
        if ( night > .01 && uEnv < .5 ) { vec2 q = d.xz / ( abs( d.y ) + .4 ) * 95.; vec2 i = floor( q ); float h = hash( i ); vec2 o = hash2( i + 5. ) * .7 + .15; c += night * ( 1. - uOver ) * step( .965, h ) * smoothstep( .11, .0, length( fract( q ) - o ) ) * ( .15 + .5 * fract( h * 91. ) ) * smoothstep( .02, .3, d.y ) * ( .8 + .2 * sin( uTime * 3. + h * 400. ) ); }
        float md = dot( d, uMoon ); c += night * ( 1. - uOver * .9 ) * ( vec3( .9, .92, 1. ) * smoothstep( .99990, .99994, md ) * ( .55 + .5 * noise( d.xy * 900. ) ) + vec3( .02, .024, .034 ) * pow( max( md, 0. ), 350. ) );
        c += uSunCol * ( smoothstep( .99988, .99995, mu ) * 60. * ( 1. - uEnv ) + pow( max( mu, 0. ), 900. ) * 1.1 ) * ( 1. - uOver );
        if ( d.y > .0 ) {                                                                   // two sheets of cloud
          vec2 p = d.xz / ( d.y + .07 ) * 1.5 + uTime * vec2( .0022, .0012 ); float k = dens( p ), l = dens( p + normalize( uSun.xz + 1e-4 ) * .16 * ( 1.2 - uSun.y ) );
          vec3 amb = mix( sky( vec3( 0., 1., 0. ) ) * 1.5 + c * .55, uGrey, .3 ) + night * vec3( .010, .0092, .0095 );
          vec3 cc = amb * mix( 1., .62, k ) + uSunCol * ( .20 + .55 * exp( - l * 2.6 ) + .9 * pow( max( mu, 0. ), 10. ) * ( 1. - k * .75 ) ) * .62 * ( 1. - k * .35 );
          float ci = smoothstep( .45, .95, fbm( d.xz / ( d.y + .16 ) * vec2( 1.1, 3.4 ) + 20. ) ) * .35; c = mix( c, amb * .8 + uSunCol * .5, ci * smoothstep( .05, .4, d.y ) * ( 1. - uOver ) );
          c = mix( c, cc, k * smoothstep( .0, .16, d.y ) * ( 1. - uOver * .6 ) );
          vec3 g = uGrey * ( .72 + .5 * fbm( d.xz / ( d.y + .22 ) * .9 + uTime * .004 ) ) * mix( 1.12, .92, up ); c = mix( c, g, uOver ); c += uFlash * vec3( .7, .8, 1. ) * ( .4 + k );
        }
        float hz = exp( - max( d.y - .004, 0. ) * mix( 26., 2.2, clamp( uFog * 260., 0., 1. ) ) ); vec3 fc = fogCol( d ); c = mix( c, fc, hz );
        if ( d.y < 0. ) c = mix( fc, uGround, min( uEnv, 1. ) * smoothstep( 0., - .12, d.y ) );
        if ( uEnv > 1.5 ) {      // paint and chrome mirror a street, not an empty horizon
          float az = atan( d.z, d.x ) * 3.4 + 11., k = floor( az ), h = .10 + .34 * hash( vec2( k, 3. ) ), lit = max( 0., - dot( normalize( d.xz ), normalize( uSun.xz + 1e-4 ) ) );
          vec3 b = uGround * ( .45 + 1.7 * lit ) * ( .75 + .5 * hash( vec2( k, 9. ) ) ); vec2 w = fract( vec2( az * 5., d.y * 22. ) ); float win = step( .3, w.x ) * step( w.x, .72 ) * step( .3, w.y ) * step( w.y, .8 );
          b = mix( b, uGrey * .25, win * .7 ) + vec3( 1., .62, .28 ) * .35 * win * uNight * step( .6, hash( floor( vec2( az * 5., d.y * 22. ) ) ) );
          c = mix( c, b, smoothstep( h + .012, h, d.y ) * smoothstep( - .04, 0., d.y ) );
        }
        gl_FragColor = vec4( c, 1. );
      }` });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), dome); this.dome.frustumCulled = false; this.dome.renderOrder = 10; scene.add(this.dome);
    this.glossy = [];      // materials that mirror the street
    this.envScene = new THREE.Scene(); const e = new THREE.Mesh(this.dome.geometry, dome.clone()); e.material.uniforms = { ...U, ...this.uni, uEnv: { value: 1 } }; e.material.depthTest = false; e.frustumCulled = false; this.envScene.add(e);
    this.pm = new THREE.PMREMGenerator(renderer);
    this.lights = [[26, 2048], [110, 2048], [520, 2048]].map(([s, n], i) => {
      const l = new THREE.DirectionalLight(0xffffff, 1); l.castShadow = true; l.shadow.mapSize.set(n, n); Object.assign(l.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 1100 }); l.shadow.camera.updateProjectionMatrix();
      l.shadow.bias = [-.00003, -.00008, -.0003][i]; l.shadow.normalBias = [.035, .15, .6][i]; l.shadow.radius = [1.7, 1.3, 1][i]; l.shadow.autoUpdate = false; l.userData = { s, n, at: new THREE.Vector3(1e9, 0, 0) }; scene.add(l, l.target); return l;
    });
    this.makeRain(scene);
  }

  makeRain(scene) {
    const n = 9000, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aO', new THREE.InstancedBufferAttribute(new Float32Array(n * 4).map(rand), 4)); g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({ uniforms: { ...U, uSnowing: { value: 0 }, uVel: { value: new THREE.Vector3() }, uSkyL: { value: new THREE.Color() } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: `attribute vec4 aO; uniform float uSnowing; uniform vec3 uVel; varying vec2 vQ; varying vec3 vWp; varying float vA; uniform float uTime;
      void main() { vec3 B = vec3( 26., 18., 26. ); vec3 v = mix( vec3( .8, - 11.5 - aO.w * 3., .4 ), vec3( sin( uTime * .7 + aO.x * 40. ) * .5 + .4, - 1.3 - aO.w * .5, cos( uTime * .6 + aO.z * 40. ) * .5 ), uSnowing );
        vec3 p = aO.xyz * B + vec3( v.x, v.y, v.z ) * uTime; p = mod( p - cameraPosition + B * .5, B ) - B * .5 + cameraPosition;
        vec3 rel = v - uVel, toC = normalize( cameraPosition - p ); float len = uSnowing > .5 ? .035 : .034 * length( rel ); vec3 ax = uSnowing > .5 ? normalize( cross( toC, vec3( .3, 1., .1 ) ) ) : normalize( rel ); vec3 sd = normalize( cross( ax, toC ) );
        float w = uSnowing > .5 ? .017 + .012 * aO.w : .0042 + .0012 * distance( cameraPosition, p ) * .35; p += sd * position.x * w + ax * ( position.y - .5 ) * len; vQ = position.xy; vWp = p; float r = distance( p, cameraPosition ); vA = smoothstep( .5, 1.8, r ) * ( 1. - smoothstep( 9., 13., r ) ); gl_Position = projectionMatrix * viewMatrix * vec4( p, 1. ); }`,
      fragmentShader: `varying vec2 vQ; varying vec3 vWp; varying float vA; uniform float uSnowing; uniform vec3 uSkyL; ${GLSL}
      void main() { vec3 l = uSkyL + lampAt( vWp, vec3( 0., 1., 0. ), vWp.y - 2.5 ) * .55 + headAt( vWp, normalize( uHeadP - vWp ) ) * .10; float a = uSnowing > .5 ? smoothstep( 1., .2, length( vec2( vQ.x, vQ.y * 2. - 1. ) ) ) * .85 : ( 1. - abs( vQ.x ) ) * .22 * sin( vQ.y * 3.14 ); if ( uSnowing > .5 ) l = l * 1.15 + uFogSky * .7 + vec3( .060, .048, .036 ) * uLampOn; gl_FragColor = vec4( l * ( uSnowing > .5 ? 1. : 1.3 ), a * vA ); }` });
    this.rain = new THREE.Mesh(g, m); this.rain.frustumCulled = false; this.rain.renderOrder = 30; scene.add(this.rain);
  }

  /** Sun direction for Aachen: hour = local solar-ish clock time. */
  sunAt(hour) {
    const lat = 50.775 * Math.PI / 180, dec = 23.44 * Math.PI / 180 * Math.sin((this.day - 81) / 365 * 2 * Math.PI), H = (hour - 12.65) / 24 * 2 * Math.PI;
    const s = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H), e = -Math.cos(dec) * Math.sin(H), n = Math.cos(lat) * Math.sin(dec) - Math.sin(lat) * Math.cos(dec) * Math.cos(H);
    return new THREE.Vector3(e, s, -n).normalize();
  }

  /** Recomputes sky, sun and ambient light when time or weather moved enough. */
  update(force) {
    const u = this.uni, sun = this.sunAt(this.hour), key = this.hour * 40 + this.over * 30 + this.cloud * 20 + U.uFog.value * 2e4 + this.day * 7;
    const el = Math.asin(sun.y), nightK = smooth(.05, -.14, sun.y); U.uNight.value = nightK;
    if (!force && Math.abs(key - this.last) < .35) return; this.last = key;
    u.uSun.value.copy(sun); const moon = u.uMoon.value.set(.42, .62, -.45).normalize(), sc = sunColor(el), over = this.over;
    u.uSunCol.value.setRGB(...sc).multiplyScalar(1 - over); u.uCloud.value = this.cloud; u.uOver.value = over;
    const day = smooth(-.12, .35, sun.y), dusk = smooth(-.2, -.02, sun.y) * (1 - smooth(.02, .3, sun.y));
    u.uGrey.value.setRGB(.62, .67, .74).multiplyScalar(lerp(.012, .95, Math.pow(day, 1.4)) * lerp(1, .82, over)); u.uGrey.value.r += dusk * .035; u.uGrey.value.g += dusk * .022; if (nightK > .5) u.uGrey.value.setRGB(.016, .0135, .0125).multiplyScalar(1);
    // haze colour from the same light: blue-grey away from the sun, warm towards it
    const fs = U.uFogSky.value.setRGB(.42, .56, .74).multiplyScalar(lerp(.0, .82, Math.pow(day, 1.2))), warm = new THREE.Color(...sc);
    fs.lerp(new THREE.Color(.36, .30, .34).multiplyScalar(.55), dusk * .75); fs.lerp(u.uGrey.value.clone().multiplyScalar(1.0), over); 
    U.uOverF.value = over; U.uGlow.value.setRGB(.0085, .0080, .0092).multiplyScalar(nightK); U.uFogSun.value.copy(fs).add(warm.multiplyScalar(.55 * (1 - over)));
    u.uGround.value.copy(fs).multiplyScalar(.30).add(new THREE.Color(...sc).multiply(new THREE.Color(1, .93, .82)).multiplyScalar(.27 * Math.max(0, sun.y) * (1 - over)));
    const old = this.r.getRenderTarget(); this.r.setRenderTarget(this.lut); this.r.render(this.lutScene, this.cam);
    const e = this.envScene.children[0].material.uniforms.uEnv, bake = (k, v) => { e.value = v; const t = this.pm.fromScene(this.envScene, 0, .1, 10); this[k]?.dispose(); this[k] = t; return t.texture; };
    this.scene.environment = bake('env', 1); const street = bake('envStreet', 2); for (const m of this.glossy) m.envMap = street; this.r.setRenderTarget(old);
    // moonlight takes over the same three lights at night
    const isMoon = sun.y < -.045, dir = isMoon ? moon : sun; U.uSunDir.value.copy(dir);
    const col = isMoon ? new THREE.Color(.55, .68, 1).multiplyScalar(.030 * smooth(-.045, -.12, sun.y) * (1 - over * .85)) : new THREE.Color(...sc).multiplyScalar(10.5 * (1 - over));
    for (const l of this.lights) { l.color.copy(col); l.intensity = 1; l.userData.at.set(1e9, 0, 0); }
    this.dir = dir; this.rain.material.uniforms.uSkyL.value.copy(fs).multiplyScalar(.9);
    this.exposure = lerp(lerp(1.4, 2.0, over), 7.5, nightK) * lerp(1, 1.7, dusk * (1 - nightK));
  }

  /** Keeps the cascades centred ahead of the camera, snapped to shadow texels so edges do not crawl. */
  follow(c, fwd, frame) {
    if (!this.dir) return; const z = this.dir, x = new THREE.Vector3(0, 1, 0).cross(z).normalize(), y = z.clone().cross(x);
    this.lights.forEach((l, i) => {
      const { s, n, at } = l.userData, t = c.clone().addScaledVector(fwd, s * [.62, .6, .35][i]), step = 2 * s / n, slack = [0, 0, 70][i];
      if (i === 1 && frame % 2 && at.x < 1e8 && at.distanceTo(t) < 12) return; if (slack && at.distanceTo(t) < slack) return;
      at.copy(t); const a = Math.round(t.dot(x) / step) * step, b = Math.round(t.dot(y) / step) * step, d = t.dot(z);
      l.target.position.set(0, 0, 0).addScaledVector(x, a).addScaledVector(y, b).addScaledVector(z, d); l.position.copy(l.target.position).addScaledVector(z, 550); l.target.updateMatrixWorld(); l.updateMatrixWorld(); l.shadow.needsUpdate = true;
    });
  }

  weather(rain, snow, vel) { const r = this.rain, k = Math.max(rain, snow); r.geometry.instanceCount = Math.floor((snow > rain ? .75 : 1) * k * 9000); r.visible = k > .01; r.material.uniforms.uSnowing.value = snow > rain ? 1 : 0; r.material.uniforms.uVel.value.copy(vel); }
}
