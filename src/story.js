// Story mode: a script of scenes. Every scene is a generator that yields seconds to wait or a question to wait for; nothing here runs, or is even loaded, outside the story.
import * as THREE from 'three';
import { U, clamp, lerp, smooth, damp } from './common.js';
import { flame } from './effects.js';
import { BODIES, phone, rocket, brick } from './bodies.js';

const { sin, cos, PI, hypot, max, min, abs, atan2 } = Math, V = new THREE.Vector3(), W = new THREE.Vector3(), M4 = new THREE.Matrix4(), Q4 = new THREE.Quaternion(), E4 = new THREE.Euler(), ease = t => t * t * (3 - 2 * t), $ = s => document.querySelector(s);
const RATHAUS = [-1, -186], RING = 5, HOUR = 20.1, STILL = { f: 0, s: 0, run: false, jump: false, duck: false };
const blend = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };      // the picture's alpha holds the road shine
const LINES = ['door1', 'door2', 'kaan1', 'kaan2', 'mert1'];      // assets/voice/*.m4a
// ---- the keys, for the cards in the story and for the Esc menu
const FLY = [['W A S D', 'Fly where you look'], ['Space', 'Rise'], ['C', 'Descend'], ['Shift', 'Speed up'], ['Q', 'Flying on and off'], ['Mouse', 'Look around'], ['M', 'See the map']];
const BIKE = [['W', 'Pedal'], ['S', 'Brake'], ['A D', 'Steer'], ['Shift', 'Speed up'], ['Space', 'Jump, hold to glide'], ['E', 'Get on and off'], ['Mouse', 'Look around'], ['M', 'See the map']];
const WALK = e => [['W A S D', 'Walk'], ['Shift', 'Run'], ['Space', 'Jump'], ['C', 'Crouch'], ['E', e], ['Mouse', 'Look around'], ['M', 'See the map']];
const rows = r => r.flatMap(([k, v]) => { const a = document.createElement('dt'), b = document.createElement('dd'); for (const q of k.split(' ')) { const x = document.createElement('kbd'); x.textContent = q; a.append(x); } b.textContent = v; return [a, b]; });
const LOOK = { aR: .66, eR: 1.50, oR: .02, yR: .42, tR: 0, head: -.30, gaze: -.08 }, CALL = { aR: 1.49, eR: 2.35, oR: -.12, yR: .49, tR: .70, head: -.02 }, FREE = { aR: .02, eR: .28, oR: .08, yR: 0, head: 0, gaze: 0 };

export class Story {
  constructor(G, api) {
    Object.assign(this, { G, api, on: false, still: false, shot: null, legs: null, yaw: null, bike: false, run: null, t: 0, wait: 0, fast: false, extra: [], bob: 0 });
    $('#menu').insertAdjacentHTML('beforebegin', '<div id="cine" aria-live="polite"><i></i><i></i><p><b></b><span></span></p><em>Enter skips</em></div><div id="task" role="status"></div><div id="card" hidden><h2></h2><dl></dl><p><kbd>Enter</kbd> to continue</p></div><div id="cut"></div><div id="end"></div>');
    // ---- arrow over the next thing, ring where to land
    const glow = (f, more = {}) => new THREE.ShaderMaterial({ ...blend, side: THREE.DoubleSide, uniforms: { uTime: U.uTime, uN: U.uNight }, vertexShader: 'varying vec2 vU; varying vec3 vP; void main() { vU = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }', fragmentShader: `varying vec2 vU; varying vec3 vP; uniform float uTime, uN; void main() { float a = 1.; vec3 c = vec3( 1.5, .95, .10 ) * mix( 1.9, .8, uN ); ${f} gl_FragColor = vec4( c, a ); }`, ...more });
    const cone = new THREE.ConeGeometry(.085, .15, 4, 1).rotateX(PI), shaft = new THREE.BoxGeometry(.055, .13, .055).translate(0, .135, 0), mat = glow('c *= .55 + .45 * fract( vP.y * 2. + .5 ); a = .92;', { depthTest: false, blendDst: THREE.OneMinusSrcAlphaFactor }); this.arrow = new THREE.Group(); this.arrow.add(new THREE.Mesh(cone, mat), new THREE.Mesh(shaft, mat)); for (const o of this.arrow.children) o.renderOrder = 40;
    this.ring = new THREE.Group(); const wall = new THREE.Mesh(new THREE.CylinderGeometry(RING, RING, 1.5, 48, 1, true).translate(0, .75, 0), glow('a = pow( max( 0., 1. - vU.y ), 2.2 ) * ( .75 + .25 * sin( uTime * 4. - vU.y * 5. ) );')), disc = new THREE.Mesh(new THREE.RingGeometry(RING - .28, RING, 48).rotateX(-PI / 2).translate(0, .06, 0), glow('a = .95;', { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 })), beam = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 110, 20, 1, true).translate(0, 55, 0), glow('a = .30 * pow( max( 0., 1. - vU.y ), 1.4 );')); this.ring.add(wall, disc, beam); for (const o of this.ring.children) { o.renderOrder = 21; o.frustumCulled = false; }
    // ---- phone with a lit screen, rocket, bricks
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 544; this.cv = cv; this.tex = new THREE.CanvasTexture(cv); const body = G.hero.m.hand.material;
    this.phone = new THREE.Mesh(phone(), body); const face = new THREE.Mesh(new THREE.PlaneGeometry(.067, .1425).rotateZ(PI).rotateY(PI / 2).translate(.0062, 0, 0), new THREE.ShaderMaterial({ ...blend, blendDst: THREE.ZeroFactor, uniforms: { uT: { value: this.tex }, uN: U.uNight }, vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }', fragmentShader: 'varying vec2 vU; uniform sampler2D uT; uniform float uN; void main() { vec3 c = texture2D( uT, vU ).rgb; gl_FragColor = vec4( pow( c, vec3( 2.2 ) ) * mix( 1.5, .5, uN ), 1. ); }' })); this.phone.add(face); this.phone.position.set(.052, -.372, 0); this.phone.visible = false; G.hero.m.B.foreR.add(this.phone);
    this.rocket = new THREE.Mesh(rocket(), body); this.fire = flame(U); this.fire.rotation.z = -PI / 2; this.fire.position.x = -.19; this.rocket.add(this.fire);
    this.bricks = new THREE.InstancedMesh(brick(), body, 46); this.bricks.frustumCulled = false; this.bricks.castShadow = true; this.fly = [];
    for (const o of [this.arrow, this.ring, this.rocket, this.bricks]) { o.visible = false; G.scene.add(o); }
  }

  // ---------------------------------------------------------------- the machine
  start() {
    const { G, api } = this; api.clear(); Object.assign(this, { on: true, still: true, bike: false, fast: false, wait: 0, back: { who: api.who, hour: G.sky.hour, wx: G.wx.name } }); document.body.classList.add('story'); globalThis.speechSynthesis?.getVoices(); for (const c of LINES) G.sound?.clip(c); this.run = this.tell(); this.update(0);
  }
  /** Back to the open game, as whoever was chosen there. */
  stop() {
    const { G, api, back } = this; Object.assign(this, { on: false, still: false, shot: null, legs: null, yaw: null, run: null, bike: false }); G.sound?.endLine(); globalThis.speechSynthesis?.cancel(); G.hero.play = null; api.goal(null); this.task(''); this.say(); this.scene(false); this.phone.visible = false; for (const o of [this.arrow, this.ring, this.rocket, this.bricks]) o.visible = false; this.fly.length = 0; this.rv = null; $('#card').hidden = true; $('#cut').classList.remove('on'); $('#end').classList.remove('on'); document.body.classList.remove('story');
    const f = G.flat, h = G.hero; f.on = null; f.out = false; f.whole(false); f.state.door && f.door(false); f.state.wardrobe && f.wardrobe(false); f.sw.value.set(1, 1, 1, 1); if (h.mode === 'sit') { h.mode = 'ground'; if (h.seat.out) Object.assign(h, { x: h.seat.out[0], z: h.seat.out[1], y: f.F.y }); } if (h.mode === 'fly') h.mode = 'air'; h.m.root.visible = true; h.dress(back.who); f.suit(); f.hang(); G.sky.hour = back.hour; api.weather(back.wx, true); api.view(h.a);
  }
  update(dt) {
    if (!this.on) return; this.t += dt; this.wait -= dt; this.props(dt); let n = 0;
    while (this.on && this.run && n++ < 400) { const c = this.cond; if (!(this.fast && this.still) && (typeof c === 'function' ? !c() : this.wait > 0)) break; const { value, done } = this.run.next(); if (done) { this.run = null; this.stop(); return; } this.cond = value; this.wait = typeof value === 'number' ? value : 0; }
  }
  /** Keys while the story runs; true = used up here. */
  key(code) {
    if (code === 'Escape') return false; if (code === 'Enter' || code === 'NumpadEnter') { if (!$('#card').hidden) this.read = true; else if (this.still && this.can) this.fast = true; return true; } if (this.still) return true;
    return ['Tab', 'KeyB', 'KeyJ', 'KeyG', 'KeyT', 'KeyR', 'Digit1'].includes(code) || code === 'Digit2' && !this.bike || code === 'Backspace' && !this.G.bike.on;
  }
  /** Esc menu: who is played right now and the keys that work for him at this point. */
  hands(e) {
    const { hero: h, bike: b } = this.G, mert = h.skin === 'Mert'; e.querySelector('h3').textContent = mert ? 'Mert' : 'Kaan';
    e.querySelector('dl').replaceChildren(...rows(mert ? b.on ? BIKE : WALK('Get on the bike') : h.skin === 'Kaan' ? WALK('Open or use things') : FLY));
  }
  /** Bars, no keys for the player; again to hand over. */
  scene(on, can = true) { this.still = on; this.can = can; this.fast = false; if (!on) { this.shot = this.legs = this.yaw = null; this.say(); } document.body.classList.toggle('cine', on); $('#cine').classList.toggle('on', on); $('#cine em').hidden = !can; }
  cut(on) { $('#cut').classList.toggle('on', on); }
  task(s) { const e = $('#task'); if (s) e.textContent = s; e.classList.toggle('on', !!s); }
  /** A line of dialogue: written always, heard from assets/voice, else from the computer's own Turkish voice if it has one. */
  say(who, text, clip, o) {
    globalThis.speechSynthesis?.cancel();
    const [b, s] = $('#cine p').children; $('#cine p').classList.toggle('on', !!text); if (!text) return; b.textContent = who; s.textContent = text; if (!this.fast) this.G.sound?.speak(clip, { vol: .85, ...o }).then(ok => { if (!ok && this.on && !this.fast && s.textContent === text) this.robot(who, text); });
  }
  robot(who, text) {
    const S = globalThis.speechSynthesis; if (!S || this.api.test) return; const man = v => /tolga|ahmet|cem\b|(^|[^e])male/i.test(v.name), v = S.getVoices().filter(v => /^tr/i.test(v.lang)).sort((a, b) => man(b) - man(a) || b.localService - a.localService)[0]; if (!v) return;
    const u = new SpeechSynthesisUtterance(text.replace('ICT', 'Ay si ti')); Object.assign(u, { voice: v, lang: 'tr-TR', pitch: { Kaan: .85, Mert: 1.05 }[who] * (man(v) ? 1 : .65) || (man(v) ? .7 : .4), rate: 1.05, volume: clamp(this.api.vol) }); S.speak(u);
  }
  hit(k, kind) { if (!this.fast) this.G.sound?.hit(k, kind); }
  /** The camera glides from [p, to] to [p2, to2] in d seconds; to may be a function that keeps something in view. */
  film(o) { this.shot = { fov: 42, d: 4, ...o, t: 0 }; }
  camera(dt) {
    const s = this.shot, c = this.G.camera, k = (s.ease || ease)(clamp(s.t / s.d)), t = this.t, get = (a, v) => typeof a === 'function' ? v.copy(a(s.t)) : v.set(...a); s.t += dt; get(s.p, V); if (s.p2) V.lerp(get(s.p2, W), k); const sway = (s.sway ?? .006); c.position.copy(V); c.position.x += sin(t * 1.1) * sway; c.position.y += sin(t * 1.7 + 1) * sway * .7; c.position.z += sin(t * .9 + 2) * sway;
    get(s.to, V); if (s.to2) V.lerp(get(s.to2, W), k); if (s.up) c.up.set(...s.up); else c.up.set(0, 1, 0); c.lookAt(V); const f = lerp(s.fov, s.fov2 ?? s.fov, k); if (c.fov !== f) { c.fov = f; c.updateProjectionMatrix(); }
  }
  /** Help card, in the way until Enter. */
  *card(title, keys) { const e = $('#card'); e.querySelector('h2').textContent = title; e.querySelector('dl').replaceChildren(...rows(keys)); e.hidden = false; this.read = false; yield () => this.read; e.hidden = true; }
  at(u, v, h) { const [x, y, z] = this.G.flat.spot(u, v); return [x, y + h, z]; }
  head(dy = 0) { return () => { this.G.hero.m.B.head.getWorldPosition(Z); Z.y += .10 + dy; return Z; }; }
  /** Puts the hero somewhere at once, standing or walking. */
  put(u, v, a) { const [x, y, z] = this.G.flat.spot(u, v), h = this.G.hero; h.enter(x, z, a); h.y = y; h.was = false; }
  /** Knocks at the flat's door, heard from the hall. */
  knock(k = 1) { this.hit(k, 'knock'); if (this.shot?.near) this.api.shake(.03 * k); }

  // ---------------------------------------------------------------- things that move by themselves
  props(dt) {
    const { G } = this, a = this.arrow, c = G.camera; this.bob += dt; if (this.point) { const p = this.point(); a.visible = !!p && !this.still; if (p) { const d = c.position.distanceTo(V.set(...p)); a.position.set(p[0], p[1] + .06 * sin(this.bob * 4.5) * max(1, d / 5), p[2]); a.scale.setScalar(clamp(d / 3.4, .7, 60)); a.rotation.y = this.bob * 1.6; } } else a.visible = false;
    if (this.fly.length) { let live = 0; this.fly.forEach((b, i) => { b.t += dt; if (b.t < 6) live = 1; b.vy -= 9.8 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; const g = b.floor; if (b.y < g) { b.y = g; b.vy *= -.25; b.vx *= .5; b.vz *= .5; b.w *= .4; } b.r += b.w * dt; this.bricks.setMatrixAt(i, M4.compose(V.set(b.x, b.y, b.z), Q4.setFromEuler(E4.set(b.r, b.s, b.r * .7)), W.setScalar(clamp((6 - b.t) * 2) * b.k))); }); this.bricks.instanceMatrix.needsUpdate = true; if (!live) { this.fly.length = 0; this.bricks.visible = false; } }
    if (this.rv && this.rocket.visible) { const r = this.rocket; r.position.addScaledVector(this.rv, dt); this.fire.visible = true; this.fire.scale.set(.055, .9, .055); this.fire.material.uniforms.uP.value = 1; G.marks?.dust(r.position.x, r.position.y - .3, r.position.z, 1, .4, .35, .25); }
  }
  screen(name, line, on) {
    const g = this.cv.getContext('2d'), S = '"Avenir Next", "Helvetica Neue", system-ui, sans-serif'; g.fillStyle = '#11181c'; g.fillRect(0, 0, 256, 544); const q = g.createLinearGradient(0, 0, 0, 544); q.addColorStop(0, '#2b4a4a'); q.addColorStop(.7, '#141d21'); g.fillStyle = q; g.fillRect(0, 0, 256, 544); g.textAlign = 'center'; g.fillStyle = '#dfe9e6'; g.font = `600 17px ${S}`; g.fillText('20:06', 34, 28); g.fillRect(212, 16, 24, 12); g.fillStyle = '#8fd0ba'; g.beginPath(); g.arc(128, 158, 52, 0, 7); g.fill(); g.fillStyle = '#12302b'; g.font = `700 54px ${S}`; g.fillText(name[0], 128, 178); g.fillStyle = '#fff'; g.font = `700 46px ${S}`; g.fillText(name, 128, 268); g.fillStyle = '#b8cbc6'; g.font = `500 21px ${S}`; g.fillText(line, 128, 304);
    g.fillStyle = on ? '#e5484d' : '#30b45a'; g.beginPath(); g.arc(128, 448, 38, 0, 7); g.fill(); g.save(); g.translate(128, 448); g.rotate(on ? 0 : -.9); g.strokeStyle = '#fff'; g.lineWidth = 9; g.lineCap = 'round'; g.beginPath(); g.arc(0, 16, 22, PI * 1.18, PI * 1.82); g.stroke(); g.lineWidth = 13; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 18, 3); g.lineTo(s * 20, 8); g.stroke(); } g.restore(); this.tex.needsUpdate = true;
  }

  // ---------------------------------------------------------------- the story
  *tell() {
    const { G, api } = this, h = G.hero, f = G.flat; yield* this.home(); if (!this.on) return; yield* this.wardrobe(); yield* this.breakout(); yield* this.flight(); yield* this.skySwitch(); yield* this.ride(); yield* this.end();
  }

  *home() {
    const { G, api } = this, h = G.hero, f = G.flat, at = (...p) => this.at(...p), left = f.face(-1, 0), KAPI = 'Kapıdan'; this.scene(true); this.cut(true); yield .5;
    // ---- behind black: the flat as it was, Kaan on the couch, everything the story needs made ready
    G.sky.hour = HOUR; api.weather('Clear', true); f.whole(true); f.state.door && f.door(false); f.state.wardrobe && f.wardrobe(false); f.state.fridge && f.fridge(false); f.sw.value.set(1, 1, 1, 1); f.suit(); f.on = k => { this.did = k; }; h.dress('Robot'); this.put(4.29, 1.63, left); h.mode = 'ground'; yield .4; h.dress('Kaan'); yield .4; for (const o of [this.arrow, this.ring, this.rocket, this.bricks, this.phone]) o.visible = true; this.film({ p: at(.75, .72, 1.75), to: at(4.6, 2.0, .7) }); const c = api.compile(); if (c) { let ok = false; c.then(() => { ok = true; }, () => { ok = true; }); yield () => ok; } for (const o of [this.arrow, this.ring, this.rocket, this.bricks, this.phone]) o.visible = false;
    const seat = f.seat(1.63); h.rest({ ...seat, keep: true }); Object.assign(h, { x: seat.x, y: seat.y, z: seat.z, a: left }); h.play = { gaze: .05 }; yield .9;
    // ---- an evening on the couch
    this.film({ p: at(.72, .72, 1.72), p2: at(1.25, .95, 1.55), to: at(4.5, 2.0, .75), fov: 56, d: 6 }); this.cut(false); yield 3.4;
    this.film({ p: at(3.25, 1.12, 1.18), p2: at(3.45, 1.22, 1.16), to: this.head(-.03), fov: 36, d: 5 }); yield 1.3; this.knock(.8); yield .35; h.play = { gaze: -.55, head: .06 }; yield 1.3;
    // ---- the door of the flat
    this.film({ p: at(.34, 3.86, 1.52), p2: at(.02, 3.96, 1.48), to: at(-1.42, 4.95, 1.22), fov: 54, d: 4, near: true }); yield .5; this.knock(1); yield .75; this.say(KAPI, 'ICT\u2019den geldik, aç kapıyı!!', 'door1', { vol: 1, wall: true }); this.hit(.5, 'knock'); yield 2.6; this.say();
    // ---- he gets it
    h.play = { gaze: -.42, head: -.02, lean: -.13 }; this.film({ p: at(3.72, 2.02, 1.27), p2: at(3.98, 1.95, 1.25), to: this.head(-.02), fov: 27, d: 3.4, sway: .003 }); yield 1.6; h.play = { ...h.play, gaze: 0, head: -.06 }; yield 1.3;
    // ---- the phone: Mert
    this.screen('Mert', 'cep telefonu', false); this.phone.visible = true; h.play = { ...LOOK }; this.film({ p: at(3.62, 1.0, 1.28), to: this.head(-.16), fov: 38, d: 2 }); yield 1.0; const scr = n => () => this.phone.localToWorld(Z2.set(n, 0, 0)); this.film({ p: scr(.27), to: scr(0), up: null, fov: 40, d: 2, sway: .002, roll: true }); yield 1.4; this.G.sound?.tick(); this.screen('Mert', 'aranıyor …', true); yield .5; this.hit(.8, 'dial'); yield 1.5;
    // ---- the call
    h.play = { ...CALL, gaze: .12, lean: .05 }; this.film({ p: at(3.45, 1.02, 1.22), p2: at(3.62, 1.10, 1.22), to: this.head(-.03), fov: 30, d: 6, sway: .004 }); this.hit(.5, 'dial'); yield 1.7; this.say('Kaan', 'Mert, yakalandık.', 'kaan1'); yield 2.0; this.knock(.9); h.play = { ...h.play, gaze: -.35 }; yield .7; h.play = { ...h.play, gaze: .05, head: -.10 }; this.say('Kaan', 'Benimle Rathaus\u2019ta buluş.', 'kaan2'); yield 2.5; this.say();
    // ---- hangs up, stands up
    h.play = { ...LOOK, gaze: 0 }; this.film({ p: at(1.05, 1.0, 1.62), p2: at(1.5, 1.05, 1.6), to: at(4.5, 1.9, 1.0), fov: 50, d: 4 }); yield .7; this.G.sound?.tick(); yield .5; h.play = { ...FREE }; yield .35; this.phone.visible = false; h.play = null; h.stand(); this.knock(.7); yield 1.0;
    if (this.fast) this.G.sound?.endLine(); globalThis.speechSynthesis?.cancel(); this.phone.visible = false; h.play = null; if (h.mode === 'sit') { this.put(4.29, 1.63, left); }
    // ---- over to the player: through the door into the bedroom, to the wardrobe
    this.scene(false); api.view(f.face(-.55, 1), -.12); this.task('Get to the wardrobe in the bedroom'); this.did = null; let next = 7; this.point = () => { if (this.t > next && this.on) { next = this.t + 7 + 5 * Math.random(); this.knock(.55); } const q = f.uv(h.x, h.z); return q[1] < 5.05 ? f.state.door ? at(3.15, 5.0, 1.75) : at(3.15, 4.90, 1.55) : at(4.42, 6.6, 1.72); }; next = this.t + 4;
    yield () => this.did === 'wardrobe'; this.point = null; this.task('');
  }

  *wardrobe() {
    const { G, api } = this, h = G.hero, f = G.flat, at = (...p) => this.at(...p), right = f.face(1, 0), suit = f.suit(); this.scene(true); this.legs = null; this.put(3.62, 6.6, right); h.play = { head: .02 };
    this.film({ p: at(2.75, 7.35, 1.80), p2: at(2.95, 7.22, 1.70), to: at(4.75, 6.55, 1.1), fov: 52, d: 4 }); yield .45; f.wardrobe(true); this.hit(.35, 'grow'); yield 2.4;
    this.film({ p: at(3.86, 6.42, 1.26), p2: at(3.98, 6.50, 1.72), to: at(4.80, 6.6, 1.26), to2: at(4.80, 6.6, 1.78), fov: 34, d: 3, sway: .003 }); yield 3.1;
    this.cut(true); yield .45; h.dress('Robot'); suit.visible = false; h.play = { head: -.30, gaze: 0 }; f.hang(); yield .55; this.put(3.45, 6.6, f.face(-1, .02)); this.hit(.8, 'ignite'); this.cut(false);
    this.film({ p: at(2.35, 6.95, .95), p2: at(2.45, 6.72, 1.30), to: this.head(-.18), fov: 44, d: 3, sway: .004 }); yield .8; h.play = { head: .02, gaze: 0 }; yield 1.1; this.knock(1); this.say('Kapıdan', 'Aç kapıyı!', 'door2', { vol: 1, wall: true }); h.play = { head: 0, gaze: .5 }; yield 1.2; this.say(); if (h.skin !== 'Robot') h.dress('Robot'); h.play = null;
  }

  /** Back in the living room: a rocket through the wall, and out. */
  *breakout() {
    const { G, api } = this, h = G.hero, f = G.flat, at = (...p) => this.at(...p), out = f.face(0, -1); this.scene(true); f.state.door || f.door(true); this.put(3.15, 5.55, out); this.yaw = out; this.legs = { f: 1 };
    this.film({ p: at(1.35, 1.05, 1.35), p2: at(1.15, 1.25, 1.45), to: this.head(-.25), fov: 48, d: 4 }); yield () => f.uv(h.x, h.z)[1] < 3.2 || this.t > (this.lim ??= this.t + 4); this.lim = undefined; this.legs = null; if (this.fast) this.put(3.15, 3.2, out); yield .4;
    // ---- arm up, away it goes
    h.play = { aR: 1.52, eR: .06, oR: .02, yR: 0, head: .02 }; this.film({ p: at(2.12, 4.10, 1.66), p2: at(2.20, 3.95, 1.64), to: at(3.0, .5, 1.36), fov: 52, d: 2 }); yield 1.0; h.m.B.foreR.localToWorld(V.set(.02, -.45, 0)); const r = this.rocket; r.position.copy(V); r.rotation.set(0, out, 0); this.rv ??= new THREE.Vector3(); const [tx, ty, tz] = at(3.18, .3, 1.35); this.rv.set(tx, ty, tz).sub(V).divideScalar(.30); if (!this.fast) r.visible = true; this.hit(1, 'pew'); this.hit(1, 'ignite'); api.shake(.10); h.play = { ...h.play, aR: 1.70, lean: .16 }; yield .29;
    r.visible = false; this.fire.visible = false; f.whole(false); const [x, y, z] = at(3.1, .1, 1.2), dx = cos(out), dz = -sin(out), soft = !this.fast; if (soft) {
      this.hit(1, 'crack'); this.hit(1, 'boom'); this.hit(.9, 'wall'); api.shake(.5); for (let i = 0; i < 5; i++) { const [a, b, c] = at(2.2 + i * .45, -.3, .6 + (i % 2)); G.marks?.dust(a, b, c, 14, 4.5, 1.9, .30); G.marks?.chip(a, b, c, 9, 7); }
      const ground = G.world.groundY(x + dx * 6, z + dz * 6) + .05; this.bricks.visible = true; this.fly = Array.from({ length: 46 }, (_, i) => { const u = 1.9 + 2.3 * Math.random(), hh = .15 + 2.4 * Math.random(), [a, b, c] = at(u, .1, hh), v = 6 + 11 * Math.random(), s = (u - 3.05) * 2.4 + (Math.random() - .5) * 2, [rx, rz] = f.F.r; return { x: a, y: b, z: c, vx: dx * v + rx * s, vy: 1 + 6 * Math.random(), vz: dz * v + rz * s, w: (Math.random() - .5) * 18, r: Math.random() * 6, s: Math.random() * 6, k: .8 + .5 * Math.random(), t: 0, floor: ground, i }; });
    }
    // ---- seen from the yard: the wall goes, and the robot comes through
    h.play = { aR: .3, eR: .3 }; this.film({ p: at(-.5, -9.1, .6), p2: at(-.8, -9.3, 1.0), to: at(3.0, 0, 1.3), fov: 46, d: 3, sway: .02 }); yield .95; h.play = null; this.put(3.1, 1.2, out); h.mode = 'fly'; h.big = false; h.lift = 0; h.vx = dx * 6; h.vz = dz * 6; h.vy = .3; this.legs = { f: 1 }; this.yaw = out; this.hit(1, 'ignite'); api.shake(.14);
    const l = this.t + 1.6; yield () => f.uv(h.x, h.z)[1] < -2.6 || this.t > l; this.film({ p: at(-.8, -9.3, 1.0), p2: at(-1.0, -9.3, 2.2), to: this.head(-.3), fov: 48, fov2: 40, d: 2, sway: .02 }); this.legs = { jump: true }; yield 1.1; this.legs = { f: 1, run: true, jump: true }; yield .3;
    if (this.fast || h.mode !== 'fly' || h.y < f.F.y + 5) { const [a, b, c] = at(3.1, -5, 8); Object.assign(h, { mode: 'fly', x: a, y: b, z: c, a: out, vx: 0, vy: 0, vz: 0, big: false, lift: 0 }); }
  }

  *flight() {
    const { G, api } = this, h = G.hero, f = G.flat, out = f.face(0, -1); this.legs = this.shot = null; this.yaw = out; api.view(out, -.10); this.scene(true, false); $('#cine').classList.remove('on'); document.body.classList.remove('cine');
    yield* this.card('You can fly', FLY);
    this.scene(false); api.view(out, -.10); this.goal(); this.task('Fly to the Rathaus'); f.on = null; const [x, z] = this.spot, y = this.ring.position.y;
    this.point = () => { const d = hypot(h.x - x, h.z - z); this.task(d > 45 ? 'Fly to the Rathaus' : h.mode === 'fly' ? 'Land in the yellow circle, C goes down' : 'Step into the yellow circle'); return null; };
    yield () => hypot(h.x - x, h.z - z) < RING && h.mode === 'ground' && h.y < y + 1.2; this.point = null; this.task('');
  }
  /** The yellow circle in front of the Rathaus, also on both maps. */
  goal() { const [x, z] = this.spot = RATHAUS; this.ring.position.set(x, this.G.world.groundY(x, z), z); this.ring.visible = true; this.api.goal(x, z, 'Rathaus'); }

  /** Up in three steps, across the town, down in three steps. */
  *skySwitch() {
    const { G, api } = this, h = G.hero, [bx, bz, ba] = api.home, x0 = h.x, y0 = h.y, z0 = h.z, bird = (x, z, y, up) => ({ p: [x, y, z], to: [x, y - 10, z + .001], up: [0, 0, -1], fov: 55, sway: 0, ...up }); this.scene(true, false); this.ring.visible = false; api.goal(null); h.play = null; h.vx = h.vz = 0;
    this.film({ p: [x0 + cos(h.a) * 3.4 + 1, y0 + 1.5, z0 - sin(h.a) * 3.4], to: [x0, y0 + 1.25, z0], fov: 42, d: 2 }); yield 1.3; const G1 = G.world.groundY(x0, z0), G2 = G.world.groundY(bx, bz), step = (x, z, a, b, d) => this.film({ ...bird(x, z, a), p2: [x, b, z], to2: [x, b - 10, z + .001], d, ease: t => 1 - (1 - t) ** 3 });
    for (const [a, b] of [[14, 34], [70, 120], [230, 330]]) { this.hit(.6, 'jump'); step(x0, z0, G1 + a, G1 + b, .8); yield .82; }
    // ---- up there the body changes: Kaan's suit stays behind in the circle, Mert waits at the bicycle
    const s = G.flat.suit(); G.flat.out = true; s.position.set(x0, y0 + .02, z0); s.rotation.y = h.a; h.dress('Mert'); h.play = { ...LOOK }; this.screen('Kaan', 'görüşme bitti', false); this.phone.visible = true; G.bike.place(...api.home); G.bike.dv = 0; const side = ba + PI / 2, px = bx + cos(side) * 1.9 + cos(ba) * .4, pz = bz - sin(side) * 1.9 - sin(ba) * .4; h.enter(px, pz, ba + .5); if (G.world.wallAt(px, pz, h.y)) h.enter(bx - cos(side) * 1.9, bz + sin(side) * 1.9, ba);
    const H = max(G1, G2) + 330, e = t => t < .5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2; this.film({ p: [x0, H, z0], p2: [bx, H, bz], to: [x0, H - 10, z0 + .001], to2: [bx, H - 10, bz + .001], up: [0, 0, -1], fov: 55, sway: 0, d: 2.6, ease: e }); this.hit(.8, 'grow'); yield 2.7;
    for (const [a, b] of [[330, 230], [120, 70], [34, 14]]) { this.hit(.6, 'jump'); step(bx, bz, G2 + a, G2 + b, .8); yield .82; }
    // ---- Mert
    G.people?.clear(h.x, h.z, 9); const c = cos(h.a), n = -sin(h.a), y = h.y, pt = (fw, r, u) => [h.x + c * fw - n * r, y + u, h.z + n * fw + c * r]; this.can = true; $('#cine em').hidden = false; this.film({ p: pt(3.6, 1.9, 1.5), p2: pt(3.0, 1.5, 1.5), to: this.head(-.25), fov: 40, d: 3 }); yield 1.6; h.play = { ...FREE, head: .05, gaze: .2 }; yield .75; this.phone.visible = false;
    h.play = { gaze: -.28, head: .02 }; this.film({ p: pt(1.55, .75, 1.62), p2: pt(1.35, .60, 1.64), to: this.head(-.02), fov: 30, d: 4, sway: .004 }); yield .5; this.say('Mert', 'Kaan\u2019a yetişmem lazım.', 'mert1'); yield 2.6; this.say(); h.play = null; this.phone.visible = false;
  }

  *ride() {
    const { G, api } = this, h = G.hero, b = G.bike; h.play = null; this.phone.visible = false; if (h.skin !== 'Mert') h.dress('Mert'); this.bike = true; this.scene(false); api.view(atan2(-(b.z - h.z), b.x - h.x), -.16); this.task('Get on the bike'); this.point = () => [b.x, b.y + 1.75, b.z]; yield () => b.on; this.point = null; this.task('');
    this.scene(true, false); $('#cine').classList.remove('on'); document.body.classList.remove('cine'); yield* this.card('The bike', BIKE);
    this.scene(false); this.goal(); const [x, z] = this.spot; this.point = () => { this.task(b.on ? 'Ride to the Rathaus' : 'Get back on the bike'); return b.on ? null : [b.x, b.y + 1.75, b.z]; }; yield () => b.on && hypot(b.x - x, b.z - z) < 7.5 && b.y < this.ring.position.y + 3; this.point = null; this.task('');
  }

  *end() {
    const { G, api } = this, b = G.bike, h = G.hero, y = this.ring.position.y; this.scene(true, false); this.legs = { f: -1 }; const l = this.t + 1.6; yield () => { if (abs(b.v) < 1.2) this.legs = null; return abs(b.v) < 1 || this.t > l; }; this.legs = null; this.ring.visible = false; api.goal(null);
    // ---- the two of them in front of the Rathaus, wherever the bike came to a stop
    this.cut(true); yield .4; const u = G.flat.suit(), q = u.position; u.rotation.y = .12; b.place(q.x + 3.1, q.z + .35, PI - .05); G.people?.clear(q.x + 1.5, q.z - 5, 16); h.play = { head: .04 }; const g = (n, r, k) => [q.x + 1.5 + r, y + k, q.z - n]; this.film({ p: g(5.4, .8, 1.15), p2: g(8.6, 1.4, 2.0), to: [q.x + 1.5, y + 1.25, q.z], to2: [q.x + 1.5, y + 3.6, q.z], fov: 46, d: 8, sway: .01 }); yield .15; this.cut(false); yield 2.6; $('#end').textContent = 'To be continued..'; $('#end').classList.add('on'); yield 5; this.cut(true); yield 1.2; $('#end').classList.remove('on'); b.on = false; h.enter(b.x + sin(b.a) * 1.1, b.z + cos(b.a) * 1.1, b.a); yield .5;
  }
}
const Z = new THREE.Vector3(), Z2 = new THREE.Vector3();
