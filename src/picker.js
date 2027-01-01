// The round character picker: one slice each, a portrait in every slice, name and one line in the middle.
const NS = 'http://www.w3.org/2000/svg', TAU = Math.PI * 2, el = (n, a, up) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); up?.append(e); return e; };

export class Picker {
  constructor(root, list, pick) {
    this.root = root; this.names = Object.keys(list); this.list = list; this.at = this.names[0]; this.quick = false; this.x = this.y = 0; const n = this.names.length, svg = el('svg', { viewBox: '-300 -300 600 600', role: 'radiogroup', 'aria-label': 'Character on foot' }, root), defs = el('defs', {}, svg);
    this.slices = this.names.map((name, i) => {
      const mid = i / n * TAU - Math.PI / 2, half = TAU / n / 2, at = (r, a) => `${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`, g0 = 5 / 124, g1 = 5 / 288, d = `M${at(124, mid - half + g0)}A124 124 0 0 1 ${at(124, mid + half - g0)}L${at(288, mid + half - g1)}A288 288 0 0 0 ${at(288, mid - half + g1)}Z`;
      el('path', { d }, el('clipPath', { id: 'slice' + i }, defs)); const g = el('g', { class: 'slice', role: 'radio', tabindex: 0, 'aria-label': name }, svg), inner = el('g', { 'clip-path': `url(#slice${i})` }, g); el('rect', { x: -300, y: -300, width: 600, height: 600, class: 'bed' }, inner);
      const [cx, cy] = [Math.cos(mid) * 204, Math.sin(mid) * 204], w = 330; el('image', { href: `assets/face-${name.toLowerCase().replace(' ', '-')}.jpg`, x: cx - w * .5, y: cy - w * .29, width: w, height: w, preserveAspectRatio: 'xMidYMid slice' }, inner); el('path', { d, class: 'rim' }, g);
      g.onpointerenter = () => this.look(name); g.onpointerleave = () => this.look(this.at); g.onclick = () => pick(name); g.onkeydown = e => { const k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.code]; if (e.code === 'Enter' || e.code === 'Space') pick(name); else if (k) { const j = (i + k + n) % n; this.slices[j].focus(); this.look(this.names[j]); } else return; e.preventDefault(); e.stopPropagation(); }; return g; });
    this.dot = el('circle', { r: 7, class: 'dot' }, svg); const hub = document.createElement('div'); hub.className = 'hub'; hub.innerHTML = '<b></b><span></span>'; root.append(hub); this.hub = hub; this.look(this.at);
  }
  /** Shows a character without choosing it. */
  look(name) { this.names.forEach((n, i) => { this.slices[i].classList.toggle('on', n === name); this.slices[i].setAttribute('aria-checked', n === this.at); }); this.hub.firstChild.textContent = name; this.hub.lastChild.textContent = this.list[name]; }
  set(name) { this.at = name; this.look(name); }
  show(on, quick = false) { this.root.hidden = !on; this.quick = !!(on && quick); this.root.classList.toggle('quick', this.quick); this.x = this.y = 0; this.dot.setAttribute('visibility', this.quick ? 'visible' : 'hidden'); this.steer(0, 0); this.look(this.at); }
  /** With the mouse captured there is no pointer: its movement pushes a dot around instead. */
  steer(dx, dy) { this.x += dx; this.y += dy; const l = Math.hypot(this.x, this.y), k = l > 104 ? 104 / l : 1; this.x *= k; this.y *= k; this.dot.setAttribute('cx', this.x); this.dot.setAttribute('cy', this.y); if (l > 40) { const n = this.names.length, i = Math.round((Math.atan2(this.y, this.x) + Math.PI / 2) / TAU * n + n) % n; if (this.names[i] !== this.at) { this.at = this.names[i]; this.look(this.at); } } }
}
