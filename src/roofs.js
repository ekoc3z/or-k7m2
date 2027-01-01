// Height of everything you can stand on: the city is drawn once from straight above and read back as a half-metre grid.
import * as THREE from 'three';
import { HALF, X0, WX } from './common.js';

const CEIL = 3.4;      // free height of a passage
const HALL = { x: -377.8, z: -370.8, ux: .69607, uz: -.71797, l: 42.1, d: 19, h: 19.6 };      // the forecourt under Super C is open this high (see tools/lm_superc.py)
const TILE = 1000, M = .5, NX = WX * 2 / TILE, NZ = HALF * 4 / TILE, S = TILE * NX, SH = TILE * NZ;      // cells of half a metre, centimetres in 16 bits

export function bakeRoofs(renderer, world) {
  const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'varying float vY; void main() { vY = position.y; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1. ); }',
    fragmentShader: 'varying float vY; void main() { float h = clamp( floor( ( vY + 100. ) * 100. + .5 ), 1., 65535. ); gl_FragColor = vec4( floor( h / 256. ) / 255., mod( h, 256. ) / 255., 1., 1. ); }' });
  const sc = new THREE.Scene(), half = TILE * M / 2, cam = new THREE.OrthographicCamera(-half, half, half, -half, 1, 900), rt = new THREE.WebGLRenderTarget(TILE, TILE, { generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), px = new Uint8Array(TILE * TILE * 4), H = new Uint16Array(S * SH);
  for (const m of world.groups) if (m.material === world.materials.mWall || m.material === world.materials.mSolid || m.material === world.materials.mMark) { const c = new THREE.Mesh(m.geometry, mat); c.matrixAutoUpdate = c.frustumCulled = false; c.onBeforeRender = m.onBeforeRender; c.onAfterRender = m.onAfterRender; sc.add(c); }
  cam.up.set(0, 0, -1); const old = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(); renderer.setClearColor(0, 0);
  for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
    const x = X0 + (2 * i + 1) * half, z = -HALF + (2 * j + 1) * half; cam.position.set(x, 600, z); cam.lookAt(x, 0, z); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(sc, cam); renderer.readRenderTargetPixels(rt, 0, 0, TILE, TILE, px);
    for (let r = 0; r < TILE; r++) for (let q = 0, o = (j * TILE + TILE - 1 - r) * S + i * TILE, k = r * TILE * 4; q < TILE; q++, k += 4) H[o + q] = px[k] << 8 | px[k + 1];
  }
  renderer.setRenderTarget(null); renderer.setClearColor(old, alpha); rt.dispose(); mat.dispose();

  const at = (x, z) => { const i = (x - X0) / M | 0, j = (z + HALF) / M | 0; const h = i < 0 || j < 0 || i >= S || j >= SH ? 0 : H[j * S + i]; return h ? h / 100 - 100 : -1e9; };
  /** Top of the building at a spot, -1e9 where there is none. */
  world.roofAt = at;
  /** Where feet at height y come to rest: a roof if they are above it, else the ground. */
  world.floorAt = (x, z, y, step = .8) => {
    const g = world.baseY(x, z, y); if (y < g - 30 || world.lidY(x, z, y) < 1e8) return g; const r = at(x, z); if (r < g + .3 || y < r - step && world.surfaceAt(x, z) !== 9) return g;
    let s = r * 2, n = 2; for (const [a, b] of [[.4, 0], [-.4, 0], [0, .4], [0, -.4]]) { const q = at(x + a, z + b); if (Math.abs(q - r) < .9) { s += q; n++; } } return s / n;      // the grid is coarse: even out the steps
  };
  /** Is this a sloped roof (a plane, not a step or a chimney), close to height y? */
  world.tiltAt = (x, z, y) => {
    const c = at(x, z); if (Math.abs(c - y) > 3.5) return false; let s = 0;
    for (const [i, j] of [[1, 0], [0, 1]]) { const a = at(x + i, z + j) - c, b = c - at(x - i, z - j); if (Math.abs(a - b) > .5) return false; s += ((a + b) / 2) ** 2; } return s > .06 && s < 5;
  };
  /** That roof as wheels feel it at height y: rounded off over a metre. -1e9 where there is none, or it is too high to roll onto. */
  world.rideAt = (x, z, y) => {
    const c = at(x, z); if (c < -1e8 || c > y + 2.4 || c < world.baseY(x, z, y) + 1.5 || world.lidY(x, z, y) < 1e8) return -1e9;
    const u = (x - X0) / M - .5, v = (z + HALF) / M - .5, i0 = Math.floor(u), j0 = Math.floor(v); let s = 0, n = 0;
    for (let i = -1; i < 3; i++) for (let j = -1; j < 3; j++) { const w = (2 - Math.abs(i0 + i - u)) * (2 - Math.abs(j0 + j - v)); if (w <= 0) continue; const q = at(X0 + (i0 + i + .5) * M, -HALF + (j0 + j + .5) * M); if (q < c - 2.4 || q > y + 2.4) continue; s += q * w; n += w; }
    return n ? s / n : c;
  };
  const slab = (x, y, z) => { const d = world.deckOf(x, z); if (!d) return false; const t = d.y(x, z); return y < t && y > t - 1.3; };
  /** Free height above the ground where a house stands over the way. */
  world.headroom = (x, z) => { const a = x - HALL.x, b = z - HALL.z, u = a * HALL.ux + b * HALL.uz, v = a * HALL.uz - b * HALL.ux; return u > -.7 && u < HALL.l && v > -.7 && v < HALL.d ? HALL.h : CEIL; };
  /** Is this point inside a house? Passages are open up to their ceiling. */
  world.solidAt = (x, y, z) => slab(x, y, z) || at(x, z) > y && (world.surfaceAt(x, z) === 9 || world.coverAt(x, z) && y > world.groundY(x, z) + world.headroom(x, z));
  /** Solid for a body whose feet are at height y? */
  world.wallAt = (x, z, y) => world.deckWall(x, z, y) || at(x, z) > y + .9 && (world.surfaceAt(x, z) === 9 || world.coverAt(x, z) && y > world.groundY(x, z) + world.headroom(x, z) - 1);
}
