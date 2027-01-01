// Loads the baked city and draws ground, facades and roofs with three purpose-built shaders.
import * as THREE from 'three';
import { U, GLSL, bent, patch, get, gz, HALF, X0, CELL, GW, GH, noiseTexture } from './common.js';

const A = 'assets/';

// Layers go from the decoder straight to the GPU, one by one: no copies of the pixels stay in memory.
async function textureArray(prefix, n, srgb, size, aniso, renderer) {
  const t = new THREE.DataArrayTexture(null, size, size, n), gl = renderer.getContext(); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(aniso, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; renderer.initTexture(t);
  const put = async i => {
    const im = await createImageBitmap(await (await get(`${A}${prefix}${String(i).padStart(2, '0')}.webp`)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'flipY' });
    renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, renderer.properties.get(t).__webglTexture); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, im); im.close();
  };
  for (let i = 0; i < n; i += 4) await Promise.all([0, 1, 2, 3].map(k => i + k < n && put(i + k)));
  renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, renderer.properties.get(t).__webglTexture); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); renderer.state.reset(); return t;
}
const mapTexture = async (url, srgb = false) => {
  const im = await createImageBitmap(await (await get(url)).blob(), { imageOrientation: 'none', colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const t = new THREE.Texture(im); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; t.onUpdate = () => { im.close(); t.onUpdate = null; }; return t;
};

const TEX = /* glsl */`
uniform highp sampler2DArray tC, tN; uniform vec4 uLay[ 16 ];      // xyz = mean colour, w = 1 / size in metres
vec3 texC( float l, vec2 p ) { return texture( tC, vec3( p * uLay[ int( l ) ].w, l ) ).rgb; }
vec3 texN( float l, vec2 p ) { vec3 n = texture( tN, vec3( p * uLay[ int( l ) ].w, l ) ).rgb; return vec3( n.xy * 2.0 - 1.0, n.z ); }
vec3 mean( float l ) { return uLay[ int( l ) ].rgb; }
`;

/** Splits packed vertices into one attribute per field; every array is dropped once the GPU has it. */
export const once = a => a.onUpload(function () { this.array = null; });
export function columns(buf, stride) {
  const count = buf.byteLength / stride, col = (T, size) => { const src = new T(buf), st = stride / size; return (n, off, norm) => { const a = new T(count * n); for (let i = 0, k = 0, o = off; i < count; i++, o += st) for (let c = 0; c < n; c++) a[k++] = src[o + c]; return once(new THREE.BufferAttribute(a, n, norm)); }; };
  return { f: col(Float32Array, 4), b: col(Uint8Array, 1), i: col(Int8Array, 1) };
}

// crushed stone of the railway; the single stones fade out where they get smaller than a pixel. xy = tilt of the surface
const BALLAST = `vec3 ballast( vec2 q, out vec2 tilt ) { float k = smoothstep( 1.1, .3, max( fwidth( q.x ), fwidth( q.y ) ) * 17. ), a = noise( q * 17. ), b = noise( q * 17. + 37. ), d = noise( q * 41. ); tilt = vec2( a - .5, b - .5 ) * 1.1 * k;
  return mix( vec3( .150, .130, .110 ), vec3( .215, .200, .182 ), fbm( q * .11 ) ) * mix( 1., .42 + .85 * a * b + .75 * d, k ) * mix( .86, 1.1, noise( q * 1.7 ) ); }`;

function groundMaterial() {
  return patch(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), 'ground', {
    vHead: 'attribute vec4 aData; flat varying vec3 vLayer; varying float vUnder;',
    vNormal: 'vec3 objectNormal = vec3( 0., 1., 0. );',
    vMain: 'vLayer = vec3( floor( aData.x * 255.0 + .5 ), aData.y * 1.5707963, aData.z ); vUnder = aData.w;',
    fHead: `flat varying vec3 vLayer; varying float vUnder;\n${TEX}
      uniform sampler2D uHgt; float hgt( vec2 p ) { return texture2D( uHgt, ( vec2( p.x - ${X0.toFixed(1)}, ${HALF}.0 - p.y ) / ${CELL}.0 + 0.5 ) / vec2( ${GW}.0, ${GH}.0 ) ).r; }
      vec3 gN = vec3( 0., 0., 1. ); float gRough = .9;
${BALLAST}`,
    color: /* glsl */`
      float layer = vLayer.x, ca = cos( vLayer.y ), sa = sin( vLayer.y );
      mat2 rot = mat2( ca, sa, - sa, ca );              // paving follows the street
      vec2 gp = vec2( vW.x, - vW.z ), p = gp * rot;
      float big = fbm( gp * .06 ), mid = fbm( gp * .35 + 31.0 ), fine = noise( gp * 2.3 );
      bool isPaint = layer > 15.5 && layer < 16.5, water = layer > 16.5 && layer < 17.5, gravel = layer > 17.5, road = layer < 1.5 || isPaint || layer == 3.0;
      float tl = isPaint || water ? 0.0 : gravel ? 1.0 : layer;
      vec3 c, n;
      if ( layer == 6.0 || layer == 7.0 ) {
        float g = layer == 6.0 ? smoothstep( .12, .34, mid ) : smoothstep( .42, .56, mid * .6 + big * .4 );    // lawn, or half-green yard
        vec3 a = mix( texC( 6.0, gp ), texC( 6.0, gp.yx * .37 + 3.1 ), .45 ), s = mix( texC( 7.0, gp ), texC( 7.0, gp.yx * .43 ), .4 );
        a = pow( a / mean( 6.0 ), vec3( 1.25 ) ) * mix( vec3( .060, .105, .022 ), vec3( .115, .135, .040 ), big );
        c = mix( s * vec3( .62, .60, .56 ), a, g ); n = mix( texN( 7.0, gp ), texN( 6.0, gp ), g ); n.z = .95;
      } else if ( gravel ) { vec2 t; c = ballast( gp, t ); n = vec3( t, .95 ); }
      else {
        c = texC( tl, p ); n = texN( tl, p );
        if ( tl < 1.5 ) {
          c = mix( c, texC( tl, p.yx * .41 + 5.3 ), .4 );
          float l = tl < .5 ? 1.55 : .72; c *= l * mix( .82, 1.22, big ) * mix( .93, 1.07, fine );
          vec2 cell = floor( p / vec2( 9.0, 3.4 ) ), q = fract( p / vec2( 9.0, 3.4 ) ); float h = hash( cell );      // repaired trenches
          vec2 sz = vec2( .2 + .6 * hash( cell + 3. ), .25 + .4 * hash( cell + 9. ) ), e = smoothstep( sz + .012, sz, abs( q - .5 ) * 2.0 );
          if ( h > .8 ) { c *= mix( 1.0, .74 + .3 * hash( cell + 5. ), e.x * e.y ); c *= 1.0 - .35 * ( e.x * e.y * ( 1. - e.x * e.y ) * 4. ); }
          float crack = abs( noise( gp * .9 ) - .5 ); c *= mix( 1.0, .72, smoothstep( .012, .0, crack ) * step( .55, big ) );
        } else if ( tl == 2.0 ) c = c / mean( 2.0 ) * vec3( .235, .228, .215 ) * mix( .8, 1.12, big );
        else if ( tl == 5.0 ) c = c / mean( 5.0 ) * vec3( .215, .200, .178 ) * mix( .8, 1.15, big );
        else if ( tl == 4.0 ) c = c / mean( 4.0 ) * vec3( .175, .168, .160 ) * mix( .75, 1.2, big );
        else if ( tl == 3.0 ) c *= 1.7 * mix( .8, 1.15, big );
        // dirt, gum and rain streaks
        c *= mix( 1.0, .8, smoothstep( .5, .75, mid ) ); if ( ! road ) c *= 1.0 - .22 * step( .93, hash( floor( gp * 4.0 ) ) ) * smoothstep( .3, .1, length( fract( gp * 4.0 ) - .5 ) );
        if ( isPaint ) { float wear = smoothstep( .25, .5, mid * .7 + fine * .4 ); c = mix( c, vec3( .72, .72, .69 ), .35 + .6 * wear ); n.xy *= .5; n.z = .6; }
      }
      if ( water ) { c = vec3( .012, .022, .020 ); n = vec3( ( noise( gp * 1.3 + uTime * .22 ) - noise( gp * 1.1 - uTime * .2 + 9. ) ) * .12, ( noise( gp * 1.2 + 40. - uTime * .2 ) - noise( gp * 1.4 + uTime * .24 ) ) * .12, .04 ); }
      // wet film, puddles in the dips, rain rings
      bool soft_ = layer == 6.0 || layer == 7.0;
      float dip = fbm( gp * .13 + 11.0 ) * .75 + mid * .25, puddle = water ? 1.0 : smoothstep( .60 - .16 * uWet, .66, dip + ( road ? .02 : 0.0 ) ) * smoothstep( .35, .9, uWet ) * ( soft_ ? .25 : 1.0 );
      float wet = uWet * ( soft_ ? .5 : 1.0 );
      c *= mix( 1.0, soft_ ? .7 : .5, wet ); c = mix( c, c * .7, puddle );
      gRough = mix( n.z, min( n.z, .30 + .12 * fine ), wet ); gRough = mix( gRough, .035, puddle );
      vec2 nn = n.xy * ( tl == 3.0 || tl == 4.0 ? 1.0 : .8 ) * ( 1.0 - puddle * .97 );
      if ( uRain > .01 && ( puddle > .02 || wet > .5 ) ) { float nearRain = 1.0 - smoothstep( 14.0, 34.0, length( vW - cameraPosition ) ); vec2 rg; ripples( gp, rg ); nn += rg * uRain * nearRain * ( .06 + .16 * puddle ); }
      // snow settles last on traffic lanes
      float sn = uSnow * ( road ? .62 : 1.0 ); gSnow = smoothstep( 1.0 - sn * 1.12, 1.18 - sn * 1.02, mid * .5 + big * .3 + fine * .2 + ( road ? 0. : .12 ) ) * step( .01, uSnow );
      if ( water ) gSnow = 0.0;
      vec3 snowC = vec3( .80, .83, .88 ) * ( .92 + .1 * fine ); c = mix( c, road ? mix( snowC, vec3( .42, .42, .43 ), .45 * mid + .1 ) : snowC, gSnow ); gRough = mix( gRough, .85, gSnow ); nn = mix( nn, ( vec2( noise( gp * 1.7 ), noise( gp * 1.7 + 50. ) ) - .5 ) * .13, gSnow );
      puddle *= 1.0 - gSnow; wet *= 1.0 - gSnow;
      gN = vec3( nn * rot * 1.0, 1.0 ); if ( ! ( tl < 6.0 ) || isPaint || water ) gN.xy = nn;
      gN.xy = tl < 6.0 && ! water ? vec2( nn.x * ca - nn.y * sa, nn.x * sa + nn.y * ca ) : nn;
      float facing = clamp( dot( normalize( cameraPosition - vW ), vec3( 0., 1., 0. ) ), 0.0, 1.0 );
      gRefl = clamp( max( puddle, wet * .30 * ( road ? 1.0 : .7 ) ), 0.0, 1.0 ) * ( .03 + .97 * pow( 1.0 - facing, 5.0 ) );
      diffuseColor.rgb = c * ( 1. - .66 * vUnder );`,      // in the shade of a bridge
    rough: 'roughnessFactor = gRough;',
    normal: `vec2 hp = vW.xz; vec3 up = normalize( vec3( hgt( hp - vec2( 4., 0. ) ) - hgt( hp + vec2( 4., 0. ) ), 8.0, hgt( hp - vec2( 0., 4. ) ) - hgt( hp + vec2( 0., 4. ) ) ) );   // per pixel: no creases along triangle edges
      if ( vLayer.z > .5 ) up = vec3( 0., 1., 0. ); vec3 wn = normalize( up + vec3( gN.x, 0.0, - gN.y ) ); normal = normalize( ( viewMatrix * vec4( wn, 0.0 ) ).xyz );`,
  }, {});
}

function wallMaterial(modules, tFC, tFM) {
  const N = modules.length;
  return patch(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), 'wall', {
    vHead: 'attribute vec4 aA, aB, aC; attribute vec2 aUv; flat varying vec4 vA, vB, vC; varying vec2 vM; varying vec3 vN0;',
    vMain: 'vA = floor( aA * 255.0 + .5 ); vB = aB; vC = floor( aC * 255.0 + .5 ); vM = aUv; vN0 = normal;',
    fHead: `flat varying vec4 vA, vB, vC; varying vec2 vM; varying vec3 vN0;\n${TEX}
      uniform highp sampler2DArray tFC, tFM; uniform vec4 uRect[ ${N} ]; uniform float uDepth[ ${N} ];
      vec3 gN = vec3( 0., 0., 1. ); float gRough = .9; vec3 gWN = vec3( 0. );
      float bit( float f, float b ) { return mod( floor( f / b ), 2.0 ); }
      // a furnished-looking room behind the glass
      vec3 room( vec2 p, vec2 cell, vec3 v, float h, float lit, vec3 lamp ) {
        vec3 size = vec3( cell, 3.2 + h * 1.5 ), o = vec3( p, 0.0 ), d = - v; vec3 inv = 1.0 / ( abs( d ) + 1e-4 ) * sign( d + 1e-6 );
        vec3 q = max( - o * inv, ( vec3( size.xy, - size.z ) - o ) * inv ); float t = min( q.x, min( q.y, q.z ) ); vec3 e = o + d * t;
        vec3 wall = mix( vec3( .52, .46, .38 ), vec3( .40, .44, .46 ), fract( h * 7.3 ) );
        float back = step( q.z, min( q.x, q.y ) ); vec3 c = wall;
        if ( q.y < min( q.x, q.z ) ) c = e.y < .5 ? vec3( .22, .15, .10 ) : vec3( .62 );
        vec2 f = e.xy / size.xy;
        if ( back > .5 ) { vec2 k = abs( f - vec2( .3 + .4 * fract( h * 3.7 ), .55 ) ); if ( max( k.x * 1.2, k.y * 1.4 ) < .15 ) c = mix( vec3( .5, .25, .15 ), vec3( .15, .3, .4 ), fract( h * 13.1 ) ); if ( f.y < .32 && f.x > .15 * h && f.x < .4 + .5 * h ) c = vec3( .20, .14, .11 ); }
        float l = 1.2 / ( .5 + dot( e - vec3( size.x * .5, size.y * .93, - size.z * .5 ), e - vec3( size.x * .5, size.y * .93, - size.z * .5 ) ) * .35 );
        return c * ( lit * lamp * l + .016 * exp( e.z * .5 ) * ( 1.0 - uNight ) * 4.0 );
      }`,
    color: /* glsl */`
      float bw = vC.x / 50.0, fh = vC.y / 50.0, gf = vC.z / 50.0, flags = vC.w, style = vA.x, seed = vA.y / 255.0, nf = floor( vB.a * 255.0 + .5 );
      bool blank = bit( flags, 1. ) > .5, street = bit( flags, 2. ) > .5, brick = bit( flags, 4. ) > .5, church = bit( flags, 8. ) > .5, dormer = bit( flags, 16. ) > .5;
      vec3 N = normalize( vN0 ), T = normalize( vec3( N.z, 0., - N.x ) ), B = vec3( 0., 1., 0. ), V = normalize( cameraPosition - vW );
      vec3 Vt = vec3( dot( V, T ), V.y, max( .08, dot( V, N ) ) ); vec3 St = vec3( dot( uSunDir, T ), uSunDir.y, dot( uSunDir, N ) );
      vec2 m = vM; float fl, ch, y0; if ( m.y < gf ) { fl = 0.0; ch = gf; y0 = 0.0; } else { fl = 1.0 + floor( ( m.y - gf ) / fh ); ch = fh; y0 = gf + ( fl - 1.0 ) * fh; }
      vec2 cell = vec2( bw, ch ), id = vec2( floor( m.x / bw ), fl ), uv = ( m - vec2( id.x * bw, y0 ) ) / cell;
      float rnd1 = hash( id + seed * 91.7 + style ), L = style;
      if ( church ) { ch = 9.0; cell.y = ch; uv.y = ( m.y - 1.5 ) / ch; id.y = 1.; if ( uv.y < 0. || uv.y > 1. ) blank = true; }
      else if ( fl == 0.0 ) {
        bool door = id.x == vA.w;
        if ( vA.z == 1.0 ) L = door || ( vA.w > 254. && id.x == 0. ) ? 11.0 : seed < .3 ? 15.0 : 10.0;
        else if ( vA.z == 3.0 ) L = 14.0;
        else if ( door ) L = style == 1.0 || style == 2.0 || style == 3.0 ? 12.0 : 13.0;
      } else if ( fl >= nf ) blank = true;
      if ( m.y < 0.0 || dormer && fl == 0.0 ) blank = true;
      if ( dormer ) { fl = 2.0; uv = vec2( m.x / bw, ( m.y - gf ) / fh ); uv = ( uv - .5 ) * vec2( .66, .72 ) + vec2( .5, .54 ); cell /= vec2( .66, .72 ); id = vec2( 0. ); }
      // plaster, brick or ashlar
      float tl = brick ? 9.0 : church ? 10.0 : 8.0; vec2 tp = m + seed * 37.0;
      vec3 tint = pow( vB.rgb, vec3( 2.2 ) ), wn = texN( tl, tp );
      vec3 wall = texC( tl, tp ) / mean( tl ); wall = brick ? mix( wall, vec3( 1. ), .15 ) * tint * 1.05 : mix( vec3( 1. ), wall, church ? .8 : .55 ) * tint;
      float gr = fbm( m * .3 + seed * 50. );
      wall *= mix( .95, 1.04, gr );      // broad, faint unevenness: upright streaks looked like dirt on the lens
      wall *= mix( .72, 1.0, smoothstep( - .1, 1.1, m.y + gr * .6 ) );
      if ( m.y < .5 + .12 * seed && ! dormer && style != 5. ) wall = mix( wall * .62, vec3( .16, .16, .155 ), .5 );
      vec3 col = wall; gRough = mix( .92, wn.z, .5 ); vec2 nn = wn.xy * ( brick ? .9 : .5 ); float glass = 0.0; vec3 inner = vec3( 0.0 );
      float dist = length( cameraPosition - vW );
      if ( ! blank ) {
        vec4 R = uRect[ int( L ) ]; float dep = uDepth[ int( L ) ];
        vec2 dx = dFdx( m ) / cell, dy = dFdy( m ) / cell, u2 = uv; bool open_ = uv.x > R.x && uv.x < R.z && uv.y > R.y && uv.y < R.w, side = false; float shade = 1.0;
        float near = 1.0 - smoothstep( 90., 160., dist );
        if ( open_ && near > 0.0 && ! church ) {
          vec2 off = - Vt.xy / Vt.z * dep * near / cell; u2 = uv + off;
          vec2 lo = ( R.xy - uv ) / off, hi = ( R.zw - uv ) / off, tt = max( lo, hi ); float t = min( tt.x, tt.y );
          if ( t < 1.0 ) { side = true; col = wall * .95; nn = vec2( 0. ); gWN = tt.x < tt.y ? T * sign( Vt.x ) : B * sign( Vt.y ); gAO = mix( 1.0, .45, t ); if ( gWN.y < -.5 ) gAO *= .7; if ( L > 9.5 ) col = vec3( .12 ); }
          float dd = side ? dep * t : dep; vec2 at = uv + off * min( t, 1.0 );
          if ( St.z > .01 ) { vec2 s = at + St.xy / St.z * dd / cell; vec2 e = min( s - R.xy, R.zw - s ) * cell; shade = smoothstep( - .015, .015, min( e.x, e.y ) ); } else shade = 0.;
          gDirect = mix( 1.0, shade, near );
        }
        if ( ! side ) {
          u2 = clamp( u2, vec2( .002 ), vec2( .998 ) );
          vec4 fc = textureGrad( tFC, vec3( u2, L ), dx, dy ), fm = textureGrad( tFM, vec3( u2, L ), dx, dy );
          vec3 fcol = fc.rgb; if ( L == 12. || L == 13. ) fcol = mix( fcol, fcol.brg, step( .5, seed ) * .7 ) * mix( .7, 1.2, fract( seed * 5.3 ) );
          if ( brick && L == 1.0 ) fcol *= .9;
          col = mix( fcol, wall, smoothstep( .3, .7, fm.r ) ); glass = smoothstep( .35, .75, fm.g );
          float h1 = textureGrad( tFM, vec3( u2 + vec2( .004, 0. ), L ), dx, dy ).b, h2 = textureGrad( tFM, vec3( u2 + vec2( 0., .004 ), L ), dx, dy ).b;
          nn = mix( vec2( fm.b - h1, fm.b - h2 ) * 5.0, nn + vec2( fm.b - h1, fm.b - h2 ) * 5.0, fm.r ); gRough = mix( .55, gRough, fm.r );
          if ( open_ ) { vec2 e = min( u2 - R.xy, R.zw - u2 ) * cell; gAO = mix( .55, 1.0, smoothstep( 0., .35, min( e.x, min( e.y + .1, e.y ) ) ) ); }
          if ( glass > .01 ) {
            vec2 pm = ( u2 - vec2( 0. ) ) * cell; bool shop = L == 10. || L == 11. || L == 15.;
            float w = hash( id * 1.7 + seed * 61. ), w2 = hash( id * 2.9 + seed * 17. );
            float litp = shop ? mix( .85, .7, uNight ) : style == 5. || style == 4. && nf > 5. ? uLit * .55 : uLit;
            bool on = w < litp; vec3 lamp = shop ? mix( vec3( 1., .86, .66 ), vec3( .95, .97, 1. ), step( .6, seed ) ) : mix( vec3( 1., .62, .30 ), vec3( 1., .82, .60 ), w2 );
            float power = shop ? mix( .55, 1.25, uNight ) : ( .35 + .9 * w2 ) * mix( .25, 1., uNight );
            inner = near > 0. ? room( pm, cell, Vt, w2, on ? power : 0., lamp ) : ( on ? lamp * power * .22 : vec3( .004 ) );
            float cur = ( u2.x - R.x ) / ( R.z - R.x ), cy = ( u2.y - R.y ) / ( R.w - R.y );                // curtains and blinds
            if ( ! shop && style != 5. ) {
              float k = 0.; if ( w2 < .38 ) k = step( abs( cur - .5 ), .5 ) * step( .5 - .16 - .1 * w, abs( cur - .5 ) ); else if ( w2 < .6 ) k = step( 1. - ( .2 + .6 * fract( w * 7. ) ), cy ); else if ( w2 < .7 ) k = .85;
              vec3 cc = mix( vec3( .55, .52, .47 ), vec3( .42, .30, .24 ), step( .8, fract( w * 11. ) ) ) * ( .8 + .2 * sin( cur * 90. ) * step( w2, .38 ) );
              inner = mix( inner, cc * ( on ? lamp * power * .22 : vec3( 0. ) ) + cc * .16 * ( 1. - uNight ), k );
            }
            if ( L == 8. ) { inner = mix( vec3( .02, .03, .06 ), vec3( .35, .18, .08 ) * ( .6 + .6 * noise( pm * 5. ) ), uNight * .8 ); }
            col = mix( col, vec3( .012 ), glass ); gRough = mix( gRough, .05, glass ); nn = mix( nn, ( vec2( w, w2 ) - .5 ) * .035, glass );
          }
        }
      }
      gRough = mix( gRough, gRough * .55, uWet * ( 1. - glass ) * .5 ); col *= mix( 1.0, .78, uWet * ( 1.0 - glass ) );
      gN = vec3( nn, 1.0 ); diffuseColor.rgb = col; gEmit = inner * glass;`,
    rough: 'roughnessFactor = gRough;',
    normal: `vec3 WN = dot( gWN, gWN ) > .5 ? gWN : normalize( N + T * gN.x + B * gN.y ); normal = normalize( ( viewMatrix * vec4( WN, 0.0 ) ).xyz );`,
  }, { tFC: { value: tFC }, tFM: { value: tFM }, uRect: { value: modules.map(m => new THREE.Vector4(...m.rect)) }, uDepth: { value: modules.map(m => m.depth) } });
}

/** Roofs, trim, landmarks. aData = (layer, r, g, b); layers under 16 are photo textures, above are plain materials. */
export function solidMaterial(name = 'solid', opt = {}) {
  return patch(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, ...opt.mat }), name, {
    vHead: `${opt.kerb ? '' : 'attribute vec4 aData; attribute vec2 aUv;'} flat varying vec4 vD; varying vec2 vM;`,
    vMain: opt.kerb ? 'vD = vec4( 14.0, .66, .65, .63 ); vM = abs( normal.y ) > .5 ? position.xz : vec2( position.x + position.z, position.y );' : 'vD = vec4( floor( aData.x * 255.0 + .5 ), aData.yzw ); vM = aUv;',
    fHead: `flat varying vec4 vD; varying vec2 vM;\n${TEX}\nvec3 gN = vec3( 0., 0., 1. ); float gRough = .8, gMetal = 0.0;\n${BALLAST}`,
    color: /* glsl */`
      float layer = vD.x; vec3 tint = pow( vD.yzw, vec3( 2.2 ) ); float big = fbm( vW.xz * .11 + vW.y * .07 ), fine = noise( vM * 3.0 );
      vec3 up0 = normalize( ( vec4( normalize( vNormal ), 0.0 ) * viewMatrix ).xyz );
      if ( layer < 15.5 ) {
        vec3 c = texC( layer, vM ); vec3 n = texN( layer, vM ); gRough = n.z; gN = vec3( n.xy, 1. );
        if ( layer == 10. || layer == 14. || layer == 8. ) c = mix( vec3( 1. ), c / mean( layer ), .8 ) * mix( mean( layer ), vec3( .30, .285, .255 ), layer == 10. ? .55 : .8 );
        if ( layer == 12. ) c = c / mean( 12. ) * vec3( .085, .088, .094 ); if ( layer == 13. ) c = mix( c, c / mean( 13. ) * vec3( .26, .105, .065 ), .7 ); if ( layer == 11. ) c = c / mean( 11. ) * vec3( .098, .104, .118 );
        if ( layer == 6. ) { c = mix( c, texC( 6., vM.yx * .37 + 3.1 ), .45 ); c = pow( c / mean( 6. ), vec3( 1.25 ) ) * mix( vec3( .060, .105, .022 ), vec3( .115, .135, .040 ), big ); }      // lawn, as on the ground
        if ( layer == 15. ) c = vec3( .075 ) * ( .7 + .6 * fbm( vM * .8 ) );
        c *= tint * mix( .72, 1.22, big ); if ( layer == 10. ) c *= mix( .62, 1.08, smoothstep( .3, .62, fbm( vec2( vM.x * .8, vM.y * .25 ) ) ) );      // soot and rain on old stone
        diffuseColor.rgb = c;
      } else if ( layer == 21. ) { float g = fbm( vM * .7 ); diffuseColor.rgb = mix( vec3( .13, .30, .245 ), vec3( .22, .42, .35 ), g ) * tint; gRough = .7; }
      else if ( layer == 22. ) { diffuseColor.rgb = vec3( .95, .66, .26 ); gMetal = 1.; gRough = .28; }
      else if ( layer == 23. || layer == 24. ) { diffuseColor.rgb = vec3( .015, .02, .03 ); gRough = .12; if ( layer == 24. ) gEmit = vec3( .9, .42, .14 ) * ( .35 + .8 * noise( vM * 2.7 ) ) * uNight * .55; }
      else if ( layer == 25. ) {      // track: vM = metres from its middle, metres along it. Concrete sleepers every 0.62 m, averaged where they get too fine to see
        float q = vM.y / .62, w = max( fwidth( q ), 1e-4 ), d = abs( fract( q ) - .5 ), sl = mix( clamp( ( .21 - d ) / w + .5, 0., 1. ), .42, smoothstep( .35, .9, w ) ) * step( abs( vM.x ), 1.25 ), rust = exp( - pow( ( abs( vM.x ) - .75 ) * 5., 2. ) );
        vec2 tl; diffuseColor.rgb = mix( ballast( vec2( vW.x, - vW.z ), tl ), vec3( .27, .255, .235 ) * mix( .75, 1.1, big ), sl ) * mix( vec3( 1. ), vec3( .72, .60, .52 ), rust * .7 ); gRough = .95; }
      else { diffuseColor.rgb = tint * mix( .85, 1.1, big ) * mix( .95, 1.04, fine ); gRough = layer == 20. ? .55 : .8; }
      float sn = smoothstep( .35, .7, up0.y ) * uSnow; gSnow = smoothstep( 1. - sn * 1.15, 1.2 - sn, big * .5 + fine * .3 + .2 ) * step( .01, sn ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .82, .85, .9 ), gSnow );
      ${opt.flood ? `{ float fh = max( 0., vW.y - vGround ), sp = .7 + .6 * noise( vW.xz * .22 ); gEmit += diffuseColor.rgb * vec3( 1., .70, .40 ) * uLampOn * sp * ( .035 + .20 * exp( - fh / 9. ) ) * ( 1. - .75 * smoothstep( .3, .8, up0.y ) ); }      // floodlights` : ''}
      diffuseColor.rgb *= mix( 1., .62, uWet * ( 1. - gSnow ) * ( layer == 22. ? 0. : 1. ) ); gRough = mix( gRough, gRough * .45, uWet ); gRough = mix( gRough, .9, gSnow );`,
    rough: 'roughnessFactor = gRough;',
    normal: `{ vec3 q0 = dFdx( vW ), q1 = dFdy( vW ); vec2 s0 = dFdx( vM ), s1 = dFdy( vM ); vec3 T = q0 * s1.y - q1 * s0.y, B = q1 * s0.x - q0 * s1.x; float d = max( dot( T, T ), dot( B, B ) );
      if ( d > 0. && layer < 15.5 ) { float k = inversesqrt( d ) * sign( s0.x * s1.y - s1.x * s0.y ); vec3 wn = normalize( up0 + ( T * gN.x + B * gN.y ) * k * .8 * ( 1. - gSnow ) ); normal = normalize( ( viewMatrix * vec4( wn, 0. ) ).xyz ); } }`,
    after: '',
  });
}

export async function loadWorld(scene, renderer, progress) {
  const step = (() => { let n = 0; return async p => { const r = await p; progress(++n / 20); return r; }; })();
  const [city, layers, mods, heights, ground, groundI, kerbs, walls0, solids0, tC, tN, tFC, tFM, vis, lamp, marks, wallsM, solidsM, solidsI, solidsMI] = await Promise.all([
    get(A + 'city/city.json').then(r => r.json()), get(A + 'tex/layers.json').then(r => r.json()), get(A + 'facade/modules.json').then(r => r.json()),
    gz(A + 'city/heights.bin.gz', Float32Array), gz(A + 'city/ground.bin.gz'), gz(A + 'city/ground_i.bin.gz', Uint32Array), gz(A + 'city/kerbs.bin.gz'), gz(A + 'city/walls.bin.gz'), gz(A + 'city/solids.bin.gz'),
    textureArray('tex/c', 16, true, 1024, 8, renderer), textureArray('tex/n', 16, false, 1024, 4, renderer), textureArray('facade/c', mods0, true, 512, 8, renderer), textureArray('facade/m', mods0, false, 512, 8, renderer),
    mapTexture(A + 'city/vis.png'), mapTexture(A + 'city/lamp.webp'),
    get(A + 'city/landmarks.json').then(r => r.json()), gz(A + 'city/walls_lm.bin.gz'), gz(A + 'city/solids_lm.bin.gz'), gz(A + 'city/solids_i.bin.gz', Uint32Array), gz(A + 'city/solids_lm_i.bin.gz', Uint32Array)].map(step));
  U.tC.value = tC; U.tN.value = tN; U.uVis.value = vis; U.uLamp.value = lamp; U.uNoise.value = noiseTexture();
  U.uLay.value = layers.map(l => new THREE.Vector4(...l.mean, 1 / l.size));
  const fl = !!renderer.getContext().getExtension('OES_texture_float_linear');      // half floats step by 3 cm, which shows on lawns
  const ht = new THREE.DataTexture(fl ? heights : Uint16Array.from(heights, h => THREE.DataUtils.toHalfFloat(h)), GW, GH, THREE.RedFormat, fl ? THREE.FloatType : THREE.HalfFloatType); ht.minFilter = ht.magFilter = THREE.LinearFilter; ht.needsUpdate = true; U.uHgt.value = ht;

  const { nt, tile } = city, groups = [];
  const mGround = groundMaterial(), mWall = wallMaterial(mods, tFC, tFM), mSolid = solidMaterial(), mMark = solidMaterial('landmark', { flood: true }), mKerb = solidMaterial('kerb', { kerb: true });
  const inter = columns, at = (b, n, off, norm) => b(n, off, norm);
  const mk = (attrs, index, ranges, mat, cast, receive, margin) => {
    const g = new THREE.BufferGeometry(), list = []; for (const k in attrs) g.setAttribute(k, attrs[k]); if (index) g.setIndex(index); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), HALF * 3);
    for (let i = 0; i < nt[0]; i++) for (let j = 0; j < nt[1]; j++) {
      const lv = ranges[i * nt[1] + j]; if (!lv[0][2]) continue;
      const x = X0 + (i + .5) * tile, z = HALF - (j + .5) * tile, h = heights[Math.min(GH - 1, Math.round((HALF - z) / CELL)) * GW + Math.min(GW - 1, Math.round((x - X0) / CELL))];
      list.push({ lv, s: 0, n: 0, d: 0, r: tile * .7, ball: new THREE.Sphere(new THREE.Vector3(x, h + margin * .3, z), tile * .72 + margin) });
    }
    if (mat === mSolid || mat === mMark) mat.shadowSide = THREE.DoubleSide; const m = tiled(new THREE.Mesh(g, mat), list, renderer.getContext()); m.castShadow = cast; m.receiveShadow = receive; m.matrixAutoUpdate = false; scene.add(m); groups.push(m);
  };
  // levels per tile: [pixels per metre from which it is used, first, count]
  const all = R => R.map(([s, n]) => [[0, s, n]]), FAR = 4, parts = (R, px) => R.map(([s, n, a, b, c]) => [[px / .3, s, n], [px / .8, s, c], [px / 2, s, b], [0, s, a]]);      // thickness limits as in build_city.py
  { const v = inter(ground, 16); mk({ position: at(v.f, 3, 0), aData: at(v.b, 4, 12, true) }, once(new THREE.BufferAttribute(groundI, 1)), city.ground.map(([s, n], i) => [[FAR, s, n], [0, ...city.groundFar[i]]]), mGround, false, true, 8); }
  { const v = inter(kerbs, 16); mk({ position: at(v.f, 3, 0), normal: at(v.i, 4, 12, true) }, null, city.kerbs.map(([s, n]) => [[FAR, s, n], [0, 0, 0]]), mKerb, false, true, 8); }
  for (const [walls, index, margin] of [[walls0, city.walls, 30], [wallsM, marks.walls, 80]]) {
    if (!walls.byteLength) continue; const v = inter(walls, 36), nq = walls.byteLength / 144, ix = new Uint32Array(nq * 6);
    for (let q = 0; q < nq; q++) ix.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3], q * 6);
    mk({ position: at(v.f, 3, 0), normal: at(v.i, 4, 12, true), aUv: at(v.f, 2, 4), aA: at(v.b, 4, 24, true), aB: at(v.b, 4, 28, true), aC: at(v.b, 4, 32, true) }, once(new THREE.BufferAttribute(ix, 1)), all(index.map(([s, n]) => [s * 6, n * 6])), mWall, true, true, margin);
  }
  for (const [solids, ix, index, margin, mat, px] of [[solids0, solidsI, city.solids, 45, mSolid, 1.5], [solidsM, solidsMI, marks.solids, 90, mMark, 1]]) { const v = inter(solids, 28); mk({ position: at(v.f, 3, 0), normal: at(v.i, 4, 12, true), aUv: at(v.f, 2, 4), aData: at(v.b, 4, 24, true) }, once(new THREE.BufferAttribute(ix, 1)), parts(index, px), mat, true, true, margin); }

  /** Terrain height, identical to the mesh: each cell is split along its diagonal. */
  const land = (x, z) => {
    const fx = Math.min(GW - 1.0001, Math.max(0, (x - X0) / CELL)), fy = Math.min(GH - 1.0001, Math.max(0, (HALF - z) / CELL)), i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, k = j * GW + i;
    const a = heights[k], b = heights[k + 1], c = heights[k + GW], d = heights[k + GW + 1];
    return u >= v ? a + (b - a) * u + (d - b) * v : a + (d - c) * u + (c - a) * v;
  };
  // ---- street bridges: up there is the ground of everybody who is not clearly below
  const decks = (city.decks || []).map(d => {
    const X = d.p.map(q => q[0]), Z = d.p.map(q => q[1]), n = d.p.length, x0 = Math.min(...X), x1 = Math.max(...X), z0 = Math.min(...Z), z1 = Math.max(...Z), D = { ...d, y: (x, z) => { const t = Math.min(d.h.length - 1.001, Math.max(0, (x - d.c[0]) * d.u[0] + (z - d.c[1]) * d.u[1] - d.s)), i = t | 0; return d.h[i] + (d.h[i + 1] - d.h[i]) * (t - i); } };
    D.has = (x, z) => { if (x < x0 || x > x1 || z < z0 || z > z1) return false; let c = false; for (let i = 0, j = n - 1; i < n; j = i++) if (Z[i] > z !== Z[j] > z && x < (X[j] - X[i]) * (z - Z[i]) / (Z[j] - Z[i]) + X[i]) c = !c; return c; }; return D;
  });
  const deckOf = (x, z) => { for (const d of decks) if (d.has(x, z)) return d; return null; }, heightAt = (x, z) => { const d = deckOf(x, z); return d ? d.y(x, z) : land(x, z); };
  return { city, groups, heightAt, land, decks, deckOf, heights, materials: { mGround, mWall, mSolid, mKerb, mMark } };
}
const mods0 = 16;

const BALL = new THREE.Sphere();
/** All tiles of one material in a single draw command: before each pass the tiles in view are listed, near ones first; three.js draws the first and the rest follow at once with the same state. */
function tiled(mesh, list, gl) {
  const ext = gl.getExtension('WEBGL_multi_draw'), F = new THREE.Frustum(), M = new THREE.Matrix4(), g = mesh.geometry, seen = [], N = list.length, start = new Int32Array(N), count = new Int32Array(N); let n = 0;
  const pick = (r, cam) => {
    const p = cam.projectionMatrix.elements, flat = !cam.isPerspectiveCamera, res = (r.getRenderTarget()?.height || r.domElement.height) * .5 * p[5];      // pixels per metre, at 1 m for a perspective view
    F.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth); seen.length = 0; const e = cam.matrixWorld.elements, x = e[12], z = e[14];
    const up = !flat && U.uFold.value.w > .002; for (const t of list) if (F.intersectsSphere(up ? (BALL.radius = t.ball.radius * 1.15, bent(BALL.center.copy(t.ball.center)), BALL) : t.ball)) { t.d = (t.ball.center.x - x) ** 2 + (t.ball.center.z - z) ** 2; const q = flat ? res : res / Math.max(1, Math.sqrt(t.d) - t.r); let l = 0; while (q < t.lv[l][0]) l++; t.s = t.lv[l][1]; t.n = t.lv[l][2]; if (t.n) seen.push(t); }
    if (!flat) seen.sort((a, b) => (a.d < 4e4 || b.d < 4e4 ? a.d - b.d : a.lv[0][1] - b.lv[0][1])); n = 0;      // the closest hide the rest; further out, neighbours in memory join into one draw
    for (const t of seen) if (n && start[n - 1] + count[n - 1] === t.s) count[n - 1] += t.n; else { start[n] = t.s; count[n++] = t.n; }
    g.setDrawRange(n ? start[0] : 0, n ? count[0] : 0); if (g.index) for (let i = 1; i < n; i++) start[i] *= 4;
  };
  const rest = () => {
    if (n < 2) return; if (ext) { if (g.index) ext.multiDrawElementsWEBGL(gl.TRIANGLES, count, 1, gl.UNSIGNED_INT, start, 1, n - 1); else ext.multiDrawArraysWEBGL(gl.TRIANGLES, start, 1, count, 1, n - 1); }
    else for (let i = 1; i < n; i++) if (g.index) gl.drawElements(gl.TRIANGLES, count[i], gl.UNSIGNED_INT, start[i]); else gl.drawArrays(gl.TRIANGLES, start[i], count[i]);
  };
  mesh.frustumCulled = false; mesh.onBeforeRender = (r, s, cam) => pick(r, cam); mesh.onBeforeShadow = (r, o, c, cam) => pick(r, cam); mesh.onAfterRender = mesh.onAfterShadow = rest; return mesh;
}
