// HDR scene -> ambient occlusion, wet-road reflections, bloom, film tone, light grade.
import * as THREE from 'three';
import { U } from './common.js';

const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0., 1. ); }';
const COMMON = /* glsl */`varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 uPI, uP; uniform vec2 uPx; uniform float uT;
float ign( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( .06711056, .00583715 ) ) ) ); }
vec3 viewAt( vec2 uv ) { float z = texture2D( tDepth, uv ).r; vec4 p = uPI * vec4( vec3( uv, z ) * 2. - 1., 1. ); return p.xyz / p.w; }`;

export class Post {
  constructor(renderer) {
    this.r = renderer; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.scene = new THREE.Scene(); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const rt = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
    this.main = rt({ depthBuffer: true, samples: 4 }); this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.FloatType);
    this.ao = rt({ type: THREE.UnsignedByteType }); this.ao2 = rt({ type: THREE.UnsignedByteType }); this.ssr = rt(); this.ssr2 = rt(); this.bloom = rt({ generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.n = 0; this.k = 1; this.eye = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter }));
    const u = this.u = { tDepth: { value: this.main.depthTexture }, tColor: { value: this.main.texture }, uPI: { value: new THREE.Matrix4() }, uP: { value: new THREE.Matrix4() }, uV: { value: new THREE.Matrix4() }, uVI: { value: new THREE.Matrix4() }, uPx: { value: new THREE.Vector2() }, uT: { value: 0 }, tA: { value: null }, uDir: { value: new THREE.Vector2() }, tEnv: { value: null },
      tAO: { value: this.ao.texture }, tSSR: { value: this.ssr.texture }, tBloom: { value: this.bloom.texture }, uExp: { value: 1 }, uStill: { value: 0 }, tEye: { value: null }, uEyeT: { value: 1 }, uEyeK: { value: 1 }, uAO: { value: 1 }, uSSR: { value: 1 }, uFade: { value: 1 }, uFX: { value: 0 }, uSpeed: { value: 0 }, uFogSky: U.uFogSky, uFogSun: U.uFogSun, uSunDir: U.uSunDir, uWet: U.uWet, uNoise: U.uNoise, uTime: U.uTime, uNight: U.uNight, uInk: U.uInk };
    const m = (f, extra = {}) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: f, depthTest: false, depthWrite: false, ...extra });
    this.mAO = m(COMMON + /* glsl */`
      // half-resolution pixels sit on the seam between depth texels: always take the same side, and the position that goes with it
      vec3 at( vec2 uv ) { vec2 z = vec2( textureSize( tDepth, 0 ) ), q = clamp( floor( uv * z + .25 ), vec2( 0. ), z - 1. ); vec4 v = uPI * vec4( ( q + .5 ) / z * 2. - 1., texelFetch( tDepth, ivec2( q ), 0 ).r * 2. - 1., 1. ); return v.xyz / v.w; }
      void main() {
        float d0 = texture2D( tDepth, vUv ).r; if ( d0 >= 1. ) { gl_FragColor = vec4( 1. ); return; }
        vec3 p = at( vUv ), px = at( vUv + vec2( uPx.x, 0. ) ), mx = at( vUv - vec2( uPx.x, 0. ) ), py = at( vUv + vec2( 0., uPx.y ) ), my = at( vUv - vec2( 0., uPx.y ) );
        vec3 dx = abs( px.z - p.z ) < abs( mx.z - p.z ) ? px - p : p - mx, dy = abs( py.z - p.z ) < abs( my.z - p.z ) ? py - p : p - my, n = normalize( cross( dx, dy ) );
        float R = 1.6, s = R * uP[ 1 ][ 1 ] * .5 / - p.z, occ = 0., a0 = ign( gl_FragCoord.xy ) * 6.2831853, j = fract( ign( gl_FragCoord.yx + 7. ) + .5 ); s = min( s, .22 );
        for ( int i = 0; i < 14; i ++ ) { float r = ( float( i ) + j ) / 14.; float a = a0 + float( i ) * 2.39996; vec2 o = vec2( cos( a ) * uPx.x / uPx.y, sin( a ) ) * r * s; vec2 u = vUv + o; if ( u != clamp( u, 0., 1. ) ) { u = vUv - o; if ( u != clamp( u, 0., 1. ) ) continue; }      // nothing is known beyond the picture's edge: look the other way
          vec3 v = at( u ) - p; float l = dot( v, v ); occ += max( 0., dot( v, n ) - .02 - .002 * - p.z ) / ( l + .02 ) * smoothstep( R * R * 1.5, 0., l ) * r; }
        float ao = max( 0., 1. - occ * 2.6 / 14. * 1.9 ); gl_FragColor = vec4( mix( ao, 1., smoothstep( 80., 160., - p.z ) ), 0., 0., 1. );
      }`);
    this.mBlur = m(COMMON + /* glsl */`uniform sampler2D tA; uniform vec2 uDir;
      void main() { float z = viewAt( vUv ).z, w = 0.; vec4 c = vec4( 0. ); for ( int i = - 3; i <= 3; i ++ ) { vec2 q = vUv + uDir * float( i ); float k = exp( - float( i * i ) * .14 ) * exp( - abs( viewAt( q ).z - z ) * 6. / max( 1., - z * .15 ) ); c += texture2D( tA, q ) * k; w += k; } gl_FragColor = c / w; }`);
    this.mSSR = m(COMMON + /* glsl */`uniform sampler2D tColor, uNoise; uniform mat4 uV, uVI; uniform vec3 uFogSky, uFogSun, uSunDir; uniform float uTime;
      void main() {
        float refl = 1. - texture2D( tColor, vUv ).a; float d0 = texture2D( tDepth, vUv ).r; if ( refl < .004 || d0 >= 1. ) { gl_FragColor = vec4( 0. ); return; }
        vec3 p = viewAt( vUv ), w = ( uVI * vec4( p, 1. ) ).xyz; vec2 rn = texture2D( uNoise, w.xz * .11 ).rg - .5, r2 = texture2D( uNoise, w.xz * .047 + .3 ).rg - .5;
        vec3 n = normalize( ( uV * vec4( normalize( vec3( ( rn.x + r2.x ) * .035, 1., ( rn.y - r2.x ) * .035 ) ), 0. ) ).xyz ), r = reflect( normalize( p ), n );
        float t = .15 + .25 * ign( gl_FragCoord.xy ), st = .22; vec3 hit = vec3( 0. ); float ok = 0.;
        for ( int i = 0; i < 44; i ++ ) {
          vec3 q = p + r * t; if ( q.z > - .1 ) break; vec4 c = uP * vec4( q, 1. ); vec2 uv = c.xy / c.w * .5 + .5; if ( uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1. ) break;
          float z = viewAt( uv ).z, dz = z - q.z;
          if ( dz > 0. && dz < st * 1.6 + .25 ) { float a = t - st, b = t; for ( int k = 0; k < 5; k ++ ) { float m = ( a + b ) * .5; vec3 e = p + r * m; vec4 f = uP * vec4( e, 1. ); uv = f.xy / f.w * .5 + .5; if ( viewAt( uv ).z > e.z ) b = m; else a = m; } hit = min( texture2D( tColor, uv ).rgb, vec3( 24. ) ); vec2 e = smoothstep( vec2( 0. ), vec2( .08 ), min( uv, 1. - uv ) ); ok = e.x * e.y; break; }
          st *= 1.115; t += st;
        }
        vec3 wr = ( uVI * vec4( r, 0. ) ).xyz; vec3 sky = mix( uFogSky, uFogSun, pow( max( dot( wr, uSunDir ), 0. ), 8. ) ) * mix( 1., .75, wr.y ) * .8;
        gl_FragColor = vec4( mix( sky, hit, ok ) * refl, 1. );
      }`);
    this.mDown = m(`varying vec2 vUv; uniform sampler2D tA; uniform vec2 uPx; uniform float uT;
      vec3 s( float x, float y ) { return min( texture2D( tA, vUv + vec2( x, y ) * uPx ).rgb, vec3( 60. ) ); }
      void main() { vec3 a = s( -1., -1. ) + s( 1., -1. ) + s( -1., 1. ) + s( 1., 1. ), b = s( -2., 0. ) + s( 2., 0. ) + s( 0., -2. ) + s( 0., 2. ), c = s( 0., 0. ); vec3 o = a * .15 + b * .06 + c * .16; float l = max( o.r, max( o.g, o.b ) ); o *= 1. / ( 1. + l * .06 ); gl_FragColor = vec4( o, 1. ); }`);
    // eyes adapt: lift dark lanes, tame bright squares, but keep night dark. Lower half weighted: the road matters more than the sky. Stays on the graphics chip, reading it back would stall
    this.mEye = m(`varying vec2 vUv; uniform sampler2D tBloom, tEye; uniform float uEyeT, uEyeK; void main() { float s = 0., w = 0.; for ( int y = 0; y < 12; y ++ ) for ( int x = 0; x < 16; x ++ ) { float k = ( y < 8 ? 1. : .4 ) * ( x > 1 && x < 14 ? 1. : .6 ); s += log( dot( min( textureLod( tBloom, ( vec2( x, y ) + .5 ) / vec2( 16., 12. ), 4. ).rgb, vec3( 6. ) ), vec3( .2126, .7152, .0722 ) ) + 1e-4 ) * k; w += k; }
      float e = clamp( sqrt( uEyeT / exp( s / w ) ), .72, 1.75 ), p = texelFetch( tEye, ivec2( 0 ), 0 ).r; gl_FragColor = vec4( p > .1 ? mix( p, e, uEyeK ) : e ); }`);
    this.mOut = m(/* glsl */`varying vec2 vUv; uniform sampler2D tColor, tAO, tSSR, tBloom, tDepth, tEye; uniform float uExp, uAO, uSSR, uFade, uTime, uSpeed, uNight, uFX, uStill; uniform vec2 uPx; uniform vec4 uInk; uniform mat4 uPI, uVI;
      // the world as a comic: flat tones, dots in the shade, ink along every edge. 1 / depth is linear across a flat wall, so its second difference is only there where something bends or ends
      float inv( vec2 q ) { vec4 p = uPI * vec4( 0., 0., texture2D( tDepth, q ).r * 2. - 1., 1. ); return - p.w / p.z; }
      float lum( vec2 q ) { vec3 e = texture2D( tColor, q ).rgb; return log( dot( e, vec3( .3, .6, .1 ) ) * uExp + .02 ); }
      vec3 drawn( vec3 c ) {
        float z = texture2D( tDepth, vUv ).r; vec4 p = uPI * vec4( vec3( vUv, z ) * 2. - 1., 1. ); float d = z >= 1. ? 4000. : distance( ( uVI * vec4( p.xyz / p.w, 1. ) ).xyz, uInk.xyz ), k = smoothstep( uInk.w, uInk.w - .6 - uInk.w * .02, d ), rim = smoothstep( .5 + uInk.w * .03, 0., abs( d - uInk.w ) ); if ( k + rim < .001 ) return c;
        vec2 h = uPx * max( 1., .00135 / uPx.y ); float i0 = inv( vUv ), e = ( abs( inv( vUv + vec2( h.x, 0. ) ) + inv( vUv - vec2( h.x, 0. ) ) - 2. * i0 ) + abs( inv( vUv + vec2( 0., h.y ) ) + inv( vUv - vec2( 0., h.y ) ) - 2. * i0 ) ) / i0;
        float g = abs( lum( vUv + vec2( h.x, 0. ) ) - lum( vUv - vec2( h.x, 0. ) ) ) + abs( lum( vUv + vec2( 0., h.y ) ) - lum( vUv - vec2( 0., h.y ) ) ), line = max( smoothstep( .010, .045, e ) * ( z >= 1. ? 0. : 1. ), smoothstep( .75, 1.5, g ) * .85 );
        float L = dot( c, vec3( .3, .6, .1 ) ), q = floor( L * 4.5 + .55 ) / 4.5; vec3 a = c / max( L, .03 ) * mix( L, q, .85 ); a = mix( vec3( dot( a, vec3( .3, .6, .1 ) ) ), a, 1.75 ) * 1.12 + .03;
        float s = max( 4.5, .0070 / uPx.y ); vec2 f = fract( mat2( .7071, .7071, - .7071, .7071 ) * gl_FragCoord.xy / s ) - .5; float t = z >= 1. ? .16 + .42 * vUv.y : clamp( .92 - L * 1.55, 0., .80 ), dt = smoothstep( .07, - .07, length( f ) - sqrt( t ) * .56 );
        a = z >= 1. ? mix( vec3( .97, .95, .86 ), a * vec3( .72, .92, 1.08 ), .35 + .65 * dt ) : a * ( 1. - .48 * dt * step( .06, t ) ); a = mix( a * vec3( 1., .985, .93 ), vec3( .030, .026, .040 ), line );
        return mix( mix( c, a, k ), vec3( .02, .018, .03 ), rim * .92 );
      }
      // the glow: all sizes of blur are the mip levels of one picture, read smoothly (cubic B-spline in four taps)
      vec3 glow( float l ) { vec2 z = vec2( textureSize( tBloom, int( l ) ) ), p = vUv * z - .5, f = fract( p ), e = 1. - f; p += .5 - f; vec2 a = e * e * e / 6., b = ( 4. - 6. * f * f + 3. * f * f * f ) / 6., d = f * f * f / 6., g = a + b, h = 1. - g; vec4 q = vec4( p - 1. + b / g, p + 1. + d / h ) / z.xyxy;
        return ( textureLod( tBloom, q.xy, l ).rgb * g.x + textureLod( tBloom, q.zy, l ).rgb * h.x ) * g.y + ( textureLod( tBloom, q.xw, l ).rgb * g.x + textureLod( tBloom, q.zw, l ).rgb * h.x ) * h.y; }
      float hash( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
      vec3 agx( vec3 c ) {
        c = mat3( .842479062253094, .0423282422610123, .0423756549057051, .0784335999999992, .878468636469772, .0784336, .0792237451477643, .0791661274605434, .879142973793104 ) * c;
        c = clamp( ( log2( max( c, 1e-10 ) ) + 12.47393 ) / 16.5, 0., 1. ); vec3 x2 = c * c, x4 = x2 * x2;
        c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + .4298 * x2 + .1191 * c - .00232;
        c = pow( max( c, 0. ), vec3( 1.38 ) ); float l = dot( c, vec3( .2126, .7152, .0722 ) ); c = l + ( c - l ) * 1.34;                  // punchier look
        return mat3( 1.19687900512017, -.0528968517574562, -.0529716355144438, -.0980208811401368, 1.15190312990417, -.0980434501171241, -.0990297440797205, -.0989611768448433, 1.15107367264116 ) * c;
      }
      void main() {
        vec4 s = texture2D( tColor, vUv ); vec3 c = s.rgb;
        // without multisampling: blend along edges (FXAA), judged in display-like brightness so that lamps do not smear
        if ( uFX > .5 ) {
          vec3 k = vec3( .3, .6, .1 ) * uExp * 1.4; vec2 h = uPx * .5; vec3 A = texture2D( tColor, vUv - h ).rgb, B = texture2D( tColor, vUv + vec2( h.x, - h.y ) ).rgb, C = texture2D( tColor, vUv + vec2( - h.x, h.y ) ).rgb, D = texture2D( tColor, vUv + h ).rgb;
          vec4 L = vec4( dot( A, k ), dot( B, k ), dot( C, k ), dot( D, k ) ); L = sqrt( L / ( 1. + L ) ); float m = dot( c, k ); m = sqrt( m / ( 1. + m ) ); float lo = min( m, min( min( L.x, L.y ), min( L.z, L.w ) ) ), hi = max( m, max( max( L.x, L.y ), max( L.z, L.w ) ) );
          if ( hi - lo > max( .03, hi * .10 ) ) {
            vec2 d = vec2( L.z + L.w - L.x - L.y, L.x + L.z - L.y - L.w ); d *= 1. / ( min( abs( d.x ), abs( d.y ) ) + max( ( L.x + L.y + L.z + L.w ) * .03, .008 ) ); d = clamp( d, - 8., 8. ) * uPx;
            vec3 w1 = vec3( 0. ), w2; float n = 0.; for ( int i = 0; i < 2; i ++ ) { vec3 q = texture2D( tColor, vUv + d * ( float( i ) / 3. - 1. / 6. ) ).rgb; float w = 1. / ( 1. + dot( q, k ) ); w1 += q * w; n += w; }
            w2 = w1; float n2 = n; for ( int i = 0; i < 2; i ++ ) { vec3 q = texture2D( tColor, vUv + d * ( float( i ) - .5 ) ).rgb; float w = 1. / ( 1. + dot( q, k ) ); w2 += q * w; n2 += w; } w1 /= n; w2 /= n2;
            float l2 = dot( w2, k ); l2 = sqrt( l2 / ( 1. + l2 ) ); c = l2 < lo || l2 > hi ? w1 : w2; }
        }
        vec3 nb = texture2D( tColor, vUv + vec2( uPx.x, 0. ) ).rgb + texture2D( tColor, vUv - vec2( uPx.x, 0. ) ).rgb + texture2D( tColor, vUv + vec2( 0., uPx.y ) ).rgb + texture2D( tColor, vUv - vec2( 0., uPx.y ) ).rgb;
        vec3 sharp = c + ( c - nb * .25 ) * mix( .35, .12, uFX ); c = clamp( sharp, c * .7, c * 1.3 );
        float ao = mix( 1., texture2D( tAO, vUv ).r, uAO ), E = uExp * texelFetch( tEye, ivec2( 0 ), 0 ).r, l = dot( c, vec3( .3, .6, .1 ) ) * E; c *= mix( ao, 1., smoothstep( .8, 3., l ) * .7 );
        c += texture2D( tSSR, vUv ).rgb * uSSR;
        c = mix( c, ( textureLod( tBloom, vUv, 0. ).rgb + glow( 1. ) + glow( 2. ) + glow( 3. ) + glow( 4. ) + glow( 5. ) ) / 6., mix( .06, .20, uNight ) );
        c = agx( max( c, 0. ) * E ); vec2 q = vUv - .5; c *= 1. - dot( q, q ) * ( .42 + .7 * uStill ); if ( uStill > 0. ) { float g = dot( c, vec3( .3, .6, .1 ) ), w = smoothstep( .10, .32, c.r - c.b ); c = mix( c, mix( g * vec3( .90, .98, 1.08 ), c, .25 + .6 * w ), uStill * .85 ); }      // time stands still: only brass and lamplight keep their colour
        if ( uInk.w > 0. ) c = drawn( clamp( c, 0., 1. ) );
        c += ( hash( gl_FragCoord.xy + fract( uTime ) * 60. ) - .5 ) * .014;
        c = clamp( c, 0., 1. ); c = pow( c, vec3( 2.2 ) ); c = mix( c * 12.92, 1.055 * pow( c, vec3( 1. / 2.4 ) ) - .055, step( .0031308, c ) );
        gl_FragColor = vec4( c * uFade, 1. );
      }`);
  }

  size(w, h) {
    this.w = w; this.h = h; this.main.setSize(w, h); const a = w >> 1, b = h >> 1; for (const t of [this.ao, this.ao2, this.ssr, this.ssr2]) t.setSize(a, b);
    this.bloom.setSize(a, b);
  }

  pass(mat, target, px) { this.quad.material = mat; if (px) this.u.uPx.value.set(1 / px[0], 1 / px[1]); this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }

  /** high: metres above the street. From up there nobody sees contact shadows. */
  render(scene, camera, exposure, q, eyeTarget, eyeRate, high = 0) {
    const r = this.r, u = this.u, w = this.w, h = this.h, ao = q.ao ? Math.min(1, Math.max(0, (30 - high) / 14)) : 0, wet = q.ssr && U.uWet.value > .05; this.main.resolveDepthBuffer = !!(ao || wet || U.uInk.value.w > 0); if (this.main.samples !== q.msaa) { this.main.samples = q.msaa; this.main.dispose(); } u.uFX.value = q.msaa ? 0 : 1; r.setRenderTarget(this.main); r.render(scene, camera);
    u.uPI.value.copy(camera.projectionMatrixInverse); u.uP.value.copy(camera.projectionMatrix); u.uV.value.copy(camera.matrixWorldInverse); u.uVI.value.copy(camera.matrixWorld); u.uExp.value = exposure; u.uEyeT.value = eyeTarget / exposure; 
    u.uAO.value = ao * (1 - .65 * (this.inside || 0)); const half = [w >> 1, h >> 1];
    if (ao) { this.pass(this.mAO, this.ao2, half); u.tA.value = this.ao2.texture; u.uDir.value.set(1 / half[0], 0); this.pass(this.mBlur, this.ao); u.tA.value = this.ao.texture; u.uDir.value.set(0, 1 / half[1]); this.pass(this.mBlur, this.ao2); u.tAO.value = this.ao2.texture; }
    u.uSSR.value = wet ? 1 : 0;
    if (wet) { this.pass(this.mSSR, this.ssr2, half); u.tA.value = this.ssr2.texture; u.uDir.value.set(0, 1.1 / half[1]); this.pass(this.mBlur, this.ssr); u.tSSR.value = this.ssr.texture; }
    u.tA.value = this.main.texture; this.pass(this.mDown, this.bloom, [w, h]);
    this.k *= 1 - eyeRate; if (eyeRate > .9 || this.n++ % 4 === 0) { u.uEyeK.value = 1 - this.k; this.k = 1; u.tEye.value = this.eye[0].texture; this.pass(this.mEye, this.eye[1]); this.eye.reverse(); u.tEye.value = this.eye[0].texture; }      // eyes are slow, every fourth frame will do
    this.pass(this.mOut, null, [w, h]);
  }
}
