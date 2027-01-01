// Shared uniforms and the lighting patch that every material goes through:
// cascaded sun shadows, baked sky visibility, street-lamp light map, headlights, wetness, snow, haze.
import * as THREE from 'three';

export const HALF = 1000, CELL = 5;
/** All grids and pictures of the map start at x = X0, z = -HALF and are WX by 2 HALF metres; GW by GH heights. */
export const X0 = -2000, WX = 3000, GW = 601, GH = 401;
const WEST = -1900, CUT = 0;      // the map is the old town square plus a part west of it, x from WEST, z up to CUT (tools/geo.py)
/** Metres from a point to the edge of the map, negative outside. */
export const margin = (x, z) => Math.max(Math.min(HALF - Math.abs(x), HALF - Math.abs(z)), Math.min(x - WEST, HALF - x, CUT - z, HALF + z));
/** The nearest point at least m metres inside, as [x, z]. */
export const keepIn = (x, z, m) => {
  const B = HALF - m; if (margin(x, z) >= m) return [x, z]; z = Math.max(-B, Math.min(B, z)); x = Math.max(WEST + m, Math.min(B, x));
  return x >= -B || z <= CUT - m ? [x, z] : -B - x < z - CUT + m ? [-B, z] : [x, CUT - m];
};
/** How far a ray can go before it comes within 16 m of the edge, looking no further than far. */
export const toEdge = (x, z, c, s, far) => { let e = 0; for (let n = 0; n < 9 && e < far; n++) { const m = margin(x + c * e, z + s * e) - 16; if (m < .5) return e; e += m; } return e < far ? e : 1e3; };
/** Ground height in a shader; p = world x, z. */
export const GROUND = `float groundAt( vec2 p ) { return texture2D( uHgt, ( vec2( p.x - ${X0.toFixed(1)}, ${HALF}.0 - p.y ) / ${CELL}.0 + 0.5 ) / vec2( ${GW}.0, ${GH}.0 ) ).r; }`;
const v = x => ({ value: x });
export const U = {
  uTime: v(0), uWet: v(0), uSnow: v(0), uRain: v(0), uNight: v(0), uLit: v(0), uLampOn: v(0),
  uVis: v(null), uLamp: v(null), uHgt: v(null), tC: v(null), tN: v(null), uLay: v([]), uNoise: v(null),
  uSunDir: v(new THREE.Vector3(0, 1, 0)), uFogSky: v(new THREE.Color()), uFogSun: v(new THREE.Color()), uFog: v(0.0002), uLut: v(null), uGlow: v(new THREE.Color()), uOverF: v(0),
  uHeadP: v(new THREE.Vector3()), uHeadD: v(new THREE.Vector3(0, 0, 1)), uHeadOn: v(0), uBrake: v(0),
  uInk: v(new THREE.Vector4(0, 0, 0, 0)),      // the drawn world: middle and radius
  uHop: v([0, 1, 2].map(() => new THREE.Vector4(0, 0, 9, 0))), uSway: v(0),      // comic houses: middle, age and strength of three bangs; and how much they sway all the time
  uFold: v(new THREE.Vector4(0, 0, 0, 0)), uFoldD: v(new THREE.Vector2(1, 0)),      // hinge x, hinge z, height of the street there, angle; and the direction that goes up
};
/** The city as a sheet of paper: what lies behind the hinge bends upwards along a circle and stands there like a wall. Only the picture, nobody bumps into it. */
const BEND_R = 62;
export const BEND = /* glsl */`uniform vec4 uFold; uniform vec2 uFoldD;
  vec3 bent( vec3 p ) { float s = dot( p.xz - uFold.xy, uFoldD ); if ( uFold.w < .002 || s < 0. ) return p; float a = min( s / ${BEND_R}., uFold.w ), h = p.y - uFold.z, c = cos( a ), n = sin( a ), e = s - ${BEND_R}. * a, x = ( ${BEND_R}. - h ) * n + e * c; return vec3( p.x + uFoldD.x * ( x - s ), uFold.z + ${BEND_R}. * ( 1. - c ) + h * c + e * n, p.z + uFoldD.y * ( x - s ) ); }`;
/** The same for a point here. */
export function bent(p) { const f = U.uFold.value, d = U.uFoldD.value, s = (p.x - f.x) * d.x + (p.z - f.y) * d.y; if (f.w < .002 || s < 0) return p; const a = Math.min(s / BEND_R, f.w), h = p.y - f.z, c = Math.cos(a), n = Math.sin(a), e = s - BEND_R * a, x = (BEND_R - h) * n + e * c; p.x += d.x * (x - s); p.z += d.y * (x - s); p.y = f.z + BEND_R * (1 - c) + h * c + e * n; return p; }

// Three directional lights share one sun; each fragment takes the finest cascade that contains it.
const chunk = THREE.ShaderChunk;
const from = chunk.lights_fragment_begin.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )');
const rest = chunk.lights_fragment_begin.slice(from), end = rest.indexOf('#pragma unroll_loop_end\n#endif') + '#pragma unroll_loop_end\n#endif'.length;
if (from < 0 || end < 40) throw new Error('three.js changed its light shader: update common.js');
chunk.lights_fragment_begin = chunk.lights_fragment_begin.slice(0, from) + `
#ifndef PATCHED
  float gDirect = 1.0;
#endif
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
  getDirectionalLightInfo( directionalLights[ 0 ], directLight );
  float sunShadow = 1.0;
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 3
  if ( receiveShadow && dot( directLight.color, vec3( 1.0 ) ) > 0.0 ) {
    vec2 e0 = abs( vDirectionalShadowCoord[ 0 ].xy - 0.5 ), e1 = abs( vDirectionalShadowCoord[ 1 ].xy - 0.5 ), e2 = abs( vDirectionalShadowCoord[ 2 ].xy - 0.5 );
    #define CASCADE( i ) getShadow( directionalShadowMap[ i ], directionalLightShadows[ i ].shadowMapSize, 1.0, directionalLightShadows[ i ].shadowBias, directionalLightShadows[ i ].shadowRadius, vDirectionalShadowCoord[ i ] )
    float m0 = max( e0.x, e0.y ), m1 = max( e1.x, e1.y ), m2 = max( e2.x, e2.y );
    if ( m0 < 0.49 ) { sunShadow = CASCADE( 0 ); if ( m0 > 0.42 ) sunShadow = mix( sunShadow, CASCADE( 1 ), ( m0 - 0.42 ) / 0.07 ); }
    else if ( m1 < 0.49 ) { sunShadow = CASCADE( 1 ); if ( m1 > 0.44 ) sunShadow = mix( sunShadow, CASCADE( 2 ), ( m1 - 0.44 ) / 0.05 ); }
    else if ( m2 < 0.49 ) sunShadow = mix( CASCADE( 2 ), 1.0, smoothstep( 0.42, 0.49, m2 ) );
  }
  #endif
  directLight.color *= sunShadow * gDirect;
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif` + rest.slice(end);

export const GLSL = /* glsl */`
uniform float uTime, uWet, uSnow, uRain, uNight, uLit, uLampOn, uFog, uHeadOn;
uniform sampler2D uVis, uLamp, uNoise;
uniform vec3 uSunDir, uFogSky, uFogSun, uHeadP, uHeadD, uGlow; uniform float uOverF; uniform sampler2D uLut;
float hash( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
vec2 hash2( vec2 p ) { return vec2( hash( p ), hash( p + 17.13 ) ); }
float noise( vec2 p ) { return texture2D( uNoise, p / 64.0 ).r; }                 // smooth value noise, 1 unit = 1 cell
float fbm( vec2 p ) { return noise( p ) * .5 + noise( p * 2.03 + 7.1 ) * .25 + noise( p * 4.1 + 3.3 ) * .15 + noise( p * 8.3 ) * .1; }
vec2 mapUv( vec3 w ) { return vec2( w.x - ${X0.toFixed(1)}, ${HALF}.0 - w.z ) / vec2( ${WX}.0, ${2 * HALF}.0 ); }
// r = open sky at street level, g = roof height nearby / 50 m, b = ground height
vec2 skyVis( vec3 w, float ground ) {
  vec2 mu = mapUv( w ), ma = abs( mu - .5 ); if ( max( ma.x, ma.y ) > .4995 ) return vec2( 1.0 );
  vec4 t = texture2D( uVis, mu );
  float k = smoothstep( 0.0, 1.0, ( w.y - ground ) / max( 3.0, t.g * 50.0 ) );
  return vec2( mix( t.r, 1.0, k ), k );
}
vec3 lampAt( vec3 w, vec3 n, float ground ) {
  vec2 mu = mapUv( w + n * 1.2 ), ma = abs( mu - .5 ); if ( max( ma.x, ma.y ) > .4995 ) return vec3( .035, .024, .014 ) * uLampOn;
  vec3 l = texture2D( uLamp, mu ).rgb; l *= l * 4.0;
  float h = w.y - ground;
  float side = mix( .75 + .25 * n.y, 1.0, step( .9, n.y ) );
  return l * side * exp( - pow( max( 0.0, h - 3.0 ) / 5.0, 2.0 ) ) * uLampOn;
}
// low beam: flat cut-off, bright hot spot, soft sides
vec3 headAt( vec3 w, vec3 n ) {
  if ( uHeadOn < .01 ) return vec3( 0.0 );
  vec3 d = w - uHeadP; float r = length( d ); d /= r; vec3 s = normalize( cross( uHeadD, vec3( 0, 1, 0 ) ) );
  float f = dot( d, uHeadD ); if ( f < .3 ) return vec3( 0.0 );
  float x = dot( d, s ) / f, y = dot( d, vec3( 0, 1, 0 ) ) / f - uHeadD.y;
  float cut = 1.0 - smoothstep( -.012, .012 + max( 0., x ) * .05, y );
  float beam = exp( - x * x * 5.0 ) * ( .35 + 1.9 * exp( - pow( ( y + .035 ) / .06, 2.0 ) ) ) * cut + .012;
  return vec3( 1.0, .95, .86 ) * beam * smoothstep( .3, .85, f ) * uHeadOn * max( 0.0, dot( n, - d ) + .08 ) * 900.0 / ( 30.0 + r * r );
}
vec3 skyLut( float az, float e ) { return texture2D( uLut, vec2( az, sign( e ) * sqrt( abs( e ) / 1.5707963 ) * .5 + .5 ) ).rgb; }
// the horizon colour in this direction, so land fades into the very sky behind it
vec3 fogCol( vec3 d ) { return mix( skyLut( atan( d.z, d.x ) / 6.2831853, .05 ), uFogSky, max( uOverF, smoothstep( .45, .92, abs( d.y ) ) ) ) + uGlow; }      // straight up or down there is no compass direction
vec3 haze( vec3 c, vec3 w ) {
  vec3 d = w - cameraPosition; float r = length( d ); d /= r;
  float f = 1.0 - exp( - r * uFog * ( 1.0 + .6 * exp( - max( 0.0, w.y ) / 40.0 ) ) );
  return mix( c, fogCol( d ), f );
}
float ripples( vec2 p, out vec2 g ) {      // rain rings
  g = vec2( 0.0 );
  for ( int k = 0; k < 2; k ++ ) {
    vec2 q = p * ( k == 0 ? 3.1 : 4.7 ) + float( k ) * 9.7, i = floor( q ), f = fract( q ) - .5; float h = hash( i );
    vec2 o = ( hash2( i + 3.7 ) - .5 ) * .5; float t = fract( uTime * ( 1.1 + h * .5 ) + h ), r = length( f - o );
    float w = sin( ( r - t * .45 ) * 60.0 ) * smoothstep( .07, 0.0, abs( r - t * .45 ) ) * ( 1.0 - t ); g += ( f - o ) / max( r, .02 ) * w;
  }
  return length( g );
}
`;

/** Adds the shared light model to a MeshStandard/PhysicalMaterial. hooks: { vHead, vMain, fHead, color, normal, after } */
export function patch(mat, name, hooks = {}, extra = {}) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, extra);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#define PATCHED\n#include <common>\nvarying vec3 vW; varying float vGround; uniform sampler2D uHgt; uniform float uTime, uSway; uniform vec4 uHop[ 3 ], uInk;\n${BEND}\n${hooks.vHead || ''}
        ${GROUND}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${hooks.vMain || ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wp0 = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          wp0 = instanceMatrix * wp0;
        #endif
        vW = ( modelMatrix * wp0 ).xyz; vGround = groundAt( vW.xz );
        if ( uSway > .001 ) {      // houses like rubber: the higher up, the further they swing. Only the picture, like the fold
          vec3 p = vW; float h = max( 0., vW.y - vGround ), y = 0., r = distance( vW.xz, uInk.xz ), k = uSway * smoothstep( uInk.w, uInk.w * .7, r ) * smoothstep( 700., 350., r ); vec2 q = vec2( 0. ); h *= .45 + .55 * smoothstep( 2.5, 6., h );
          for ( int i = 0; i < 3; i ++ ) { float d = distance( vW.xz, uHop[ i ].xy ), t = uHop[ i ].z - d / 75.; if ( t > 0. ) { float e = uHop[ i ].w * exp( - 2.6 * t - d / 130. ) * sin( t * 11. ); y += e; q += ( vW.xz - uHop[ i ].xy ) / ( d + 6. ) * e; } }
          float u = min( 1., uSway * 1.5 ); p.xz += h * u * .55 * q; p.y += h * ( max( - .45, y ) * u + k * .045 * sin( uTime * 3.4 + vW.x * .035 + vW.z * .028 ) ); p.xz += h * k * .065 * vec2( sin( uTime * 1.9 + vW.z * .030 ), cos( uTime * 1.6 + vW.x * .030 ) ); gl_Position = projectionMatrix * viewMatrix * vec4( p, 1. ); }
        if ( uFold.w > .002 ) gl_Position = projectionMatrix * viewMatrix * vec4( bent( vW ), 1. );`);
    if (hooks.vNormal) s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', hooks.vNormal);
    let f = s.fragmentShader
      .replace('#include <common>', `#define PATCHED\n#include <common>\nvarying vec3 vW; varying float vGround;\n${GLSL}\n${hooks.fHead || ''}`)
      .replace('void main() {', 'void main() {\nfloat gDirect = 1.0, gRefl = 0.0, gAO = 1.0, gSnow = 0.0; vec3 gEmit = vec3( 0.0 );')
      .replace('#include <map_fragment>', `#include <map_fragment>\n${hooks.color || ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${hooks.normal || ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${hooks.rough || ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += gEmit;`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        vec3 nW = normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz );
        vec2 sv = skyVis( vW, vGround ); float vis = sv.x * gAO;
        // sunlit streets bounce warm light into their own shade
        reflectedLight.indirectDiffuse *= vis;
        #if NUM_DIR_LIGHTS > 0
          reflectedLight.indirectDiffuse += diffuseColor.rgb * directionalLights[ 0 ].color * ( .035 * ( 1.0 - sv.y * .6 ) * gAO );
        #endif
        reflectedLight.indirectSpecular *= mix( vis * vis, vis, sv.y ) * ( 1.0 - gRefl );
        #if defined( USE_CLEARCOAT )
          clearcoatSpecularIndirect *= vis;
        #endif
        vec3 artificial = lampAt( vW, nW, vGround ) * ( 1. - .3 * gSnow ) + headAt( vW, nW ) * ( 1. - .72 * gSnow );      // snow would bleach out
        reflectedLight.indirectDiffuse += artificial * diffuseColor.rgb * gAO;`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        ${hooks.after || ''}
        ${mat.transparent ? '' : 'gl_FragColor.a = 1.0 - gRefl;'}
        gl_FragColor.rgb = haze( clamp( gl_FragColor.rgb, 0.0, 400.0 ), vW );`);
    s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => name;
  return mat;
}

// A whole file; on a shaky connection it asks again, up to four times.
export async function get(url) {
  for (let k = 0; ; k++) try {
    const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return new Response(await r.arrayBuffer(), { headers: r.headers });
  } catch (e) { if (k > 3) throw e; await new Promise(f => setTimeout(f, 400 * 2 ** k)); }
}

export async function gz(url, Type = ArrayBuffer) {
  const r = await get(url);
  const b = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return Type === ArrayBuffer ? b : new Type(b);
}

export const rand = (seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; })(4242);
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);

/** Tiling value noise used by all shaders. */
export function noiseTexture() {
  const n = 256, c = 64, g = new Float32Array(c * c).map(rand), d = new Uint8Array(n * n * 4), s = c / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const X = x * s, Y = y * s, i = X | 0, j = Y | 0; let u = X - i, w = Y - j; u = u * u * (3 - 2 * u); w = w * w * (3 - 2 * w);
    const at = (a, b) => g[((b + c) % c) * c + (a + c) % c], q = lerp(lerp(at(i, j), at(i + 1, j), u), lerp(at(i, j + 1), at(i + 1, j + 1), u), w);
    d.fill(q * 255, (y * n + x) * 4, (y * n + x) * 4 + 4);
  }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
