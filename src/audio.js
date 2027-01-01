// All sound is synthesised here. Loops and one-shots are computed once, the Web Audio graph only plays, filters and mixes them.
// Gains assume that every loop sits at 0.1 RMS (-20 dBFS) and every one-shot peaks at 1.
const { PI, sin, cos, exp, log, tanh, abs, min, max, floor, round, pow, hypot, sqrt } = Math;
const TAU = 2 * PI, SR = 24000;                    // SR: rate of the computed sounds, nothing in them needs more than 12 kHz
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const mod = (a, n) => ((a % n) + n) % n;
const wobble = (t, k) => sin(t * .71 + k) * .5 + sin(t * 1.93 + k * 2.1) * .3 + sin(t * .27 + k * 3.7) * .2;

let lcg = 1;
const nz = () => (lcg = Math.imul(lcg, 1664525) + 1013904223 | 0) / 2147483648;   // white noise -1..1, far cheaper than Math.random
const rn = () => nz() * .5 + .5;

// ---------------------------------------------------------------- sample synthesis

const zeros = s => new Float32Array(round(s * SR));
// Loops are filtered with the state warmed up on their own tail, so the seam stays silent.
function filt(x, type, f, q = .707, sr = SR, warm = 3000) {
  const w = TAU * f / sr, al = sin(w) / (2 * q), c = cos(w), a0 = 1 + al, n = x.length;
  let b0 = al, b1 = 0, b2 = -al;
  if (type === 'lp') { b1 = 1 - c; b0 = b2 = b1 / 2; } else if (type === 'hp') { b1 = -1 - c; b0 = b2 = -b1 / 2; }
  b0 /= a0; b1 /= a0; b2 /= a0;
  const a1 = -2 * c / a0, a2 = (1 - al) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = -min(warm, n); i < n; i++) {
    const v = x[i < 0 ? i + n : i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = v; y2 = y1; y1 = y;
    if (i >= 0) x[i] = y;
  }
  return x;
}
// Pipe: feedback delay with damping, circular over the loop.
function comb(x, d, g, damp) {
  const n = x.length, y = new Float32Array(n);
  let s = 0; d |= 0;
  for (let i = -min(n, SR >> 2); i < n; i++) {
    const k = i < 0 ? i + n : i, j = k - d;
    s += (y[j < 0 ? j + n : j] - s) * (1 - damp);
    y[k] = x[k] + g * s;
  }
  return y;
}
// Decaying sine and noise burst, added at `at` (samples), wrapping at the end.
function ping(y, at, f, decay, amp, sr = SR) {
  const n = y.length, w = TAU * f / sr, r = exp(-1 / (decay * sr)), c = 2 * r * cos(w), d = r * r;
  let a = 0, b = amp * r * sin(w), k = at | 0;
  for (let i = min(n, decay * sr * 6.5 | 0); i > 0; i--) {
    if (k >= n) k -= n;
    y[k++] += a;
    const t = c * b - d * a; a = b; b = t;
  }
}
function burst(y, at, decay, amp, bright) {
  const n = y.length, r = exp(-1 / (decay * SR));
  let e = amp / Math.sqrt(bright / (2 - bright)), s = 0, k = at | 0, on = 0;
  for (let i = min(n, decay * SR * 6.5 | 0); i > 0; i--) {
    if (k >= n) k -= n;
    s += (nz() - s) * bright; on += (1 - on) * .15;
    y[k++] += s * e * on; e *= r;
  }
}
const rmsOf = (...ch) => { let s = 0, n = 0; for (const y of ch) { for (let i = 0; i < y.length; i++) s += y[i] * y[i]; n += y.length; } return Math.sqrt(s / n); };
const scale = (k, ch) => { for (const y of ch) for (let i = 0; i < y.length; i++) y[i] *= k; return ch; };
const level = (...ch) => scale(.1 / rmsOf(...ch), ch);
const peak = (...ch) => { let m = 0; for (const y of ch) for (let i = 0; i < y.length; i++) m = max(m, abs(y[i])); return scale(1 / m, ch); };
const shot = (s, f) => { const y = zeros(s); f(y); const n = y.length, k = min(n, SR * .02); for (let i = 0; i < k; i++) y[n - 1 - i] *= i / k; return peak(y); };
// Cross-fades the overhang past n into the start of the loop.
function seam(y, n) {
  const m = y.length - n;
  for (let i = 0; i < m; i++) { const a = i / m * PI / 2; y[i] = y[i] * sin(a) + y[n + i] * cos(a); }
  return y.subarray(0, n);
}

// One loop of a straight six at fixed rpm: two banks of firing pulses through header and exhaust pipes, plus intake.
// Pulse widths follow the crank, so brightness rises with rpm as it does in a real engine.
function engineLoop(rpm, load, secs) {
  const cyc = SR * 120 / rpm, n = max(6, round(secs * SR / cyc)), len = round(n * cyc), step = len / (n * 6);
  const bank = [new Float32Array(len), new Float32Array(len)], air = new Float32Array(len);
  const rise = .09 * step + 4, fall = lerp(.36, .2, load) * step + 6, span = min(len, 2.4 * step) | 0, slow = clamp(1500 / rpm, .15, 1);
  const own = [.05, -.08, .02, .1, -.06, -.03], pulse = new Float32Array(span), hump = new Float32Array(span);
  for (let i = 0; i < span; i++) {                 // blowdown spike, then the piston pushing the rest out
    hump[i] = max(0, sin(min(1, i / (1.9 * step)) * PI));
    pulse[i] = (i < rise ? sin(i / rise * PI / 2) ** 2 : exp((rise - i) / fall)) + .3 * hump[i];
  }
  for (let k = 0; k < n * 6; k++) {
    const y = bank[k & 1];                         // 1-5-3-6-2-4 alternates between the banks
    const amp = (1 + own[k % 6] * 2.2) * (1 + nz() * lerp(.16, .06, load) * (.4 + .6 * slow));
    const turb = lerp(.02, .035, load), at = floor(k * step + nz() * .018 * step * slow);
    let j = mod(at, len);
    for (let i = 0; i < span; i++) {
      const w = nz();
      y[j] += amp * pulse[i] * (1 + turb * w);
      air[j] += (.25 + hump[i]) * nz() * .5;
      if (++j === len) j = 0;
    }
    if (load < .5) burst(air, mod(at + step * .4, len), .0012, .5 * slow, .8);     // valve gear and injectors
  }
  const out = bank.map((b, i) => {
    let y = comb(b, (i ? .0031 : .0026) * SR, -.42, .25);
    y = comb(y, (i ? .0127 : .0116) * SR, -.5, .45);
    let p = 0, m = 0;
    for (let k = 0; k < len; k++) m += y[k];
    m /= len; p = y[len - 1] - m;
    for (let k = 0; k < len; k++) { const v = y[k] - m; y[k] = v - .955 * p; p = v; }      // an open pipe end radiates roughly the derivative
    return filt(y, 'lp', lerp(1500, 3200, load), .6);
  });
  const d = lerp(.7, 1.5, load) / rmsOf(...out), body = filt(air.slice(), 'bp', 430, 1.4), hiss = filt(air, 'bp', 2300, .6);
  const kb = lerp(.07, .19, load) / rmsOf(body), kh = lerp(.03, .035, load) / rmsOf(hiss);
  const L = new Float32Array(len), R = new Float32Array(len), [a, b] = out;
  for (let i = 0; i < len; i++) {
    const x = tanh(a[i] * d) + .25 * tanh(a[i] * d * .5) ** 2, y = tanh(b[i] * d) + .25 * tanh(b[i] * d * .5) ** 2, w = body[i] * kb + hiss[i] * kh;
    L[i] = .8 * x + .45 * y + w; R[i] = .45 * x + .8 * y + w;
  }
  return level(filt(L, 'hp', 55, .8), filt(R, 'hp', 55, .8));       // idle fires at 42 Hz: felt in a car, only mud in speakers
}

function whiteLoop(sr) { return [0, 1].map(() => { const y = new Float32Array(sr * 2.7 | 0); for (let i = 0; i < y.length; i++) y[i] = nz() * .173; return y; }); }
function pinkLoop(s) {
  return level(...[0, 1].map(() => {
    const n = s * SR | 0, y = new Float32Array(n + 4800);
    let a = 0, b = 0, c = 0;
    for (let i = -4000; i < y.length; i++) {
      const w = nz();
      a = .99765 * a + w * .099046; b = .963 * b + w * .2965164; c = .57 * c + w * 1.0526913;
      if (i >= 0) y[i] = a + b + c + w * .1848;
    }
    return seam(y, n);
  }));
}
// Someone else's car heard from the kerb: a tame engine under tyre roar. The nominal speed is 12 m/s.
function carLoop(pink) {
  const [e] = engineLoop(1900, .35, 3), n = e.length, t = pink[0].slice(0, n + 2400);
  const road = level(filt(seam(t, n).slice(), 'bp', 850, .5))[0];
  filt(e, 'lp', 900);
  for (let i = 0; i < n; i++) e[i] = e[i] * .75 + road[i];
  return level(e);
}
// Sixteen metres of setts at 8 m/s: every stone thumps under the front and then the rear wheel.
function settsLoop() {
  const n = 2 * SR, out = [];
  for (let side = 0; side < 2; side++) {
    const y = new Float32Array(n);
    for (let x = 0; x < 15.95; x += .11 + nz() * .02) {
      const uneven = .6 + .5 * sin(x * TAU / 16 * 11 + side) * sin(x * TAU / 16 * 5 + side * 2) + .5 * rn(), f = 75 + 70 * rn();
      for (const [back, a] of [[0, 1], [2.65, .8]]) {
        const at = mod(x + back, 16) / 8 * SR;
        ping(y, at, f, .011, a * uneven * .6); ping(y, at, f * 4.3, .0035, a * uneven * .6);
        burst(y, at, .002, a * uneven * .25, .4);
      }
    }
    out.push(y);
  }
  return level(...out);
}
function roofLoop() {
  return level(...[0, 1].map(() => {
    const y = zeros(3);
    for (let i = 0; i < 900; i++) { const big = rn() ** 5; ping(y, rn() * y.length, 600 + 3600 * rn() ** 1.5, .0012 + .003 * big, .12 + big); }
    for (let i = 0; i < 60; i++) ping(y, rn() * y.length, 180 + 160 * rn(), .012, .5 * rn());
    return y;
  }));
}
function crunchLoop() {
  const y = zeros(2);
  for (let i = 0; i < 700; i++) burst(y, rn() * y.length, .001 + .005 * rn(), .2 + rn() ** 3, .25 + .6 * rn());
  return level(y);
}
function squealLoop() {
  const n = 2.2 * SR | 0, y = new Float32Array(n + 3600), h = y.slice();
  for (const [f0, a] of [[770, 1], [915, .7]]) {
    let p = 0, f = f0, g = 1, dg = 1;
    for (let i = 0; i < y.length; i++) {
      if (i % 240 === 0) { f += (f0 - f) * .06 + nz() * 13; dg = .75 + .25 * nz(); }     // the pitch wanders like a tyre hunting for grip
      g += (dg - g) * .004; p += TAU * (f + nz() * 40) / SR;
      y[i] += a * g * (sin(p) + .42 * sin(2 * p + .6) + .2 * sin(3 * p + 1.4));
    }
  }
  for (let i = 0; i < h.length; i++) h[i] = nz();
  filt(h, 'bp', 1150, 1.1);
  const k = .45 * rmsOf(y) / rmsOf(h);
  for (let i = 0; i < h.length; i++) y[i] += h[i] * k;
  return level(seam(y, n));
}
// Ten people talking at once: pulse trains with drifting pitch through two moving formants each, no words.
/** A small furnished room: a quarter of a second, no bright tail. */
function roomIR(sr) { const n = .26 * sr | 0, x = new Float32Array(n); let y = 0; for (let i = 0; i < n; i++) { y += .35 * (nz() - y); x[i] = y * exp(-i / sr * 22) * min(1, i / 60); } let e = 0; for (const v of x) e += v * v; e = 1 / sqrt(e); return x.map(v => v * e); }

function murmurLoop() {
  const sr = 12000, n = 6 * sr, L = new Float32Array(n), R = new Float32Array(n);
  const vowels = [[700, 1150], [420, 2000], [320, 2300], [520, 950], [360, 760], [600, 1700]];
  for (let v = 0; v < 10; v++) {
    const f0 = v & 1 ? 175 + 45 * rn() : 95 + 40 * rn(), pan = .15 + .7 * rn(), near = .4 + .6 * rn();
    let t = rn() * sr, left = 4;
    while (t < n) {
      const dur = (.09 + .16 * rn()) * sr | 0, [F1, F2] = vowels[floor(rn() * 5.99)], amp = near * (.5 + .5 * rn());
      const r1 = exp(-PI * 90 / sr), r2 = exp(-PI * 130 / sr), c1 = 2 * r1 * cos(TAU * F1 / sr), c2 = 2 * r2 * cos(TAU * F2 / sr);
      let a1 = 0, a2 = 0, b1 = 0, b2 = 0, ph = 0, f = f0 * (1 + .16 * nz());
      const bend = pow(1 + .2 * nz(), 1 / dur);
      for (let i = 0; i < dur; i++) {
        ph += f / sr; f *= bend;
        let x = nz() * .02;
        if (ph >= 1) { ph--; x += 1; }
        const p = x + c1 * a1 - r1 * r1 * a2, q = x + c2 * b1 - r2 * r2 * b2;
        a2 = a1; a1 = p; b2 = b1; b1 = q;
        const e = sin(PI * i / dur), s = (p + .4 * q) * e * e * amp, k = (t + i | 0) % n;
        L[k] += s * (1 - pan); R[k] += s * pan;
      }
      t += dur * (.95 + .25 * rn());
      if (--left < 1) { t += (.15 + .7 * rn()) * sr; left = 3 + floor(rn() * 9); }
    }
  }
  return level(filt(L, 'lp', 2600, .6, sr), filt(R, 'lp', 2600, .6, sr));
}
function thunder() {
  const sr = 8000, n = 6 * sr, y = new Float32Array(n), claps = [.1, .6, 1, 1.7, 2.2, 3, 3.6].map(t => (t + .3 * rn()) * sr | 0);
  let s = 0, e = 0, to = 0;
  for (let i = 0; i < n; i++) {
    if (claps.includes(i)) to += .5 + rn();
    to *= .9998; e += (to - e) * .002; s = s * .985 + nz(); y[i] = s * e * min(1, (n - i) / 12000);
  }
  return peak(filt(y, 'hp', 30, .7, sr, 0));
}
// Church bell with strike note g (196 Hz): [ratio, level, seconds to -60 dB]; each partial is a slightly split pair, which gives the slow beat.
function bell() {
  const sr = 16000, y = new Float32Array(10 * sr);
  for (const [r, a, t60] of [[.5, .42, 16], [1, .5, 10], [1.195, .85, 9], [1.5, .22, 6], [2, 1, 5.5], [2.52, .3, 3], [2.99, .5, 2.6], [4.16, .34, 1.5], [5.43, .2, .9], [6.8, .12, .6]]) {
    ping(y, 0, 196 * r, t60 / 6.9, a * .62, sr); ping(y, 5 * rn(), 196 * r + .25 + .5 * rn(), t60 / 6.9, a * .38, sr);
  }
  burst(y, 0, .008, .5, .35);
  for (let i = 0; i < 3 * sr; i++) y[y.length - 1 - i] *= i / (3 * sr);
  return peak(y);
}
// Street reverb: a few house-front echoes, then a short tail that darkens.
function streetIR(sr) {
  return [0, 1].map(c => {
    const n = .75 * sr | 0, y = new Float32Array(n);
    let s = 0;
    for (let i = .012 * sr | 0; i < n; i++) { const t = i / sr; s += (nz() - s) * (.75 * exp(-t * 4) + .08); y[i] = s * exp(-t * 8.5) * (1 - exp(-(t - .01) * 60)); }
    for (const [ms, a] of [[13, .5], [21, .42], [34, .34], [47, .22], [71, .16]]) y[(ms + c * 3.1) / 1000 * sr | 0] += a;
    return y;
  });
}
const impacts = {
  wall: () => shot(.9, y => {
    ping(y, 0, 58, .07, 1); ping(y, 0, 117, .04, .7); burst(y, 0, .05, .9, .16); burst(y, 60, .018, .7, .6);
    for (let i = 0; i < 16; i++) { const at = (.05 + .6 * rn() ** 1.6) * SR; burst(y, at, .004 + .008 * rn(), .16 * rn(), .4); ping(y, at, 400 + 1300 * rn(), .006, .12 * rn()); }
  }),
  car: () => shot(1, y => {
    ping(y, 0, 72, .05, .9); burst(y, 0, .045, .8, .3);
    [180, 317, 523, 811, 1290, 1873, 2650].forEach((f, i) => ping(y, i * 11, f, .085 / (1 + i * .25), .5 / (1 + i * .3)));
    for (let i = 0; i < 18; i++) ping(y, (.04 + .55 * rn() ** 1.5) * SR, 2600 + 3600 * rn(), .01 + .02 * rn(), .13 * rn());
  }),
  boom: () => shot(1.6, y => {                    // a heavy landing: the ground, then falling rubble
    for (let i = 0; i < 1.2 * SR; i++) { const t = i / SR; y[i] += Math.sin(TAU * (30 * t + 70 * (1 - exp(-t * 9)) / 9)) * exp(-t * 4.2) * 1.1; } burst(y, 0, .09, 1, .14); burst(y, 0, .02, .8, .45);
    for (let i = 0; i < 26; i++) { const at = (.12 + 1.2 * rn() ** 1.5) * SR; burst(y, at, .004 + .010 * rn(), .13 * rn(), .35); ping(y, at, 700 + 2200 * rn(), .004, .07 * rn()); }
  }),
  splash: () => shot(1.1, y => { let a = 0, b = 0; for (let i = 0; i < 1.05 * SR; i++) { const t = i / SR; a += (nz() - a) * (.10 + .32 * exp(-t * 7)); b += (a - b) * .03; y[i] += (a - b) * 1.5 * min(1, t * 45) * exp(-t * 4.6) * min(1, (1.05 - t) * 12); } for (let i = 0; i < 26; i++) { const at = (.03 + .8 * rn() ** 1.5) * SR; ping(y, at, 380 + 1100 * rn(), .010 + .014 * rn(), .10 * rn()); } }),
  crunch: () => shot(.7, y => { ping(y, 0, 105, .04, .8); burst(y, 0, .03, .8, .22); for (let i = 0; i < 34; i++) { const at = (.004 + .42 * rn() ** 1.9) * SR; burst(y, at, .002 + .007 * rn(), .55 * rn() ** 2, .35 + .4 * rn()); ping(y, at, 500 + 1900 * rn(), .003, .10 * rn()); } }),
  rewind: () => shot(1.5, y => { let ph = 0, v = 0; for (let i = 0; i < 1.35 * SR; i++) { const t = i / SR, f = t < .30 ? 900 - 1900 * t : 330 + 260 * (t - .30), e = t < .30 ? t / .30 : Math.exp(-(t - .30) * 2.6); ph += f / SR; v += (nz() - v) * (.05 + .25 * e); y[i] += e * (.30 * Math.sin(6.2832 * ph) * (.6 + .4 * Math.sin(6.2832 * 31 * t)) + .75 * v); } for (let i = 0; i < 9; i++) ping(y, (.30 - .30 * (i / 9) ** 1.6) * SR, i % 2 ? 2100 : 2700, .006, .5); ping(y, .30 * SR, 98, .30, .9); }),
  magnet: () => shot(.9, y => { for (let i = 0; i < .85 * SR; i++) { const t = i / SR, e = Math.sin(Math.PI * min(1, t / .85)) ** .7, f = 55 + 60 * t; y[i] += e * (.5 * Math.sin(6.2832 * f * t) + .3 * Math.sign(Math.sin(6.2832 * 2 * f * t)) * .5 + .16 * Math.sin(6.2832 * 7 * f * t) * Math.sin(6.2832 * 13 * t)); } ping(y, 0, 82, .2, .5); }),
  boing: () => shot(.6, y => { for (let i = 0; i < .55 * SR; i++) { const t = i / SR, f = 150 + 190 * t + 26 * Math.sin(t * 95) * Math.exp(-t * 5); y[i] += Math.exp(-t * 6.5) * (.7 * Math.sin(6.2832 * f * t) + .25 * Math.sin(12.566 * f * t)); } burst(y, 0, .004, .3, .5); }),
  stilt: () => shot(.16, y => { ping(y, 0, 235, .016, .8); ping(y, 0, 610, .007, .35); burst(y, 0, .003, .3, .35); }),
  oom: () => shot(.5, y => { for (const [f, a] of [[73.4, .8], [146.8, .42], [220, .22], [293, .10]]) for (let i = 0; i < .40 * SR; i++) { const t = i / SR; y[i] += a * Math.sin(6.2832 * f * t) * min(1, t / .012) * Math.exp(-t * 7); } burst(y, 0, .020, .5, .10); ping(y, 0, 58, .05, .7); }),
  pah: () => shot(.34, y => { for (const f of [293.7, 370, 440]) for (const [m, a] of [[1, .34], [2, .22], [3, .13], [4, .07]]) for (let i = 0; i < .26 * SR; i++) { const t = i / SR; y[i] += a * Math.sin(6.2832 * f * m * t) * min(1, t / .010) * Math.exp(-t * 13); } burst(y, 0, .010, .22, .9); }),
  pop: () => shot(.8, y => { burst(y, 0, .030, 1, .5); ping(y, 0, 92, .05, .9); ping(y, 0, 340, .012, .5); for (let i = 0; i < 26; i++) burst(y, (.04 + .5 * rn() ** 1.5) * SR, .002, .10 * rn(), .9); }),
  shade: () => shot(.7, y => { let v = 0, u = 0, ph = 0; for (let i = 0; i < .66 * SR; i++) { const t = i / SR, e = Math.sin(Math.PI * t / .66), n = nz(); ph += (150 - 90 * t) / SR; v += (n - v) * (.20 - .16 * t); u += (v - u) * .015; y[i] += e * ((v - u) * 1.3 + .28 * Math.sin(6.2832 * ph) * (.6 + .4 * Math.sin(t * 60))); } }),
  swallow: () => shot(2.2, y => { let ph = 0, v = 0; for (let i = 0; i < 2.1 * SR; i++) { const t = i / SR, e = Math.min(1, t * 5) * Math.min(1, (2.1 - t) * 1.6); ph += (120 * Math.exp(-t * 1.5) + 26) / SR; v += (nz() - v) * (.02 + .02 * Math.sin(t * 17)); y[i] += e * (.75 * Math.sin(6.2832 * ph) + .25 * Math.sin(6.2832 * 1.5 * ph + 1) + 1.6 * v); } }),
  erupt: () => shot(1.6, y => { let ph = 0, v = 0; for (let i = 0; i < 1.5 * SR; i++) { const t = i / SR, e = Math.exp(-t * 2.8); ph += (34 + 130 * t) / SR; v += (nz() - v) * (.07 + .25 * Math.exp(-t * 5)); y[i] += e * (.9 * Math.sin(6.2832 * ph) + 1.1 * v); } burst(y, 0, .01, .5, .9); }),
  brush: () => shot(.45, y => { let v = 0, u = 0; for (let i = 0; i < .42 * SR; i++) { const t = i / SR, e = Math.sin(Math.PI * Math.min(1, t / .42)) ** .6, n = nz(); v += (n - v) * (.10 + .55 * t); u += (v - u) * .02; y[i] += e * (v - u) * 1.5 * (.75 + .25 * Math.sin(t * 330)); } }),
  scribble: () => shot(1.1, y => { let l = 0; for (let i = 0; i < 1.05 * SR; i++) { const t = i / SR, s = Math.abs(Math.sin(t * 24 + Math.sin(t * 9) * 1.5)), n = nz(); y[i] += (n - l) * s * .55 * Math.min(1, t * 12) * Math.min(1, (1.05 - t) * 6); l = n * .6; } }),
  rustle: () => shot(.4, y => { let g = 0, l = 0; for (let i = 0; i < .36 * SR; i++) { const t = i / SR; if (rn() < .004) g = .3 + .7 * rn(); g *= .9985; const n = nz(); y[i] += (n - l) * g * Math.sin(Math.PI * t / .36) * .8; l = n; } }),
  fold: () => shot(2.5, y => { let g = 0, l = 0, v = 0, ph = 0; for (let i = 0; i < 2.35 * SR; i++) { const t = i / SR, e = Math.sin(Math.PI * Math.min(1, t / 2.35)) ** .7; if (rn() < .0022) g = .25 + .75 * rn(); g *= .9990; const n = nz(); ph += (38 + 26 * t) / SR; v += (n - v) * .03; y[i] += e * ((n - l) * g * .75 + .5 * Math.sin(6.2832 * ph) + 1.1 * v); l = n; } burst(y, 2.15 * SR, .02, .5, .7); }),
  whirl: () => shot(3.2, y => { let g = 0, l = 0, v = 0; for (let i = 0; i < 3.1 * SR; i++) { const t = i / SR, e = Math.min(1, t * 4) * Math.exp(-Math.max(0, t - 1.6) * 2.2); if (rn() < .006) g = .2 + .5 * rn(); g *= .998; const n = nz(); v += (n - v) * (.05 + .04 * Math.sin(t * 38)); y[i] += e * ((n - l) * g * .55 + v * 1.5); l = n; } }),
  jingle: () => shot(.9, y => { for (let i = 0; i < 14; i++) { const t = .05 * i + .02 * rn(); ping(y, t * SR, 3100 + 1500 * rn(), .030, .35 * (1 - t)); ping(y, t * SR, 5200 + 1200 * rn(), .018, .2 * (1 - t)); } }),
  freeze: () => shot(1.5, y => { let t = 0; [.05, .075, .11, .16, .23, .33, .46].forEach((d, i) => { ping(y, t * SR, i % 2 ? 1900 : 2500, .007, .8 - .07 * i); ping(y, t * SR, i % 2 ? 880 : 1150, .014, .4); burst(y, t * SR, .002, .4, .8); t += d; }); ping(y, 0, 66, .5, .5); }),
  thaw: () => shot(1.2, y => { let t = 0; [.20, .14, .10, .07, .05, .04, .03, .03].forEach((d, i) => { ping(y, t * SR, i % 2 ? 1900 : 2500, .007, .35 + .06 * i); burst(y, t * SR, .002, .3, .8); t += d; }); for (const [f, a] of [[196, .7], [294, .45], [392, .35], [587, .2]]) ping(y, t * SR, f, .16, a); }),
  tock: () => shot(.12, y => { ping(y, 0, 2100, .006, .7); ping(y, 0, 940, .012, .5); burst(y, 0, .002, .3, .8); }),
  cog: () => shot(.4, y => { for (let i = 0; i < 4; i++) { ping(y, i * .030 * SR, 1500 + 240 * i, .020, .5); burst(y, i * .030 * SR, .002, .25, .9); } ping(y, 0, 460, .03, .5); }),
  hoof: () => shot(.18, y => { ping(y, 0, 540, .010, .8); ping(y, 0, 1180, .005, .35); ping(y, .002 * SR, 210, .018, .5); burst(y, 0, .005, .4, .4); }),
  gong: () => shot(2.8, y => { for (const [f, d, a] of [[92, .75, .9], [138.6, .62, .55], [193, .50, .45], [194.4, .50, .35], [287, .36, .32], [409, .24, .22], [652, .14, .16], [931, .08, .10]]) ping(y, 0, f, d, a); burst(y, 0, .010, .35, .35); }),
  geyser: () => shot(1.9, y => { let a = 0, b = 0; for (let i = 0; i < 1.8 * SR; i++) { const t = i / SR, e = min(1, t * 9) * exp(-max(0, t - .35) * 3.1); a += (nz() - a) * (.06 + .42 * min(1, t * 4) * exp(-t * .9)); b += (a - b) * .02; y[i] += (a - b) * 1.35 * e * min(1, (1.8 - t) * 8) + Math.sin(TAU * (38 * t + 3 * (1 - exp(-t * 8)))) * .55 * exp(-t * 6); } for (let i = 0; i < 40; i++) { const at = (.25 + 1.4 * rn()) * SR; ping(y, at, 500 + 1500 * rn(), .008 + .010 * rn(), .07 * rn()); } }),
  thud: () => shot(.45, y => { ping(y, 0, 74, .05, 1); ping(y, 0, 128, .03, .5); burst(y, 0, .035, .5, .10); }),
  pew: () => shot(.42, y => { let p = 0; for (let i = 0; i < .40 * SR; i++) { const t = i / SR, f = 330 + 2500 * Math.exp(-t * 13); p += f / SR * 6.283185307; y[i] += (Math.sin(p) + .35 * Math.sin(2 * p + .6 * Math.sin(p * .5))) * .62 * min(1, t * 700) * Math.exp(-t * 7.5) * min(1, (.40 - t) * 30); } }),
  gun: () => shot(.22, y => { burst(y, 0, .006, 1, .8); burst(y, .002, .030, .55, .35); ping(y, 0, 150, .025, .7); ping(y, .001, 92, .035, .5); }),
  ignite: () => shot(1.0, y => { let a = 0; burst(y, 0, .05, .8, .3); for (let i = 0; i < .95 * SR; i++) { const t = i / SR; a += (nz() - a) * (.04 + .22 * min(1, t * 5)); y[i] += a * 1.5 * min(1, t * 14) * Math.exp(-t * 3.6); } }),
  crack: () => shot(2.6, y => {                 // the crack, then the sky rolling away
    burst(y, 0, .012, 1.1, .9); burst(y, .03, .05, .7, .5); burst(y, .09, .09, .5, .3); let a = 0, b = 0; for (let i = 0; i < 2.5 * SR; i++) { const t = i / SR, k = .02 + .10 * Math.exp(-t * 3); a += (nz() - a) * k; b += (a - b) * .06; y[i] += (a * 1.1 * Math.exp(-t * 2.4) + b * 3.2 * min(1, t * 6) * Math.exp(-t * 1.5)) * (.7 + .3 * Math.sin(t * 19 + 3 * Math.sin(t * 7))); } }),
  hook: () => shot(.50, y => { burst(y, 0, .010, .9, .5); ping(y, 0, 190, .020, .6); ping(y, 0, 96, .035, .6); let a = 0, p = 0; for (let i = 0; i < .46 * SR; i++) { const t = i / SR; a += (nz() - a) * .35; p += (34 + 60 * Math.exp(-t * 5)) / SR; y[i] += a * .55 * min(1, t * 60) * Math.exp(-t * 9) + (p % 1 < .12 ? .16 : 0) * nz() * Math.exp(-t * 5); } }),      // a dull shot, then the winch lets the rope run
  clank: () => shot(.6, y => { burst(y, 0, .006, .6, .8); [1180, 1763, 2510, 3390, 4620].forEach((f, i) => ping(y, i * 7, f, .060 / (1 + i * .35), .34 / (1 + i * .4))); ping(y, 0, 420, .02, .4); ping(y, .045 * SR, 1490, .03, .16); }),
  zap: () => shot(.45, y => { let p = 0; for (let i = 0; i < .42 * SR; i++) { const t = i / SR, g = Math.sin(t * 310) + Math.sin(t * 733) > .4 ? 1 : .15; p += (nz() - p) * .55; y[i] += (p * .5 + (((t * 118) % 1) - .5) * .35) * g * Math.exp(-t * 9) * min(1, t * 200); } }),
  grow: () => shot(1.1, y => { let v = 0, f = 0; for (let i = 0; i < 1.05 * SR; i++) { const t = i / SR, e = Math.sin(Math.PI * min(1, t / 1.05)) ** .7, hz = 74 - 30 * t + 5 * Math.sin(t * 38); f += hz / SR; v += (nz() - v) * .09; const s = 2 * (f % 1) - 1; y[i] += (s * .32 + (2 * ((f * 1.51) % 1) - 1) * .16 + v * 1.1) * e * (.75 + .25 * Math.sin(t * 160)); } }),
  jump: () => shot(.9, y => { ping(y, 0, 62, .06, .8); burst(y, 0, .03, .5, .2); let v = 0; for (let i = 0; i < .85 * SR; i++) { const t = i / SR, k = .05 + .22 * t; v += (nz() - v) * k; y[i] += v * Math.sin(Math.PI * min(1, t / .85)) ** 1.5 * .9; } }),
  light: () => shot(1, y => {
    for (const [at, a] of [[0, 1], [.17, .4], [.29, .26], [.38, .15]]) {
      [412, 688, 1131, 1717, 2489].forEach((f, i) => ping(y, at * SR + i * 5, f * (1 + nz() * .02), .11 / (1 + i * .4), a * .5 / (1 + i * .35)));
      burst(y, at * SR, .006, a * .6, .6);
    }
    ping(y, 0, 95, .05, .6);
  }),
  kerb: () => shot(.4, y => { ping(y, 0, 54, .055, 1); ping(y, 0, 96, .035, .6); burst(y, 0, .025, .45, .14); }),
  door: () => shot(.5, y => { burst(y, 0, .003, .35, .6); burst(y, .035 * SR, .004, .4, .5); ping(y, .04 * SR, 82, .045, 1); ping(y, .04 * SR, 147, .03, .5); burst(y, .04 * SR, .03, .5, .2); }),
  knock: () => shot(.9, y => { for (const [at, k] of [[0, .85], [.17, .8], [.34, 1]]) { ping(y, at * SR, 118, .035, k); ping(y, at * SR, 205, .022, .6 * k); ping(y, at * SR, 390, .010, .35 * k); burst(y, at * SR, .012, .5 * k, .22); } }),      // a fist on a wooden door, three times
  dial: () => shot(1.05, y => { for (let i = 0; i < 1.0 * SR; i++) { const t = i / SR; y[i] += Math.sin(TAU * 425 * t) * .5 * min(1, t * 200) * min(1, (1 - t) * 200); } }),
  tick: () => shot(.06, y => { ping(y, 0, 1850, .006, 1); ping(y, 0, 920, .009, .6); }),
  pop0: () => shot(.22, y => { ping(y, 0, 105, .02, 1); burst(y, 0, .012, .8, .3); burst(y, .02 * SR, .02, .25, .2); }),
  pop1: () => shot(.22, y => { ping(y, 0, 142, .015, 1); burst(y, 0, .008, .9, .45); burst(y, .031 * SR, .014, .5, .3); }),
  pop2: () => shot(.22, y => { ping(y, 0, 84, .024, 1); burst(y, 0, .018, .6, .2); }),
};

// ---------------------------------------------------------------- graph helpers

const node = (ctx, type, out, set = {}) => {
  const n = ctx['create' + type]();
  for (const k in set) if (n[k] instanceof Object && 'value' in n[k]) n[k].value = set[k]; else n[k] = set[k];
  if (out) n.connect(out.node || out);
  return n;
};
const gain = (ctx, v, out) => node(ctx, 'Gain', out, { gain: v });
// Filter coefficients once per block instead of once per sample.
const kRate = n => { for (const k of ['frequency', 'Q', 'gain', 'pan']) if (n[k] && 'automationRate' in n[k]) n[k].automationRate = 'k-rate'; return n; };
const biquad = (ctx, type, frequency, Q, out, g = 0) => kRate(node(ctx, 'BiquadFilter', out, { type, frequency, Q, gain: g }));
const bufferOf = (ctx, ch, sr = SR) => { const b = ctx.createBuffer(ch.length, ch[0].length, sr); ch.forEach((y, i) => b.copyToChannel(y, i)); return b; };
const looped = (ctx, buffer, out, rate = 1) => { const s = node(ctx, 'BufferSource', out, { buffer, loop: true, playbackRate: rate }); s.start(ctx.currentTime + .02, buffer.duration * rn()); return s; };

class Knob {                                       // moves a parameter smoothly and only when it really changed
  constructor(param) { this.p = param; this.v = param.value; if (param.automationRate === 'a-rate') param.automationRate = 'k-rate'; }      // gliding once per block, not once per sample
  to(v, t, tau = .06) { if (abs(v - this.v) > .003 * abs(v + this.v)) { this.v = v; this.p.setTargetAtTime(v, t, tau); } }
}
class Layer {                                      // a gain that leaves the graph, with everything that feeds it, while it is silent
  constructor(ctx, out) { this.node = gain(ctx, 0); this.k = new Knob(this.node.gain); this.out = out.node || out; this.on = false; this.until = 0; }
  to(v, t, tau = .08) {
    if (v > .0005) { this.until = t + 1 + tau * 8; if (!this.on) { this.on = true; this.node.connect(this.out); } }
    else { v = 0; if (this.on && t > this.until) { this.on = false; this.node.disconnect(); } }
    this.k.to(v, t, tau);
  }
}

// ---------------------------------------------------------------- radio: harmony and melody

const rng = a => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const pick = (r, a) => a[floor(r() * a.length)];
const MAJOR = [0, 2, 4, 5, 7, 9, 11], MOVES = [-5, -4, -3, -2, -2, -1, 1, 2, 2, 3, 4, 5];
const QUAL = {                                     // upper structure in semitones, the bass plays the root
  M9: [4, 7, 11, 14], M69: [4, 7, 9, 14], m7: [3, 7, 10], m9: [3, 7, 10, 14], m11: [3, 10, 14, 17], m6: [3, 7, 9, 14], '13': [4, 10, 14, 21],
  sus: [5, 10, 14], alt: [4, 10, 15, 20], '7b9': [4, 7, 10, 13], o: [3, 6, 9], h: [3, 6, 10],
};
// Voicing: all tones in one octave around `mid`, so common tones stay and the rest move by step.
function chordOf(key, [deg, q], mid) {
  const root = mod(key + deg, 12), lo = mid - 6, v = QUAL[q].map(i => lo + mod(root + i - lo, 12)).sort((a, b) => a - b);
  if (v[1] - v[0] === 1) v.push(v.shift() + 12);
  const n = v.length;
  if (v[n - 1] - v[n - 2] === 1) v.unshift(v.splice(n - 2, 1)[0] - 12);
  return { root, v, pcs: [root, ...QUAL[q].map(i => mod(root + i, 12))] };
}
const low = (pc, lo) => lo + mod(pc - lo, 12);
// Nearest note that suits the chord; passing notes may also come from the key unless they rub a semitone above a chord tone.
function fit(m, chord, key, strong) {
  for (let k = 0; k < 7; k++) for (const n of [m - k, m + k]) {
    if (chord.pcs.includes(mod(n, 12)) || (!strong && MAJOR.includes(mod(n - key, 12)) && !chord.pcs.includes(mod(n - 1, 12)))) return n;
  }
  return m;
}
// Two-bar phrases in the order a a b a: same rhythm and contour, refitted to the chords below.
function melody(r, key, chords, per, cells, lo, hi, rest) {
  const motif = () => ({ cell: pick(r, cells), mv: Array.from({ length: 12 }, () => pick(r, MOVES)) });
  const out = new Array(chords.length * per).fill(null), a = motif(), b = motif(), mid = (lo + hi) / 2;
  for (let ph = 0; ph * 2 < chords.length; ph++) {
    const m = ph % 4 === 2 ? b : a;
    if (ph % 4 === 1 && r() < rest) continue;
    let x = mid + [0, -2, 4, -1][ph % 4] + (r() - .5) * 2, prev = 0;
    m.cell.forEach((s, i) => {
      const at = ph * 2 * per + s, d = min((m.cell[i + 1] ?? 2 * per) - s, per);
      const strong = d >= per * .375 || s % (per / 2) === 0 || i === m.cell.length - 1;
      const c = chords[min(chords.length - 1, floor((at + (s % per === per - 1 ? 1 : 0)) / per))];
      x += m.mv[i]; if (x > hi) x = 2 * hi - x; if (x < lo) x = 2 * lo - x;
      let n = fit(round(x), c, key, strong);
      if (n === prev && r() < .75) n = fit(n + (m.mv[i] < 0 ? -3 : 3), c, key, strong);
      prev = n; out[at] = { n, d, v: .72 + .28 * r() };
    });
  }
  return out;
}

// ---------------------------------------------------------------- radio: instruments

const hz = m => 440 * 2 ** ((m - 69) / 12);
// Notes are levelled over their first quarter second, otherwise short ones would come out far too loud.
const struck = y => scale(.1 / rmsOf(y.subarray(0, SR / 4)), [y]);
const fadeEnd = (y, s) => { const n = s * SR | 0; for (let i = 0; i < n; i++) y[y.length - 1 - i] *= i / n; return y; };
// Electric piano: 1:1 FM for the bark plus a short high tine.
function tine(m) {
  const y = zeros(2.3), w = TAU * hz(m) / SR, hi = hz(m) * 14 < 9000 ? 14 : 7, d = 1 + hz(m) / 500;
  for (let i = 0; i < y.length; i++) {
    const t = i / SR, p = w * i, e = min(1, t / .003) * exp(-t * d);
    y[i] = e * sin(p + (.9 * exp(-t * 3.5) + .22) * sin(p)) + .11 * exp(-t * 16) * sin(p * hi);
  }
  return struck(fadeEnd(y, .25));
}
// Nylon guitar: plucked string (Karplus-Strong) with two body resonances.
function nylon(m) {
  const y = zeros(1.7), N = SR / hz(m), D = floor(N - .5), fr = N - .5 - D, n = ceilOdd(N), ex = new Float32Array(n);
  let s = 0, u = 0;
  for (let i = 0; i < n; i++) { s += (nz() - s) * .34; u += (s - u) * .34; ex[i] = u; }
  const g = pow(10, -3 * N / (SR * lerp(3, 1.5, (m - 45) / 30))), at = N * .22 | 0;
  for (let i = 0; i < y.length; i++) {
    let v = i < n ? ex[i] - (i >= at ? ex[i - at] : 0) : 0;
    if (i > D + 2) { const a = y[i - D], b = y[i - D - 1], c = y[i - D - 2]; v += g * .5 * ((1 - fr) * (a + b) + fr * (b + c)); }
    y[i] = v;
  }
  const b1 = filt(y.slice(), 'bp', 108, 1.2, SR, 0), b2 = filt(y.slice(), 'bp', 215, 1.6, SR, 0);
  for (let i = 0; i < y.length; i++) y[i] = (.8 * y[i] + .7 * b1[i] + .5 * b2[i]) * min(1, i / 70);
  struck(fadeEnd(y, .3));
  for (let i = 0; i < y.length; i++) y[i] = tanh(3.5 * y[i]) / 3.5;       // rounds off the pick
  return [y];
}
const ceilOdd = x => floor(x) + 1;
// Plain additive pluck: basses and the house lead.
function pluck(m, secs, amps, d0, dk, knock = 0) {
  const y = zeros(secs), f = hz(m);
  amps.forEach((a, i) => ping(y, 0, f * (i + 1) * (1 + i * i * .0003), 1 / (d0 + dk * i), a));
  if (knock) burst(y, 0, .012, knock, .08);
  for (let i = 0; i < 60; i++) y[i] *= i / 60;
  return struck(fadeEnd(y, .1));
}
// Flute: sustained loop with whole periods and breath noise.
function pipe(m) {
  const n = 1.5 * SR, y = new Float32Array(n), h = new Float32Array(n), f = round(hz(m) * 1.5) / 1.5;
  for (let i = 0; i < n; i++) {
    const p = TAU * f * i / SR, sh = 1 + .08 * sin(TAU * i / n * 7);
    y[i] = sin(p) + .3 * sh * sin(2 * p + .4) + .13 * sin(3 * p) + .04 * sin(4 * p); h[i] = nz();
  }
  filt(h, 'bp', f * 2, 1.2);
  const k = .11 * rmsOf(y) / rmsOf(h);
  for (let i = 0; i < n; i++) y[i] += h[i] * k;
  return level(y);
}
const saw = (p, dt) => { let v = 2 * p - 1; if (p < dt) { p /= dt; v -= p + p - p * p - 1; } else if (p > 1 - dt) { p = (p - 1) / dt; v -= p * p + p + p + 1; } return v; };   // polyBLEP
// Minor ninth chord as one sample, played in parallel the way the genre does; `sustain` gives a loopable pad.
function sawChord(root, secs, sustain) {
  const y = zeros(secs), n = y.length;
  (sustain ? [7, 10, 15, 19, 26] : [10, 12, 15, 19, 22, 26]).forEach((iv, k) => {
    for (const det of [-.004, .005]) {
      let f = hz(root + iv) * (1 + det); if (sustain) f = round(f * secs) / secs;          // whole cycles: no seam
      const dt = f / SR, a = k ? 1 : .8; let p = sustain ? 0 : rn();
      for (let i = 0; i < n; i++) { y[i] += a * saw(p, dt); p += dt; if (p >= 1) p--; }
    }
  });
  if (sustain) return level(filt(filt(y, 'lp', 900, .6), 'lp', 1600, .6));
  let s1 = 0, s2 = 0;
  for (let i = 0; i < n; i++) {                    // two-pole filter that closes after the attack
    const t = i / SR, c = 1 - exp(-TAU * (260 + 2400 * exp(-t * 9)) / SR);
    s1 += (y[i] - s1) * c; s2 += (s1 - s2) * c; y[i] = s2 * min(1, t / .004) * exp(-t * 3.2);
  }
  return struck(fadeEnd(y, .1));
}
const kick = (f0, f1, sweep, decay, click) => shot(decay * 5, y => {
  let p = 0;
  for (let i = 0; i < y.length; i++) { const t = i / SR; p += TAU * (f0 + (f1 - f0) * exp(-t / sweep)) / SR; y[i] = tanh(1.6 * sin(p) * exp(-t / decay)) * min(1, t / .0015); }
  burst(y, 0, .002, click, .5);
});
const hat = (secs, decay, f, body = 0) => shot(secs, y => {
  for (let i = 0; i < y.length; i++) { const t = i / SR; y[i] = (nz() + body * (sin(i * 1.93) * sin(i * 2.71) + sin(i * 2.29))) * exp(-t / decay) * min(1, t / .0006); }
  filt(y, 'hp', f, .8, SR, 0);
});
const drums = {
  dustKick: () => kick(50, 165, .028, .085, .16),
  clubKick: () => kick(46, 210, .022, .1, .25),
  softKick: () => kick(56, 95, .02, .06, .02),
  snare: () => shot(.3, y => { burst(y, 0, .05, .5, .65); filt(y, 'hp', 700, .7, SR, 0); ping(y, 0, 186, .035, .55); ping(y, 0, 331, .02, .25); }),
  ghost: () => shot(.12, y => { burst(y, 0, .016, .5, .5); ping(y, 0, 205, .014, .4); }),
  clap: () => shot(.35, y => { for (const [ms, a] of [[0, .6], [9, .7], [19, .8]]) burst(y, ms / 1000 * SR, .004, a, .7); burst(y, .028 * SR, .055, .7, .6); filt(y, 'bp', 1450, .7, SR, 0); }),
  closed: () => hat(.09, .014, 6800, .35),
  open: () => hat(.32, .085, 6200, .4),
  shaker: () => shot(.11, y => { for (let i = 0; i < y.length; i++) y[i] = nz() * sin(PI * i / y.length) ** 2; filt(y, 'bp', 5600, .9, SR, 0); }),
  rim: () => shot(.09, y => { ping(y, 0, 1720, .009, 1); ping(y, 0, 512, .012, .7); burst(y, 0, .0015, .4, .8); }),
  conga: () => shot(.3, y => { ping(y, 0, 228, .055, 1); ping(y, 0, 372, .02, .3); burst(y, 0, .004, .35, .35); }),
};
const bank = (ctx, bases, make) => ({ bases, bufs: bases.map(m => bufferOf(ctx, make(m))) });
const crackle = () => {
  const y = zeros(5);
  for (let i = 0; i < 90; i++) burst(y, rn() * y.length, .0003 + .0012 * rn(), .25 + 3 * rn() ** 9, .5 + .4 * rn());
  let s = 0; for (let i = 0; i < y.length; i++) { s += (nz() - s) * .25; y[i] += s * .05; }
  return level(filt(y, 'hp', 350));
};

// ---------------------------------------------------------------- radio: bands

// A band composes one song at a time and schedules it step by step. Subclasses set `grid` and `swing` and fill `compose` and `tick`.
class Band {
  constructor(ctx, out, r) { this.ctx = ctx; this.r = r; this.out = new Layer(ctx, out); this.next = 0; this.pos = 0; this.bars = null; this.swing = 0; }
  schedule(t) {
    if (this.next < t) this.next = t + .05;        // frames stopped for a while: carry on from here
    while (this.next < t + .32) {
      if (!this.bars) { this.compose(); this.pos = floor((.12 + .4 * this.r()) * this.bars.length / 4) * 4 * this.per; }     // tune in somewhere inside the song
      else if (this.pos >= this.bars.length * this.per) { this.compose(); this.pos = 0; this.next += 1.4; }
      const s = this.pos % this.per;
      this.tick(this.next + (s & 1 ? this.swing * this.grid : 0), s, this.bars[floor(this.pos / this.per)]);
      this.next += this.grid; this.pos++;
    }
  }
  lay(form, sections) {                            // form: [section, bars, instruments]; every bar knows its chord and the next one
    this.bars = form.flatMap(([id, n, on]) => Array.from({ length: n }, (_, i) => { const k = i % sections[id].chords.length; return { c: sections[id].chords[k], mel: sections[id].mel, k, on, last: i === n - 1, i }; }));
    this.bars.forEach((b, i, a) => { b.nx = (a[i + 1] || b).c; });
  }
  hit(name, t, vel, out, rate = 1) {
    const s = this.ctx.createBufferSource(); s.buffer = this.kit[name]; s.playbackRate.value = rate;
    s.connect(gain(this.ctx, vel * (.9 + .2 * this.r()), out)); s.start(t);
  }
  notes(bk, list, t, dur, vel, out, strum = 0, rel = .07, attack = 0, vib = null) {
    const g = gain(this.ctx, attack ? 0 : vel, out);
    if (attack) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + attack); }
    g.gain.setTargetAtTime(0, t + dur, rel);
    for (let i = 0; i < list.length; i++) {
      let b = 0; for (let k = 1; k < bk.bases.length; k++) if (abs(list[i] - bk.bases[k]) < abs(list[i] - bk.bases[b])) b = k;
      const s = this.ctx.createBufferSource(); s.buffer = bk.bufs[b]; s.playbackRate.value = 2 ** ((list[i] - bk.bases[b]) / 12);
      if (vib && s.detune) vib.connect(s.detune);
      s.loop = !!bk.loop; s.connect(g); s.start(t + i * strum); s.stop(t + dur + rel * 7);
    }
  }
  echo(time, back, tone, out) {
    const d = this.ctx.createDelay(1); d.delayTime.value = time;
    const lp = biquad(this.ctx, 'lowpass', tone, 0, d); d.connect(gain(this.ctx, back, lp)); d.connect(out.node || out);
    return lp;
  }
  duck(g, depth, t) { g.gain.setTargetAtTime(depth, t, .008); g.gain.setTargetAtTime(1, t + .07, .09); }
}

class LoFi extends Band {
  constructor(ctx, out, r) {
    super(ctx, out, r); this.per = 16;
    const tape = biquad(ctx, 'lowpass', 6200, 0, this.out);
    this.keys = gain(ctx, 1); this.beat = gain(ctx, 1, tape); this.lead = gain(ctx, 1, tape);
    const wow = ctx.createDelay(.05); wow.delayTime.value = .012; this.keys.connect(wow); wow.connect(tape);
    const lfo = node(ctx, 'Oscillator', gain(ctx, .0011, wow.delayTime), { frequency: .55 }); lfo.start();        // worn tape: about 7 cents of drift
    this.lead.connect(this.echo(.41, .34, 2200, tape));
    looped(ctx, bufferOf(ctx, crackle()), gain(ctx, .07, tape));
    this.ep = bank(ctx, [47, 57, 67, 77], tine); this.gtr = bank(ctx, [62, 74], nylon);
    this.low = bank(ctx, [36, 44], m => pluck(m, 1.5, [1, .75, .5, .28, .16, .08], 2, 1.5, .5));
    this.kit = {}; for (const k of ['dustKick', 'snare', 'ghost', 'closed', 'open', 'rim']) this.kit[k] = bufferOf(ctx, drums[k]());
  }
  compose() {
    const r = this.r, key = floor(r() * 12);
    const prog = [
      [[2, 'm9'], [7, '13'], [0, 'M9'], [9, 'm9']], [[5, 'M9'], [4, 'm7'], [2, 'm9'], [0, 'M9']], [[5, 'M9'], [4, 'alt'], [9, 'm9'], [7, 'm9']],
      [[0, 'M9'], [9, 'm9'], [2, 'm9'], [7, 'sus']], [[9, 'm9'], [2, 'm11'], [5, 'M9'], [4, 'alt']], [[2, 'm9'], [1, '13'], [0, 'M9'], [9, 'alt']], [[5, 'M9'], [5, 'm6'], [4, 'm7'], [9, 'm9']],
    ];
    this.grid = 15 / (70 + 14 * r()); this.swing = .14 + .14 * r();
    const cells = [[0, 3, 6, 10, 20, 23], [4, 6, 7, 10, 18], [2, 4, 7, 10, 22, 26], [6, 8, 11, 14, 16, 24], [0, 2, 3, 7, 19, 22, 26], [3, 6, 8, 18, 19, 22]];
    const sec = () => { const p = prog.splice(floor(r() * prog.length), 1)[0], chords = [...p, ...p].map(c => chordOf(key, c, 61)); return { chords, mel: melody(r, key, chords, 16, cells, 69, 84, .5) }; };
    const S = { A: sec(), B: sec() };
    this.lay(pick(r, [
      [['A', 4, 'c'], ['A', 8, 'cdb'], ['A', 8, 'cdbm'], ['B', 8, 'cdb'], ['A', 4, 'cm'], ['A', 8, 'cdbm'], ['B', 8, 'cdbm'], ['A', 4, 'cb']],
      [['A', 4, 'cd'], ['A', 8, 'cdbm'], ['B', 8, 'cdb'], ['B', 8, 'cdbm'], ['A', 8, 'cdbm'], ['B', 4, 'cb'], ['A', 8, 'cdbm'], ['A', 4, 'cm']],
      [['B', 4, 'cb'], ['A', 8, 'cdb'], ['B', 8, 'cdbm'], ['A', 8, 'cdbm'], ['A', 4, 'db'], ['B', 8, 'cdbm'], ['A', 8, 'cdbm'], ['B', 4, 'c']],
    ]), S);
    this.kicks = pick(r, [[0, 7, 10], [0, 10], [0, 3, 10], [0, 7, 8], [0, 6, 10, 13]]);
    const hands = [[[0, 9, 1], [10, 5, .5]], [[0, 6, 1], [7, 7, .6]], [[0, 14, 1]], [[0, 3, .9], [3, 4, .6], [10, 5, .7]], [[0, 5, 1], [6, 3, .55], [11, 4, .65]]];
    this.comp = [pick(r, hands), pick(r, hands)];
    this.walk = pick(r, [[[0, 0], [10, 7]], [[0, 0], [7, 0], [10, 0], [14, 99]], [[0, 0], [6, 12], [10, 7], [15, 99]], [[0, 0], [3, 0], [11, 99]]]);     // 99: lead into the next root
    this.solo = r() < .5 ? this.ep : this.gtr; this.side = r() < .3 ? 'rim' : 'snare'; this.busy = r();
  }
  tick(t, s, b) {
    const r = this.r, g = this.grid, j = () => t + r() * .009;
    if (b.on.includes('d') && !(b.last && s > 11 && b.i > 3 && this.busy < .6)) {
      if (this.kicks.includes(s) || (s === 15 && b.k % 4 === 3 && r() < .4)) { this.hit('dustKick', j(), s ? .42 : .52, this.beat); this.duck(this.keys, .72, t); }
      if (s === 4 || s === 12) this.hit(this.side, t + .008 + r() * .008, .42, this.beat, .95);
      else if (r() < .07 + .08 * this.busy && s & 1) this.hit('ghost', j(), .09, this.beat);
      if (!(s & 1)) this.hit(s === 14 && b.k & 1 && r() < .5 ? 'open' : 'closed', j(), s % 4 ? .13 : .08, this.beat, .9);
      else if (r() < .18 * this.busy) this.hit('closed', j(), .05, this.beat, .95);
    }
    if (b.on.includes('c')) for (const [at, d, v] of this.comp[b.k & 1]) if (at === s && (at === 0 || r() < .88)) this.notes(this.ep, b.c.v, j(), d * g, .5 * v * (.9 + .2 * r()), this.keys, .011, .12);
    if (b.on.includes('b')) for (let i = 0; i < this.walk.length; i++) {
      const [at, iv] = this.walk[i]; if (at !== s) continue;
      const n = iv === 99 ? low(b.nx.root, 32) + (r() < .5 ? -1 : 1) : low(b.c.root, 32) + iv, end = (this.walk[i + 1] || [16])[0];
      this.notes(this.low, [n], j(), min(end - at, 7) * g * .9, 1.05 * (s ? .8 : 1), this.beat, 0, .04);
    }
    const m = b.on.includes('m') && b.mel[b.k * 16 + s];
    if (m) this.notes(this.solo, [m.n], j(), m.d * g * .95, .62 * m.v, this.lead, 0, .15);
  }
}

class House extends Band {
  constructor(ctx, out, r) {
    super(ctx, out, r); this.per = 16; this.swing = .1;
    this.pump = gain(ctx, 1, this.out); this.beat = gain(ctx, 1, this.out);
    this.tone = biquad(ctx, 'lowpass', 1200, 3, this.pump); this.stab = gain(ctx, 1, this.tone);
    const e = this.echo(.369, .5, 2400, this.pump); this.send = gain(ctx, .45, e); this.tone.connect(this.send);
    this.lead = gain(ctx, 1, this.pump); this.lead.connect(e);
    this.chord = bank(ctx, [57], m => sawChord(m, 1, false)); this.pad = bank(ctx, [57], m => sawChord(m, 3, true)); this.pad.loop = true;
    this.low = bank(ctx, [36], m => pluck(m, .9, [1, .85, .55, .4, .28, .18, .1], 2.4, 2.6));
    this.pl = bank(ctx, [72, 84], m => pluck(m, .7, [1, .22, .3, .06], 7, 6));
    this.air = bufferOf(ctx, [whiteLoop(SR)[0]]);
    this.kit = {}; for (const k of ['clubKick', 'clap', 'closed', 'open', 'shaker', 'conga', 'rim']) this.kit[k] = bufferOf(ctx, drums[k]());
  }
  compose() {
    const r = this.r, key = floor(r() * 12), off = pick(r, [[0, 0, -4, -2], [0, 0, 3, -2], [0, 5, 0, 3], [0, 0, -2, -2], [0, 3, 5, 3]]), each = pick(r, [1, 2]);
    this.grid = 15 / (120 + 3 * r()); this.send.gain.setTargetAtTime(.3 + .25 * r(), this.ctx.currentTime, .5);
    const chords = Array.from({ length: 8 }, (_, i) => { const o = off[floor(i / each) % 4]; return { root: mod(key + o, 12), sh: low(key, 52) + o - 57 }; });
    this.lay(pick(r, [
      [['A', 8, 'kh'], ['A', 8, 'khob'], ['A', 16, 'khocbs'], ['A', 8, 'khocbsg'], ['A', 8, 'pslr'], ['A', 16, 'khocbsgl'], ['A', 8, 'khogb'], ['A', 16, 'khocbsgp'], ['A', 8, 'khog']],
      [['A', 8, 'khs'], ['A', 16, 'khocbs'], ['A', 8, 'pbr'], ['A', 16, 'khocbsg'], ['A', 8, 'khogl'], ['A', 8, 'plr'], ['A', 16, 'khocbsgl'], ['A', 8, 'khob']],
    ]), { A: { chords } });
    this.stabs = pick(r, [[0, 3, 6, 11], [2, 5, 10], [3, 6, 10, 14], [0, 6, 10], [2, 7, 10, 15], [0, 3, 8, 11]]);
    this.bass = new Array(16).fill(null);
    for (const s of [2, 3, 6, 7, 10, 11, 14, 15]) if (r() < .62) this.bass[s] = pick(r, [0, 0, 0, 0, 7, 10, 12, 3]);
    this.bass[pick(r, [2, 3])] = 0; this.bass[pick(r, [10, 11])] = 0;
    this.arp = Array.from({ length: pick(r, [5, 6, 7, 10]) }, () => r() < .62 ? pick(r, [0, 3, 7, 10, 12, 14, 15, 19]) : null);        // odd length drifts against the bar
    this.congas = Array.from({ length: 16 }, (_, i) => i % 4 && r() < .4 ? pick(r, [1, 1, .74, 1.28]) : 0); this.phase = r() * 6; this.n = 0;
  }
  tick(t, s, b) {
    const r = this.r, g = this.grid, on = b.on; this.n++;
    if (s === 0) this.tone.frequency.setTargetAtTime(on.includes('r') ? 500 + b.i * 330 : 1500 + 900 * sin(this.phase + this.n / 16 * TAU / 24), t, .6);        // slow filter ride, rising through a break
    if (on.includes('k') && s % 4 === 0 && !(b.last && s === 12 && b.i > 7)) { this.hit('clubKick', t, .74, this.beat); this.duck(this.pump, .4, t); }
    if (on.includes('h')) { this.hit('shaker', t, s % 4 === 2 ? .15 : s & 1 ? .07 : .1, this.beat); if (s & 1 && r() < .2) this.hit('closed', t, .06, this.beat); }
    if (on.includes('o') && s % 4 === 2) this.hit('open', t, .19, this.beat, .96);
    if (on.includes('c') && (s === 4 || s === 12)) this.hit('clap', t, .36, this.beat);
    if (on.includes('g') && this.congas[s]) this.hit('conga', t, .16 + .08 * r(), this.beat, this.congas[s]);
    if (on.includes('b') && this.bass[s] !== null && !(b.i % 4 === 3 && s === 14)) this.notes(this.low, [low(b.c.root, 33) + this.bass[s]], t, g * 1.5, 1.5, this.pump, 0, .03);
    if (on.includes('s') && (this.stabs.includes(s) || (b.i % 4 === 3 && s === 13)) && r() < .95) this.notes(this.chord, [57 + b.c.sh], t, g * 3, 1.15 * (.75 + .25 * r()), this.stab, 0, .12);
    if (on.includes('p') && s === 0) this.notes(this.pad, [57 + b.c.sh], t, g * 16, .5, this.pump, 0, .25, g * 8);
    const a = on.includes('l') && this.arp[this.n % this.arp.length];
    if (typeof a === 'number') this.notes(this.pl, [low(b.c.root, 67) + a], t, g * 1.2, .4 + .25 * r(), this.lead, 0, .06);
    if (on.includes('r') && b.last && s === 0) {
      const f = biquad(this.ctx, 'bandpass', 500, 1.5, null), v = gain(this.ctx, 0, this.beat), n = node(this.ctx, 'BufferSource', f, { buffer: this.air, loop: true });
      f.connect(v); f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(6500, t + 15.5 * g);
      v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(.5, t + 15.5 * g); v.gain.setTargetAtTime(0, t + 15.6 * g, .02); n.start(t); n.stop(t + 17 * g);
    }
  }
}

class Bossa extends Band {
  constructor(ctx, out, r) {
    super(ctx, out, r); this.per = 8; this.swing = .03;
    this.dry = gain(ctx, 1, this.out); this.lead = gain(ctx, 1, this.out); this.lead.connect(gain(ctx, .4, this.echo(.27, .35, 2600, this.out)));
    this.vib = gain(ctx, 14); node(ctx, 'Oscillator', this.vib, { frequency: 4.9 }).start();                     // 14 cents
    this.gtr = bank(ctx, [48, 54, 60, 66], nylon); this.flute = bank(ctx, [70, 79], pipe); this.flute.loop = true;
    this.ep = bank(ctx, [69, 79], tine); this.low = bank(ctx, [35, 43], m => pluck(m, 1.6, [1, .7, .42, .22, .12, .06], 1.8, 1.6, .7));
    this.kit = {}; for (const k of ['softKick', 'shaker', 'rim', 'closed']) this.kit[k] = bufferOf(ctx, drums[k]());
  }
  compose() {
    const r = this.r, key = floor(r() * 12);
    const A = pick(r, [
      [[0, 'M9'], [9, 'm9'], [2, 'm9'], [7, '13'], [4, 'm7'], [9, '7b9'], [2, 'm9'], [7, '7b9']], [[0, 'M9'], [1, 'o'], [2, 'm9'], [7, '13'], [0, 'M9'], [5, 'm6'], [4, 'm7'], [9, '7b9']],
      [[2, 'm9'], [7, '13'], [0, 'M9'], [9, '7b9'], [2, 'm9'], [1, '13'], [0, 'M69'], [0, 'M69']], [[0, 'M9'], [7, 'm9'], [0, '13'], [5, 'M9'], [5, 'm6'], [4, 'm7'], [2, 'm9'], [7, '13']],
      [[9, 'm9'], [2, 'm9'], [7, '13'], [0, 'M9'], [5, 'M9'], [11, 'h'], [4, '7b9'], [9, 'm9']],
    ]), B = pick(r, [
      [[5, 'M9'], [10, '13'], [4, 'm7'], [9, '7b9'], [2, 'm9'], [7, '13'], [7, 'm9'], [0, '13']], [[9, 'm9'], [2, '13'], [9, 'm9'], [2, '13'], [2, 'm9'], [5, 'm6'], [4, 'm7'], [7, '7b9']],
      [[3, 'M9'], [3, 'M69'], [8, 'M9'], [8, 'M69'], [1, 'M9'], [1, 'M69'], [2, 'm9'], [7, '7b9']],
    ]);
    this.grid = 30 / (122 + 16 * r());
    const cells = [[0, 3, 4, 6, 10], [1, 2, 3, 6, 9, 11], [2, 3, 5, 7, 12], [0, 3, 6, 7, 10, 12], [3, 4, 6, 7, 11], [0, 2, 3, 5, 7], [1, 3, 5, 7, 10, 13]];
    const quick = [[0, 1, 2, 3, 5, 7, 9, 10], [1, 2, 3, 4, 6, 9, 11, 12], [0, 2, 3, 4, 5, 7, 10, 11, 13], [3, 4, 5, 6, 7, 10, 12]];
    const sec = (list, c, lo, hi) => { const chords = list.map(x => chordOf(key, x, 59)); return { chords, mel: melody(r, key, chords, 8, c, lo, hi, .15) }; };
    const S = { A: sec(A, cells, 69, 84), B: sec(B, cells, 72, 86), X: sec(A, quick, 67, 84), Y: sec(A, quick, 67, 86), Z: sec(B, quick, 69, 86) }, half = r() < .4;
    this.lay([['A', 4, 'gp'], ['A', 8, 'gpbf'], ['A', 8, 'gpbkf'], ['B', 8, 'gpbkf'], ['A', 8, 'gpbkf'], ['X', 8, 'gpbkv'], ...(half ? [] : [['Y', 8, 'gpbkv'], ['Z', 8, 'gpbk']]), ['B', 8, 'gpbkf'], ['A', 8, 'gpbkf'], ['A', 4, 'gb']], S);
    const end = this.bars[this.bars.length - 1]; end.c = end.nx = chordOf(key, [0, 'M69'], 59); this.bars[this.bars.length - 2].nx = end.c; end.on = 'e';
    this.comp = pick(r, [[0, 3, 6, 10, 12], [0, 3, 6, 9, 12, 15], [0, 2, 5, 7, 11, 13], [0, 3, 5, 8, 11, 14]]); this.clave = r() < .5 ? [0, 3, 6, 10, 13] : [2, 5, 8, 11, 14];
  }
  tick(t, s, b) {
    const r = this.r, g = this.grid, k = s + (b.i & 1) * 8, j = () => t + r() * .007;
    if (b.on === 'e') {
      if (s === 0) { this.notes(this.gtr, b.c.v, t, g * 9, .5, this.dry, .035, .5); this.notes(this.low, [low(b.c.root, 32)], t, g * 7, 1, this.dry, 0, .2); this.notes(this.ep, [low(b.c.root, 74) + 4], t + g, g * 6, .3, this.lead, 0, .3); }
      return;
    }
    if (b.on.includes('g') && this.comp.includes(k)) {
      const i = this.comp.indexOf(k), len = ((this.comp[i + 1] ?? 16) - k) * (r() < .3 ? .55 : .92);
      this.notes(this.gtr, (s === 7 ? b.nx : b.c).v, j(), len * g, (s ? .44 : .52) * (.9 + .2 * r()), this.dry, .006, .035);
    }
    if (b.on.includes('b') && s % 4 !== 1 && s % 4 !== 2) {
      const root = low(b.c.root, 32), n = s === 0 ? root : s === 7 ? low(b.nx.root, 32) : root + (b.c.pcs.includes(mod(root + 7, 12)) || !b.c.pcs.includes(mod(root + 6, 12)) ? 7 : 6);
      if (s % 4 === 0 || r() < .8) this.notes(this.low, [n], j(), g * (s % 4 ? .85 : 2.7), s % 4 ? .8 : 1.1, this.dry, 0, .035);
    }
    if (b.on.includes('p')) { this.hit('shaker', j(), s % 4 === 0 ? .17 : s & 1 ? .08 : .12, this.dry, .95); if (r() < .25) this.hit('shaker', t + g / 2, .05, this.dry); if (this.clave.includes(k)) this.hit('rim', j(), .15, this.dry); }
    if (b.on.includes('k') && (s % 4 === 0 || s % 4 === 3)) this.hit('softKick', j(), s % 4 ? .2 : .32, this.dry);
    const m = b.mel[b.k * 8 + s];
    if (m && b.on.includes('f')) this.notes(this.flute, [m.n], j(), m.d * g * .93, .5 * m.v, this.lead, 0, .06, .06, this.vib);
    if (m && b.on.includes('v')) this.notes(this.ep, [m.n], j(), m.d * g, .5 * m.v, this.lead, 0, .12);
  }
}

const STATIONS = [['Radio off'], ['Kaiserstadt Lo-Fi', LoFi, 1.1], ['Pontstraße Deep House', House, .62], ['Elisenbrunnen Bossa', Bossa, .75]];

// ---------------------------------------------------------------- the game's sound

const RPM_ON = [1000, 1700, 2800, 4500, 6800], RPM_OFF = [900, 2600, 5600], REF = 2700;
const near = (pts, i, x) => {                      // weight of loop i in a cross-fade over log rpm
  const p = log(pts[i]);
  if (x < p) return i ? clamp((x - log(pts[i - 1])) / (p - log(pts[i - 1]))) : 1;
  return i < pts.length - 1 ? clamp((log(pts[i + 1]) - x) / (log(pts[i + 1]) - p)) : 1;
};
const PEAL = [[1, 2.15], [1.26, 1.84], [1.498, 1.62], [1.682, 1.49], [2, 1.31]];         // pitch ratio, seconds between strokes

export class Sound {
  constructor() {
    this.ctx = null; this.paused = false; this.volume = 1; this.station = 0; this.acc = 0; this.time = 0;
    this.gear = 1; this.load = 0; this.heat = 0; this.hour = NaN; this.off = true; this.last = {};
  }

  start() {
    if (this.ctx) { if (!this.off) this.ctx.resume(); return; }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC({ latencyHint: .04 });
    this.build();
    document.addEventListener('visibilitychange', () => this.hush());        // a hidden tab gets no frames, so nothing would steer the sound
    this.hush();
  }

  // The small things exist at once; the computed loops follow one per frame, so starting never stalls the game.
  build() {
    const c = this.ctx, bq = (...a) => biquad(c, ...a);
    // Master: volume, pause fade, limiter. The compressor adds make-up gain of its own, `trim` takes it back so that quiet passages stay at unity.
    const trim = gain(c, .65, c.destination), lim = node(c, 'DynamicsCompressor', trim, { threshold: -9, knee: 6, ratio: 12, attack: .003, release: .2 });
    // The limiter is the most expensive node of all. On foot, without engine and radio, a plain soft clip does the same job (1.14 = level the limiter gives quiet sounds).
    const curve = new Float32Array(1025).map((_, i) => { const x = (i / 512 - 1) * 4, a = abs(x); return Math.sign(x) * (a < .6 ? a : .6 + .4 * Math.tanh((a - .6) / .4)); });
    this.lim = lim; this.soft = gain(c, 1.14 / 4, node(c, 'WaveShaper', c.destination, { curve })); this.fade = gain(c, 0, lim); this.mix = gain(c, 2 * this.volume ** 1.5, this.fade);
    // Everything outside the car passes the cabin filter; `air` also feeds the street reverb.
    const cabin = bq('lowpass', 18000, 0, this.mix); this.cabinF = new Knob(cabin.frequency);
    this.ext = gain(c, 1, cabin); this.extG = new Knob(this.ext.gain);
    const rev = node(c, 'Convolver', gain(c, 2.2, this.ext), { buffer: bufferOf(c, streetIR(c.sampleRate), c.sampleRate) });
    this.air = gain(c, 1, this.ext); this.air.connect(rev);
    this.fx = {}; for (const k in impacts) this.fx[k] = bufferOf(c, impacts[k]());
    this.whiteBuf = bufferOf(c, whiteLoop(c.sampleRate), c.sampleRate);
    this.birdAt = c.currentTime + 2; this.thunderAt = 0; this.popAt = 0;

    // Radio: car speakers have no deep bass and a slight honk; from outside they lose the treble as well.
    this.radioOut = gain(c, .9, this.mix); const rl = bq('lowpass', 9000, 0, this.radioOut), honk = bq('peaking', 1700, .8, rl, 2.5);
    this.radioIn = bq('highpass', 70, 0, honk); this.radioG = new Knob(this.radioOut.gain); this.radioLP = new Knob(rl.frequency); this.radioHP = new Knob(this.radioIn.frequency); this.bands = [];

    // Engine: every loop is labelled with the sample rate that puts it at REF rpm, so all share one playbackRate, stay in phase and cross-fade without cancelling.
    this.cut = gain(c, 0, this.mix); this.engSend = new Layer(c, rev); this.cut.connect(this.engSend.node);
    const engOut = gain(c, 0, this.cut), engLP = bq('lowpass', 600, 1, engOut); this.engine = new Knob(engOut.gain); this.engF = new Knob(engLP.frequency);
    const made = [], all = [...RPM_ON.map((rpm, i) => [rpm, i, 1]), ...RPM_OFF.map((rpm, i) => [rpm, i, 0])];

    let pink, wn, pk;
    const rated = (ch, out, sr) => new Knob(looped(c, bufferOf(c, ch, sr), out).playbackRate);
    this.steps = [
      ...all.map(([rpm, i, on]) => () => made.push(bufferOf(c, engineLoop(rpm, on ? .55 + .45 * i / 4 : .08, rpm < 1200 ? 1.6 : 1), SR * REF / rpm))),
      () => {                                      // tyres
        pink = pinkLoop(5); wn = looped(c, this.whiteBuf); pk = looped(c, bufferOf(c, pink));
        const road = bq('bandpass', 500, .5), wet = bq('highpass', 2600, 0); pk.connect(road); wn.connect(wet);
        this.road = this.tap(road, this.ext); this.roadF = new Knob(road.frequency); this.wet = this.tap(wet, this.ext);
        const f = bq('lowpass', 3000, 0); this.crunch = this.tap(f, this.ext); this.crunchF = new Knob(f.frequency); this.crunchR = rated(crunchLoop(), f);
      },
      () => { this.setts = new Layer(c, this.ext); this.settsR = rated(settsLoop(), this.setts); },
      () => { this.squeal = new Layer(c, this.air); this.squealR = rated(squealLoop(), this.squeal); },
      () => {                                      // weather
        const wind = bq('bandpass', 500, .8), rain = bq('bandpass', 3600, .35); pk.connect(wind); wn.connect(rain);
        this.wind = this.tap(wind, this.mix); this.windF = new Knob(wind.frequency); this.street = this.tap(rain, this.ext);
        { const f = bq('lowpass', 900, .6); pk.connect(f); this.jet = this.tap(f, this.air); this.jetF = new Knob(f.frequency); this.ray = new Layer(c, this.air); rated([Float32Array.from({ length: SR }, (_, i) => { const w = i / SR * 6.283185307, a = Math.sin(w * 11); return (.46 * Math.sin(w * 620 + 2.4 * a) + .20 * Math.sin(w * 1240 + 4 * Math.sin(w * 11 + .9)) + .10 * Math.sin(w * 1864 + 3 * Math.sin(w * 7)) + .24 * Math.sin(w * 155 + .7 * Math.sin(w * 310))) * (.86 + .14 * a); })], this.ray); }      // boosters and hand beams
        this.roof = new Layer(c, this.mix); rated(roofLoop(), this.roof); this.fx.thunder = bufferOf(c, thunder(), 8000);
      },
      () => { const f = bq('lowpass', 420, 0); pk.connect(f); this.hum = this.tap(f, this.ext); this.crowd = new Layer(c, this.ext); rated(murmurLoop(), this.crowd, 12000); },
      () => {
        const car = bufferOf(c, carLoop(pink)); this.taken = new Uint8Array(6);
        this.cars = Array.from({ length: 6 }, (_, i) => {
          const pan = kRate(node(c, 'StereoPanner', this.ext)), out = new Layer(c, pan), f = bq('lowpass', 4000, 0, out), s = looped(c, car, f);
          return { out, pan: new Knob(pan.pan), f: new Knob(f.frequency), rate: new Knob(s.playbackRate), own: .9 + .05 * i, busy: false, x: 0, z: 0, d: 0, vr: 0, v: 0 };
        });
      },
      () => {                                      // bells
        const pan = kRate(node(c, 'StereoPanner', this.air)); this.bellOut = new Layer(c, pan); this.bellIn = bq('lowpass', 3000, 0, this.bellOut);
        this.bellP = new Knob(pan.pan); this.bellF = new Knob(this.bellIn.frequency); this.bellBuf = bufferOf(c, bell(), 16000);
        this.bells = PEAL.map(([rate, gap]) => ({ rate, gap, next: 0, end: -1, n: 0, a: null, b: null })); this.toll = 0; this.tollAt = 0; this.ringing = -1;
      },
      () => {
        const t0 = c.currentTime + .06;
        this.loops = made.map((buffer, k) => {
          const g = gain(c, 0, engLP), s = node(c, 'BufferSource', g, { buffer, loop: true, playbackRate: 800 / REF }); s.start(t0);
          return { i: all[k][1], on: all[k][2], g: new Knob(g.gain), rate: s.playbackRate };
        });
        this.cut.gain.setTargetAtTime(1, t0, .25);
      },
    ];
    if (this.station) this.tune();
  }

  tap(from, out) { const l = new Layer(this.ctx, out); from.connect(l.node); return l; }

  setPaused(p) { this.paused = p; this.hush(); }
  hush() {
    const c = this.ctx, off = this.paused || document.hidden;
    if (!c || off === this.off) return;
    this.off = off; clearTimeout(this.timer);
    if (off) { this.fade.gain.setTargetAtTime(0, c.currentTime, .05); this.timer = setTimeout(() => c.suspend(), 400); }
    else { c.resume(); this.fade.gain.setTargetAtTime(1, c.currentTime, .03); }
  }
  setVolume(x) { this.volume = clamp(x); if (this.ctx) this.mix.gain.setTargetAtTime(2 * this.volume ** 1.5, this.ctx.currentTime, .05); }

  once(buf, t, vel, out, rate = 1) {
    const s = this.ctx.createBufferSource(), g = gain(this.ctx, vel, out);
    s.buffer = buf; s.playbackRate.value = rate; s.connect(g); s.start(t);
    return g;
  }
  hit(strength, kind) {
    const c = this.ctx, t = c?.currentTime; if (kind === 'thud' && c && t - (this.last.thud?.t || 0) > .07) this.last.thud = null; const l = this.last[kind] ??= { t: -1, v: 0 }; strength = clamp(strength);
    if (!c || !this.fx[kind] || strength < .02 || t - l.t < .3 - .18 * strength && strength < l.v * 1.6) return;        // scraping along a wall must not rattle
    l.t = t; l.v = strength;
    const f = biquad(c, 'lowpass', lerp(900, 9000, strength), 0, this.air);
    this.once(this.fx[kind], t, { wall: .75, car: .7, light: .5, kerb: .55, boom: 1, thud: .5, jump: .5, crack: 1, zap: .35, grow: .55, ignite: .7, pew: .4, knock: .8, dial: .06, hook: .42, clank: .34, splash: .55, geyser: .8, crunch: .6, hoof: .34, gong: .55, freeze: .5, thaw: .55, tock: .16, cog: .32, rewind: .8, magnet: .5, boing: .42, stilt: .36, oom: .62, pah: .34, pop: .85, jingle: .22, rustle: .30, fold: .75, whirl: .6, brush: .42, scribble: .32, shade: .40, swallow: .8, erupt: .9 }[kind] * strength ** .8, f, (1.12 - .2 * strength) * (.95 + .1 * rn()));
  }
  /** One round of the shoulder gun: too fast for hit(), which spaces its sounds out. */
  round() { if (this.ctx && this.fx.gun) this.once(this.fx.gun, this.ctx.currentTime, .34, this.air, .92 + .16 * rn()); }
  /** Dialogue: assets/voice/<id>.m4a, through the game's own volume and pause. Returns false when there is no such file. */
  async clip(id) { const c = this.ctx, k = this.clips ??= {}; if (!c) return null; return k[id] ??= fetch(`assets/voice/${id}.m4a`).then(r => r.ok ? r.arrayBuffer() : null).then(b => b && c.decodeAudioData(b)).catch(() => null); }
  async speak(id, { vol = 1, wall = false } = {}) {
    const n = this.line = (this.line || 0) + 1, b = await this.clip(id), c = this.ctx; if (n !== this.line) return true; if (!b) return false; this.endLine(n);
    const out = this.lineOut = gain(c, 1, this.mix), s = this.lineSrc = c.createBufferSource(), room = node(c, 'Convolver', gain(c, wall ? .55 : .22, out), { buffer: this.roomIR ??= bufferOf(c, [roomIR(c.sampleRate)], c.sampleRate) }), g = gain(c, vol, out); g.connect(room); s.buffer = b; s.connect(wall ? biquad(c, 'lowpass', 1500, .4, g) : g); s.start(); return true;
  }
  endLine(n) { if (n === undefined) this.line = (this.line || 0) + 1; if (this.lineSrc) { this.lineOut.gain.setTargetAtTime(0, this.ctx.currentTime, .03); this.lineSrc.stop(this.ctx.currentTime + .2); this.lineSrc = null; } }
  door() { if (this.ctx) this.once(this.fx.door, this.ctx.currentTime + .05, .3, this.mix, .97 + .06 * rn()); }
  tick() { if (this.ctx) this.once(this.fx.tick, this.ctx.currentTime, .07, this.mix); }
  horn(on) {
    const c = this.ctx;
    if (!c || on === !!this.hornOut) return;
    const t = c.currentTime;
    if (on) {
      const g = this.hornOut = gain(c, 0, this.air), f = biquad(c, 'peaking', 1900, 1.2, biquad(c, 'lowpass', 4200, 0, g), 9);
      this.hornOsc = [415, 523].map(hz => { const o = node(c, 'Oscillator', f, { type: 'sawtooth', frequency: hz }); o.start(t); return o; });
      g.gain.setTargetAtTime(.075, t, .012);
    } else {
      this.hornOut.gain.setTargetAtTime(0, t, .025); this.hornOsc.forEach(o => o.stop(t + .25)); this.hornOut = null;
    }
  }

  nextStation() {
    this.station = (this.station + 1) % STATIONS.length;
    if (this.ctx) this.tune();
    return STATIONS[this.station][0];
  }
  tune() {
    const c = this.ctx, t = c.currentTime, [, Kind] = STATIONS[this.station];
    const v = gain(c, 0, this.radioIn), f = biquad(c, 'bandpass', 1400, 1, v), s = node(c, 'BufferSource', f, { buffer: this.whiteBuf });
    v.gain.setTargetAtTime(Kind ? .5 : .15, t, .015); v.gain.setTargetAtTime(0, t + (Kind ? .22 : .04), .04);
    f.frequency.setTargetAtTime(3200, t, .1); s.start(t, rn()); s.stop(t + .6);
    if (Kind && !this.bands[this.station]) this.bands[this.station] = new Kind(c, this.radioIn, rng(floor(Math.random() * 2 ** 31)));
  }

  shift(t, up, rpm) {
    const g = this.cut.gain;
    g.setTargetAtTime(.22, t, .012); g.setTargetAtTime(1, t + (up ? .1 : .07), .035);
    if (up && this.load > .55 && rpm > 3800) this.once(this.fx.pop1, t + .1, .16, this.air);
  }
  strike(t, bell, vel) {
    const g = this.once(this.bellBuf, t, vel, this.bellIn, bell.rate * (1 + .0006 * nz()));
    if (bell.b) bell.b.gain.setTargetAtTime(0, t, .4);          // the clapper damps what still rings, two voices per bell are enough
    bell.b = bell.a; bell.a = g; this.ringing = max(this.ringing, t + 11);
  }
  // One phrase of a bird: one oscillator whose pitch and level are drawn in advance.
  bird(t, vel) {
    const c = this.ctx, pan = node(c, 'StereoPanner', this.air, { pan: nz() * .85 }), g = gain(c, 0, pan), o = node(c, 'Oscillator', g), f = o.frequency, a = g.gain, kind = rn();
    const note = (at, len, f0, f1, v = 1) => { f.setValueAtTime(f0, at); f.exponentialRampToValueAtTime(f1, at + len); a.setValueAtTime(0, at); a.linearRampToValueAtTime(vel * v, at + len * .25); a.linearRampToValueAtTime(0, at + len); };
    if (kind < .35) {                              // blackbird: slow flutes, then a twitter
      const n = 4 + rn() * 4; for (let i = 0; i < n; i++) { const p = 1700 + 1300 * rn(), l = .1 + .16 * rn(); note(t, l, p, p * (.85 + .35 * rn())); t += l + .03 + .06 * rn(); }
      for (let i = 0; i < 5; i++) { note(t, .035, 4200 + 1500 * rn(), 3600, .35); t += .05; }
    } else if (kind < .6) {                        // great tit: two notes, repeated
      const p = 3600 + 500 * rn(), n = 3 + rn() * 4; for (let i = 0; i < n; i++) { note(t, .1, p * 1.28, p * 1.25, .7); note(t + .13, .14, p, p * .98); t += .33; }
    } else if (kind < .88) {                       // sparrows
      const n = 3 + rn() * 7; for (let i = 0; i < n; i++) { note(t, .055, 4600 + 700 * rn(), 2900 + 500 * rn(), .4 + .4 * rn()); t += .11 + .2 * rn() ** 2; }
    } else {                                       // pigeon
      const p = 430 + 50 * rn(); for (let i = 0; i < 3; i++) { note(t, .16, p, p * 1.06, 1.1); note(t + .22, .42, p * 1.04, p * .97, 1.7); note(t + .7, .2, p, p, 1); t += 1.15; }
    }
    o.start(); o.stop(t + .1);
  }

  update(dt, s) {
    const c = this.ctx;
    if (!c || this.off || c.state !== 'running') return;
    if (this.steps.length) { this.steps.shift()(); return; }
    // on foot the engine and the radio are not only silent, they are not computed either
    const far = s.foot === 0; this.quiet = far ? (this.quiet || 0) + dt : 0;
    if (this.quiet > 1 !== !!this.shut) { this.shut = !this.shut; this.fade.disconnect(); this.fade.connect(this.shut ? this.soft : this.lim); if (this.shut) { this.cut.disconnect(); this.radioOut.disconnect(); } else { this.cut.connect(this.mix); this.cut.connect(this.engSend.node); this.radioOut.connect(this.mix); } }
    this.acc += dt;
    if (this.acc < (this.shut && !s.bike ? .08 : .03)) return;   // 30 times a second is enough, 12 on foot: the parameters glide in between
    const d = min(this.acc, .1), t = c.currentTime, T = this.time += d, v = abs(s.speed), dry = 1 - clamp(s.wet), inside = s.inside ? 1 : 0;
    this.acc = 0;
    this.cabinF.to(inside ? 1100 : 18000, t, .05); this.extG.to(inside ? .62 : 1, t, .05);

    // Engine
    const thr = clamp(s.throttle), rpm = clamp(s.rpm, 650, 7400) * (1 + .004 * wobble(T * 6, 1) * (s.rpm < 1300 ? 2.5 : 1)), n = clamp((rpm - 800) / 6000), music = this.station ? .8 : 1;
    this.load += (thr - this.load) * (1 - exp(-d * 14));
    const L = pow(this.load, .6), x = log(rpm);
    if (!this.shut) for (const e of this.loops) { e.rate.setTargetAtTime(rpm / REF, t, .035); e.g.to(near(e.on ? RPM_ON : RPM_OFF, e.i, x) * (e.on ? L : 1 - L), t, .03); }
    this.engF.to((640 + rpm * .2 + L * (700 + rpm * .6)) * (inside ? .55 : 1), t, .05);
    this.engine.to((.42 + .58 * pow(n, .8)) * (.6 + .4 * L) * 1.15 * music * (inside ? .85 : 1) * (s.foot ?? 1), t, .04); this.engSend.to(inside ? .05 : .2, t);
    if (s.gear !== this.gear) { if (v > 1.5) this.shift(t, s.gear > this.gear, rpm); this.gear = s.gear; }
    // Overrun: a hot exhaust crackles after the throttle closes at high rpm.
    if (thr > .5) this.heat = min(1, this.heat + d * n * 1.6); else this.heat *= exp(-d / .9);
    if (thr < .1 && rpm > 2300 && this.heat > .12 && t > this.popAt) {
      const k = this.heat * smooth(2200, 4500, rpm);
      this.once(this.fx['pop' + floor(rn() * 2.99)], t + .02 * rn(), (.05 + .16 * rn() ** 2) * k * music, this.air, .85 + .35 * rn());
      this.popAt = t + (.035 + .16 * rn() * rn()) / (k + .15);
    }

    // The bike: a turbine of two saws and a whistle, there only while somebody rides it
    if (s.bike && !this.turbine) {
      const out = gain(c, 0, this.air), lp = biquad(c, 'lowpass', 500, 2, out), g = gain(c, .5, lp), h = gain(c, .10, out), o = [node(c, 'Oscillator', g, { type: 'sawtooth', frequency: 55 }), node(c, 'Oscillator', g, { type: 'sawtooth', frequency: 55 }), node(c, 'Oscillator', h, { frequency: 500 })]; for (const q of o) q.start(t); this.turbine = { out, lp, o };
    }
    if (this.turbine) {
      const { out, lp, o } = this.turbine; if (s.bike) { const k = s.bike.v / 139, p = 46 + 210 * pow(k, .7) + 26 * s.bike.gas + 40 * s.bike.boost; o[0].frequency.setTargetAtTime(p, t, .05); o[1].frequency.setTargetAtTime(p * 1.507, t, .05); o[2].frequency.setTargetAtTime(p * 7.9, t, .07); lp.frequency.setTargetAtTime(260 + 1500 * k + 700 * s.bike.gas + 1200 * s.bike.boost, t, .07); out.gain.setTargetAtTime(.10 + .13 * s.bike.gas + .10 * k + .07 * s.bike.boost, t, .06); }
      else { out.gain.setTargetAtTime(0, t, .12); for (const q of o) q.stop(t + .8); this.turbine = null; }
    }

    // Tyres
    const roll = v / 14, hard = s.surface === 2 ? 0 : 1, snow = clamp(s.snow), slip = clamp(s.slip) * smooth(.5, 4, v + s.slip * 2), soft = max(hard ? 0 : 1, snow);
    this.road.to(min(1.2, .44 * pow(roll, 1.15)) * (1 - .55 * soft) + slip * .25 * hard, t); this.roadF.to(320 + 38 * v + 500 * slip, t, .1);
    this.setts.to(s.surface === 1 ? min(.9, .8 * pow(roll, .8)) * (1 - .5 * snow) : 0, t); this.settsR.to(clamp(v / 8, .08, 3.2), t);
    this.wet.to((1 - dry) * hard * (1 - snow) * min(.5, .3 * pow(roll, 1.4)), t);
    this.crunch.to(soft * (min(.6, .5 * pow(roll, .7)) + slip * .4) * smooth(.1, 1, v), t); this.crunchR.to(clamp(.45 + v * .06, .4, 1.8), t); this.crunchF.to(hard ? 1100 + 40 * v : 3200, t, .1);
    this.squeal.to(hard * (1 - snow) * (.35 + .65 * dry) * (s.surface === 1 ? .4 : 1) * smooth(.22, .85, slip) * .42, t, .05); this.squealR.to(.88 + .16 * slip + .008 * min(v, 25) + .03 * wobble(T * 2, 4), t);

    // Weather
    const gust = .7 + .45 * wobble(T * 1.3, 7), rain = clamp(s.rain), out = this.out = lerp(this.out ?? 1, s.out ?? 1, 1 - exp(-6 * d));      // 1 outside, less behind walls
    this.wind.to((min(1.1, .6 * pow(v / 25, 1.7)) + .14 * clamp(s.wind)) * gust * (inside ? .75 : 1) * sqrt(out), t, .2); this.windF.to(260 + 14 * v + 260 * clamp(s.wind) * gust, t, .3);
    this.jet.to(.62 * (s.jet || 0), t, .06); this.jetF.to(420 + 2600 * (s.jet || 0), t, .12); this.ray.to(.13 * (s.ray || 0), t, .05);
    this.roof.to(pow(rain, .8) * (inside ? .5 : .16), t, .3); this.street.to(pow(rain, .8) * .42 * out, t, .3);
    if (rain > .65) {
      if (t > this.thunderAt) { if (this.thunderAt) this.once(this.fx.thunder, t, .1 + .2 * rn(), this.ext, .8 + .3 * rn()); this.thunderAt = t + 40 + 100 * rn(); }
    }

    // City
    const h = s.hour, low = 1 - smooth(8, 45, s.high), awake = (.22 + .78 * smooth(4.5, 8, h) * (1 - smooth(20, 24, h))) * (1 - smooth(25, 90, s.high));      // the street fades away below
    this.hum.to(.28 * awake * (1 + .25 * wobble(T * .4, 3)) * (1 - .3 * snow) * out, t, .5);
    this.crowd.to((out > .97 ? low : 0) * .32 * pow(clamp(s.people), .8) * (1 + .2 * wobble(T * .5, 9)) * (1 - .4 * smooth(3, 12, v)), t, .4);
    const song = (1 - .85 * clamp(s.night)) * (h > 3.5 && h < 9.5 ? 1 : .4) * (1 - smooth(.02, .25, rain)) * (1 - .6 * snow) * (1 - .4 * clamp(s.wind));
    if (t > this.birdAt) { if (song > .1 && h > 3.5) this.bird(t + .05, (.012 + .03 * rn() * rn()) * (1 - .5 * smooth(4, 14, v)) * out); this.birdAt = t + (.6 + 5 * rn()) / max(.12, song); }
    this.high = s.high; this.traffic(d, t, s);
    this.belfry(t, s);

    // Radio
    this.radioG.to((inside ? .95 : .72) * (s.foot ?? 1), t, .05); this.radioLP.to(inside ? 9500 : 5200, t, .05); this.radioHP.to(inside ? 65 : 120, t, .05);
    for (let i = 1; i < STATIONS.length; i++) if (this.bands[i]) { this.bands[i].out.to(i === this.station ? STATIONS[i][2] : 0, t, .06); if (i === this.station) this.bands[i].schedule(t); }
  }

  // Each voice follows one car: cars are matched by position because the list is re-sorted as they come and go.
  traffic(d, t, s) {
    const l = s.listener, list = s.traffic, rx = -s.forward.z, rz = s.forward.x, used = this.taken.fill(0), N = min(list.length, 6);
    for (const a of this.cars) {
      let best = -1, bd = 9 + (a.v * d) ** 2;
      if (a.busy) for (let j = 0; j < N; j++) if (!used[j]) { const q = (list[j].x - a.x) ** 2 + (list[j].z - a.z) ** 2; if (q < bd) { bd = q; best = j; } }
      a.busy = best >= 0;
      if (a.busy) { used[best] = 1; this.pass(a, list[best], d, t, l, rx, rz, false); } else a.out.to(0, t, .15);
    }
    for (let j = 0; j < N; j++) if (!used[j]) for (const a of this.cars) if (!a.busy && !a.out.on) { a.busy = true; this.pass(a, list[j], d, t, l, rx, rz, true); break; }
  }
  pass(a, car, d, t, l, rx, rz, fresh) {
    const dx = car.x - l.x, dz = car.z - l.z, r = hypot(dx, dz, this.high - .6), v = abs(car.speed);
    a.vr = fresh ? 0 : a.vr + (clamp((r - a.d) / d, -50, 50) - a.vr) * (1 - exp(-d * 10));
    a.d = r; a.x = car.x; a.z = car.z; a.v = v;
    a.pan.to(clamp((dx * rx + dz * rz) / (r + 2), -1, 1) * .85, t, .05);
    a.f.to(7500 / (1 + r / 14), t, .08);
    a.rate.to(a.own * (.62 + .032 * min(v, 22)) * 343 / (343 + a.vr), t, .06);          // Doppler from the change of distance
    a.out.to(max(0, (.16 + .84 * pow(min(v, 20) / 12, .9)) * 1.6 * pow(4 / (4 + r), 1.4) * this.out - .015), t, fresh ? .25 : .06);
  }

  belfry(t, s) {
    const h = s.hour, step = mod(h - this.hour, 24), l = s.listener, b = s.bellPos;
    if (step > 0 && step < .05 && floor(h) !== floor(this.hour) && this.ringing < t + 8) {        // not when the clock is dragged by hand
      const n = floor(h) % 24, away = hypot(b.x - l.x, b.z - l.z) / 343;
      this.toll = (n + 11) % 12 + 1; this.tollAt = t + .3 + away;
      if (n === 8 || n === 12 || n === 18) {
        const from = this.tollAt + this.toll * 2.4 + 2.5;
        this.bells.forEach((k, i) => { k.next = from + (4 - i) * 2.6 + rn(); k.end = from + 34 + i * .7; k.n = 0; });
      }
    }
    this.hour = h;
    while (this.toll > 0 && this.tollAt < t + .3) { this.strike(max(t, this.tollAt), this.bells[0], .8); this.toll--; this.tollAt += 2.4; }
    for (const k of this.bells) while (k.end > k.next && k.next < t + .3) { this.strike(max(t, k.next), k, .5 * min(1, .4 + .2 * k.n++)); k.next += k.gap * (1 + .012 * nz()); }
    const dx = b.x - l.x, dz = b.z - l.z, r = hypot(dx, dz, b.y - l.y);
    this.bellOut.to(this.ringing > t || this.toll ? .5 * 90 / (90 + r) * sqrt(this.out) : 0, t, .15);
    this.bellF.to(600 + 6500 / (1 + r / 160), t, .2); this.bellP.to(clamp((dx * -s.forward.z + dz * s.forward.x) / (r + 1), -1, 1) * .8, t, .1);
  }
}
