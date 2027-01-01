// One lap of the old town ring against the clock, by car or on foot: gates of light, best times are kept.
import * as THREE from 'three';
import { U } from './common.js';
import { length, along } from './routes.js';

const RING = [[100, 268], [-170, 262], [-405, 230], [-528, 155], [-555, 30], [-416, -289], [-320, -391], [-202, -474], [-148, -506], [28, -440], [255, -395], [324, -328], [342, -218], [369, -152], [281, -15], [228, 29], [215, 126], [100, 268]], STEP = 165;
export const clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

export class Race {
  constructor(scene, world, route, best) {
    this.best = best; const P = []; for (let i = 1; i < RING.length; i++) { const p = route(...RING[i - 1], ...RING[i]); if (p) for (const q of p) if (!P.length || Math.hypot(q[0] - P.at(-1)[0], q[1] - P.at(-1)[1]) > .5) P.push(q); }
    for (let i = 1; i < P.length - 1;) { const [a, b, c] = [P[i - 1], P[i], P[i + 1]], u = Math.hypot(b[0] - a[0], b[1] - a[1]), v = Math.hypot(c[0] - b[0], c[1] - b[1]); if (((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / (u * v) < -.9) { P.splice(i, 1); i = Math.max(1, i - 1); } else i++; }      // no there-and-back spikes where two legs meet
    this.path = P; this.len = length(P); const n = Math.round(this.len / STEP); this.gates = Array.from({ length: n }, (_, i) => along(P, i * this.len / n)); this.on = false;
    const blend = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
    this.mesh = [0, 1].map(k => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ ...blend, uniforms: { uTime: U.uTime, uA: { value: k ? .35 : 1 }, uN: U.uNight, uEnd: { value: 0 } },
      vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }',
      fragmentShader: `varying vec2 vU; uniform float uTime, uA, uN, uEnd; void main() { vec2 p = vec2( ( vU.x - .5 ) * 13., vU.y * 7.5 ); float side = abs( abs( p.x ) - 6. ), post = exp( - side * side * 26. ) + .25 * exp( - side * 1.6 ), rise = smoothstep( 7.5, 3., p.y );
        float band = smoothstep( .75, .60, abs( p.y - 5.6 ) ) * step( abs( p.x ), 6. ), chev = smoothstep( .30, .20, abs( fract( p.x * .5 + abs( p.y - 5.6 ) * .7 * sign( p.x ) * - 1. - uTime * .9 * sign( p.x ) * - 1. ) - .5 ) ), check = mod( floor( p.x * 1.3 ) + floor( ( p.y - 5.6 ) * 1.3 ), 2. );
        float v = post * rise + band * mix( chev, check, uEnd ) * .8; gl_FragColor = vec4( mix( vec3( 1.7, .82, .16 ), vec3( .75, 1.7, 1.25 ), uEnd ) * mix( 1.8, .8, uN ), v * uA ); }` })); m.visible = false; m.renderOrder = 20; scene.add(m); return m; });
    this.world = world; this.stop();
  }
  /** Heading to face at the start. */
  get grid() { const [x, z, dx, dz] = this.gates[0]; return [x - dx * 6, z - dz * 6, Math.atan2(-dz, dx)]; }
  start(kind) { this.kind = kind; this.on = true; this.t = -3.2; this.next = 0; this.passed = 0; this.show(); }
  stop() { this.on = false; this.passed = 0; this.show(); this.mesh[1].visible = false; }      // the start gate stays up
  show() { this.mesh.forEach((m, k) => { const i = this.passed + k, g = this.gates[i % this.gates.length]; m.visible = i <= this.gates.length; m.material.uniforms.uEnd.value = i % this.gates.length === 0 ? 1 : 0; const [x, z, dx, dz] = g; m.scale.set(13, 7.5, 1); m.position.set(x, this.world.groundY(x, z) + 3.75, z); m.rotation.y = Math.atan2(dx, dz); }); }
  /** Returns 'go', 'gate', 'done' or a countdown number when something happened. */
  update(dt, x, z) {
    if (!this.on) return null; const was = this.t; this.t += dt; if (this.t < 0) return Math.ceil(-this.t) !== Math.ceil(-was) && this.t > -3 ? Math.ceil(-this.t) : null; if (was < 0) return 'go';
    const [gx, gz, dx, dz] = this.gates[this.passed % this.gates.length], px = x - gx, pz = z - gz, f = px * dx + pz * dz, s = Math.abs(px * dz - pz * dx); this.dist = Math.hypot(px, pz); if (!(s < 11 && f > -1 && f < 14)) return null;
    if (this.passed++ === this.gates.length) { const t = this.t, old = this.best[this.kind]; this.record = !old || t < old; if (this.record) this.best[this.kind] = t; this.time = t; this.stop(); return 'done'; } this.show(); return 'gate';
  }
}
