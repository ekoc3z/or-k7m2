// Street furniture: lamps, signals, shop signs, awnings, cafe seating, bicycles, bus stops, fountains and the rest.
// Every kind is one instanced mesh that follows the camera (see Field). One shader draws all surfaces, chosen by a code per vertex.
import * as THREE from 'three';
import { U, BEND, patch, lerp } from './common.js';
import { Field, seeded, slim, slimTexture, trunkRadius } from './trees.js';

const TAU = Math.PI * 2, { cos, sin, hypot, max, min, abs, floor, round, trunc, sqrt, exp, PI } = Math;
// surface codes
const PAINT = 0, METAL = 1, WOOD = 2, STONE = 3, BLACK = 4, LABEL = 5, LAMP = 6, RED = 7, YELLOW = 8, GREEN = 9, PICTURE = 10, WATER = 11, CLOTH = 12, TINT = 13, BRONZE = 14, SIGN = 15, FLAG = 16, FALL = 17, SPOKES = 18, POSTER = 19, LEAF = 20, BLADE = 21;

// ---- modelling. Local axes: +x forward (towards the road), +y up, +z right
class Kit {
  constructor(range) { this.range = range; this.p = []; this.n = []; this.d = []; this.u = []; this.i = []; this.m = new THREE.Matrix4(); this.q = new THREE.Vector3(); this.ink(PAINT, 0x808080); }
  ink(code, hex = 0) { this.c = [code, hex >> 16, hex >> 8 & 255, hex & 255]; return this; }
  at(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) { this.m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1)); return this; }
  v(x, y, z, nx, ny, nz, u, v) { const q = this.q.set(x, y, z).applyMatrix4(this.m); this.p.push(q.x, q.y, q.z); q.set(nx, ny, nz).transformDirection(this.m); this.n.push(round(q.x * 127), round(q.y * 127), round(q.z * 127), 0); this.d.push(...this.c); this.u.push(u, v, this.range); return this.p.length / 3 - 1; }
  /** Corners counter-clockwise seen from outside; uv = [u0, v0, u1, v1], metres if left out. */
  quad(a, b, c, d, uv) {
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], [u0, v0, u1, v1] = uv || [0, 0, hypot(...e), hypot(...f)];
    const i = this.v(...a, ...n, u0, v0); this.v(...b, ...n, u1, v0); this.v(...c, ...n, u1, v1); this.v(...d, ...n, u0, v1); this.i.push(i, i + 1, i + 2, i, i + 2, i + 3); return this;
  }
  /** Box standing on (x, y, z); t = size of the top against the bottom. */
  box(x, y, z, w, h, d, t = 1) {
    const a = w / 2, b = d / 2, A = a * t, B = b * t, Y = y + h;
    this.quad([x + a, y, z + b], [x + a, y, z - b], [x + A, Y, z - B], [x + A, Y, z + B]).quad([x - a, y, z - b], [x - a, y, z + b], [x - A, Y, z + B], [x - A, Y, z - B]);
    this.quad([x - a, y, z + b], [x + a, y, z + b], [x + A, Y, z + B], [x - A, Y, z + B]).quad([x + a, y, z - b], [x - a, y, z - b], [x - A, Y, z - B], [x + A, Y, z - B]);
    return this.quad([x - A, Y, z + B], [x + A, Y, z + B], [x + A, Y, z - B], [x - A, Y, z - B]).quad([x - a, y, z - b], [x + a, y, z - b], [x + a, y, z + b], [x - a, y, z + b]);
  }
  /** Turned shape around y from a profile of [radius, height], bottom to top; soft = rounded shading along the profile. */
  lathe(prof, n = 10, soft = false, sx = 1, sz = 1) {
    const P = prof.length - 1, nn = prof.slice(1).map((q, k) => { const dr = q[0] - prof[k][0], dy = q[1] - prof[k][1], l = hypot(dr, dy) || 1; return [dy / l, -dr / l]; }), R = max(...prof.map(q => q[0]));
    for (let k = 0; k < P; k++) {
      const b = this.p.length / 3, ends = [k, k + 1].map(j => { if (!soft) return nn[k]; const a = nn[max(0, j - 1)], c = nn[min(P - 1, j)]; return [a[0] + c[0], a[1] + c[1]]; });
      for (let s = 0; s <= n; s++) { const a = s / n * TAU, c = cos(a), d = sin(a); for (const j of [0, 1]) { const [r, y] = prof[k + j], [nr, ny] = ends[j]; this.v(r * c * sx, y, r * d * sz, nr * c / sx, ny, nr * d / sz, s / n * R * TAU, y); } }
      for (let s = 0; s < n; s++) { const q = b + s * 2; if (prof[k + 1][0] > 1e-5) this.i.push(q, q + 1, q + 3); if (prof[k][0] > 1e-5) this.i.push(q, q + 3, q + 2); }
    }
    return this;
  }
  ball(rx, ry, rz, n = 10, m = 6) { const pr = []; for (let k = 0; k <= m; k++) { const a = -PI / 2 + k / m * PI; pr.push([k === 0 || k === m ? 0 : cos(a), sin(a) * ry]); } return this.lathe(pr, n, true, rx, rz); }
  /** Bent tube through points; r = radius, or [first, last]. */
  tube(pts, r, n = 5, cap = true) {
    const [r0, r1] = Array.isArray(r) ? r : [r, r], V = pts.map(p => new THREE.Vector3(...p)), N = V.length - 1; let ref = null, prev = 0, len = 0;
    for (let k = 0; k <= N; k++) {
      const t = V[min(N, k + 1)].clone().sub(V[max(0, k - 1)]).normalize(); ref = ref || (abs(t.y) > .8 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)); const b = t.clone().cross(ref).normalize(), a = b.clone().cross(t), R = lerp(r0, r1, k / N), o = this.p.length / 3; ref = a; if (k) len += V[k].distanceTo(V[k - 1]);
      for (let s = 0; s <= n; s++) { const c = cos(s / n * TAU), d = sin(s / n * TAU), x = a.x * c + b.x * d, y = a.y * c + b.y * d, z = a.z * c + b.z * d; this.v(V[k].x + x * R, V[k].y + y * R, V[k].z + z * R, x, y, z, s / n * R * TAU, len); }
      if (k) for (let s = 0; s < n; s++) { const p = prev + s, q = o + s; this.i.push(p, p + 1, q + 1, p, q + 1, q); } prev = o;
      if (cap && (k === N || k === 0)) { const g = k ? 1 : -1, c = this.v(V[k].x, V[k].y, V[k].z, t.x * g, t.y * g, t.z * g, 0, len); for (let s = 0; s < n; s++) k ? this.i.push(c, o + s, o + s + 1) : this.i.push(c, o + s + 1, o + s); }
    }
    return this;
  }
  /** Ring standing in the x-y plane. */
  ring(R, r, n = 16, m = 5, from = 0, to = TAU) {
    const o = this.p.length / 3; for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const a = from + (to - from) * i / n, b = j / m * TAU, k = R + r * cos(b); this.v(cos(a) * k, sin(a) * k, r * sin(b), cos(a) * cos(b), sin(a) * cos(b), sin(b), a * R, b * r); }
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const p = o + i * (m + 1) + j, q = p + m + 1; this.i.push(p, q, q + 1, p, q + 1, p + 1); } return this;
  }
  /** Flat round face looking along +z (or -z), uv in metres or mapped to a picture rectangle. */
  disc(R, z = 0, n = 16, rect, back) {
    const g = back ? -1 : 1, at = (c, d) => rect ? [lerp(rect[0], rect[2], .5 + c * .5 * g), lerp(rect[1], rect[3], .5 + d * .5)] : [c * R, d * R], o = this.v(0, 0, z, 0, 0, g, ...at(0, 0));
    for (let s = 0; s <= n; s++) { const c = cos(s / n * TAU), d = sin(s / n * TAU); this.v(c * R, d * R, z, 0, 0, g, ...at(c, d)); } for (let s = 0; s < n; s++) back ? this.i.push(o, o + s + 2, o + s + 1) : this.i.push(o, o + s + 1, o + s + 2); return this;
  }
  /** Part of an upright cylinder from angle a to b with a picture on its outside: u falls with the angle, so text reads left to right. */
  wrap(R, y, h, a, b, n, u0, u1) {
    const o = this.p.length / 3; for (let s = 0; s <= n; s++) { const t = lerp(a, b, s / n), c = cos(t), d = sin(t), u = lerp(u1, u0, s / n); this.v(c * R, y, d * R, c, 0, d, u, 0); this.v(c * R, y + h, d * R, c, 0, d, u, 1); } for (let s = 0; s < n; s++) { const q = o + s * 2; this.i.push(q, q + 1, q + 3, q, q + 3, q + 2); } return this;
  }
  done() {
    const g = new THREE.BufferGeometry(), N = this.p.length / 3; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.n), 4, true)); g.setAttribute('aData', new THREE.BufferAttribute(new Uint8Array(this.d), 4, true)); g.setAttribute('aUv', new THREE.BufferAttribute(new Float32Array(this.u), 3)); g.setIndex(new THREE.BufferAttribute(N < 65536 ? new Uint16Array(this.i) : new Uint32Array(this.i), 1)); return slim(g);
  }
}

// ---- pictures: one sheet of words and icons (one per colour channel, coloured by the shader) and one of posters and panels
const FONTS = ['700 46px "Helvetica Neue", Arial, sans-serif', '700 44px Georgia, "Times New Roman", serif', '600 48px Futura, "Century Gothic", sans-serif', '400 50px "Snell Roundhand", "Brush Script MT", cursive', '700 48px "American Typewriter", "Courier New", serif', '700 50px "Avenir Next Condensed", "Arial Narrow", sans-serif', '400 46px Didot, "Bodoni MT", serif', '700 40px Copperplate, "Trajan Pro", serif'];
const WORDS = {      // by shop type, "word|font"
  arcade: 'Milchstraße|2', wof: 'WoF|5', fitness_centre: 'Fitness|5,Fitnessstudio|0',
  bakery: 'Bäckerei|1,Backstube|3,Backhaus|4', cafe: 'Café|3,Kaffeehaus|6,Kaffeebar|2,Café|1', restaurant: 'Restaurant|6,Gasthaus|1,Wirtshaus|4,Restaurant|2', fast_food: 'Imbiss|0,Grill|5,Schnellimbiss|0', kebab: 'Döner|0,Döner & Grill|5', pizza: 'Pizzeria|3,Pizza|0', italian: 'Ristorante|6,Trattoria|3', greek: 'Taverne|7', asian: 'Asia Küche|5,Wok|2', chinese: 'China-Restaurant|1', sushi: 'Sushi|2', indian: 'Indische Küche|3', burger: 'Burger|5', turkish: 'Ocakbaşı|1', vietnamese: 'Vietnamesische Küche|2',
  hairdresser: 'Friseur|0,Haarstudio|2,Friseursalon|3,Barbier|7', clothes: 'Mode|6,Damenmode|3,Herrenmode|7,Boutique|6,Jeans|5,Kleidung|2', kiosk: 'Kiosk|0,Zeitungen · Tabak|5,Kiosk|4', jewelry: 'Juwelier|6,Uhren & Schmuck|7,Goldschmiede|1', pub: 'Kneipe|4,Brauhaus|1,Weinstube|3', bar: 'Bar|2,Cocktailbar|3', beauty: 'Kosmetik|3,Nagelstudio|2', massage: 'Massage|6', pharmacy: 'Apotheke|1,Apotheke|0', convenience: 'Lebensmittel|0,Markt|5', supermarket: 'Supermarkt|0', bank: 'Bank|7', shoes: 'Schuhe|2,Schuhhaus|1', optician: 'Optik|2,Augenoptik|0', furniture: 'Möbel|5,Einrichtung|2', art: 'Galerie|6,Rahmen & Kunst|1', ice_cream: 'Eiscafé|3,Eisdiele|2', tailor: 'Schneiderei|7,Änderungsschneiderei|0', interior_decoration: 'Raumausstattung|2', tattoo: 'Tattoo|4', bicycle: 'Fahrräder|5,Zweirad|0', travel_agency: 'Reisebüro|2', gift: 'Geschenke|3', sports: 'Sport|5', hearing_aids: 'Hörgeräte|0', perfumery: 'Parfümerie|6', chemist: 'Drogerie|0', mobile_phone: 'Handyshop|5', florist: 'Blumen|3,Floristik|6', laundry: 'Waschsalon|2', dry_cleaning: 'Reinigung|0', books: 'Buchhandlung|1,Bücher|6', stationery: 'Schreibwaren|0', copyshop: 'Copyshop|5', medical_supply: 'Sanitätshaus|0', deli: 'Feinkost|1', greengrocer: 'Obst & Gemüse|4', butcher: 'Metzgerei|7', photo: 'Fotostudio|2', antiques: 'Antiquitäten|7', alcohol: 'Weinhandlung|1', beverages: 'Getränke|0', toys: 'Spielwaren|4', musical_instrument: 'Musikhaus|1', funeral_directors: 'Bestattungen|6', electronics: 'Elektro|5', locksmith: 'Schlüsseldienst|0', tea: 'Teeladen|3', confectionery: 'Konditorei|3', chocolate: 'Pralinen|6', second_hand: 'Second Hand|4', car_repair: 'Autowerkstatt|5', nightclub: 'Club|2', other: 'Atelier|6,Fachgeschäft|1,Studio|2,Werkstatt|4',
};
const ALIAS = { cosmetics: 'beauty', department_store: 'clothes', fashion_accessories: 'clothes', bag: 'clothes', fabric: 'tailor', music: 'musical_instrument', houseware: 'furniture', kitchen: 'furniture', bed: 'furniture', carpet: 'interior_decoration', coffee_shop: 'cafe', cake: 'confectionery', japanese: 'sushi', thai: 'asian', korean: 'asian', lebanese: 'kebab', syrian: 'kebab', arab: 'kebab', american: 'burger', printer_ink: 'copyshop', telecommunication: 'mobile_phone', hifi: 'electronics', lighting: 'electronics' };
// line icons on a 100 x 100 field, y down
const ICONS = {
  cup: 'M20 38H68V60Q68 78 50 78H38Q20 78 20 60ZM68 44H78Q86 44 86 54T76 64H68M32 28Q28 22 33 16M46 28Q42 22 47 16M58 28Q54 22 59 16M14 88H74', scissors: 'M28 16L62 66M72 16L38 66M34 74A10 10 0 1 0 33.9 74M66 74A10 10 0 1 0 66.1 74', pretzel: 'M50 58Q30 20 18 44T40 80Q56 80 64 40M50 58Q70 20 82 44T60 80Q44 80 36 40', key: 'M34 34A14 14 0 1 0 34.1 34M43 58L82 58M72 58V72M82 58V70', glasses: 'M28 44A15 15 0 1 0 28.1 44M72 44A15 15 0 1 0 72.1 44M43 56Q50 50 57 56M14 54L8 40M86 54L92 40', beer: 'M24 34H64V86H24ZM64 44H78V74H64M34 46V76M44 46V76M54 46V76M22 34Q18 20 32 22Q40 10 50 20Q66 14 66 34', ice: 'M30 48L50 92L70 48ZM30 46Q26 24 42 26Q50 8 62 24Q76 26 70 46', flower: 'M50 40A8 8 0 1 0 50.1 40M50 38Q38 14 50 12Q62 14 50 38M58 44Q82 32 84 44Q82 56 58 50M54 56Q70 76 58 82Q46 82 50 58M42 54Q22 70 18 58Q18 46 42 48M50 60V94',
  book: 'M50 26Q34 16 14 22V78Q34 72 50 82Q66 72 86 78V22Q66 16 50 26V82', shoe: 'M14 40V74H88Q88 62 70 58Q56 54 46 38L36 46ZM14 66H88', cross: 'M40 14H60V40H86V60H60V86H40V60H14V40H40Z', fork: 'M30 12V40Q30 50 37 50V90M44 12V40Q44 50 37 50M37 12V40M66 90V12Q80 22 78 54H66', ring: 'M50 40A22 22 0 1 0 50.1 40M40 14H60L68 24L50 42L32 24ZM32 24H68', wine: 'M32 12H68Q72 48 50 52Q28 48 32 12ZM50 52V86M34 88H66M33 30H67', shirt: 'M36 16Q50 28 64 16L88 30L78 48L70 44V86H30V44L22 48L12 30Z', wheel: 'M28 48A18 18 0 1 0 28.1 48M74 48A18 18 0 1 0 74.1 48M28 66L42 36H64L74 66M42 36L52 66H28M52 66L64 36L60 24H70M36 32H48',
};
const ICON_OF = { cafe: 'cup', bakery: 'pretzel', hairdresser: 'scissors', restaurant: 'fork', fast_food: 'fork', pub: 'beer', bar: 'wine', alcohol: 'wine', pharmacy: 'cross', medical_supply: 'cross', optician: 'glasses', ice_cream: 'ice', florist: 'flower', books: 'book', stationery: 'book', shoes: 'shoe', jewelry: 'ring', clothes: 'shirt', tailor: 'scissors', bicycle: 'wheel', locksmith: 'key', confectionery: 'cup', nightclub: 'wine' };

const N = 1024, paper = () => { const c = document.createElement('canvas'); c.width = c.height = N; return c; };
const mipped = t => { t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true; return slimTexture(t); };
/** 2 x 16 word cells of 512 x 64 in each of four channels; the last quarter of the fourth holds 8 x 2 icons of 128. */
function wordSheet() {
  const a = paper(), c = a.getContext('2d', { willReadFrequently: true }), cells = {}, wide = [], icons = {}, d = new Uint8Array(N * N * 4), jobs = [];
  for (const k in WORDS) cells[k] = WORDS[k].split(',').map(w => jobs.push(w.split('|')) - 1); if (jobs.length > 120) throw new Error('too many shop words for the sheet');
  for (let l = 0; l < 4; l++) {
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#000'; c.fillRect(0, 0, N, N); c.fillStyle = c.strokeStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let i = l * 32; i < min(jobs.length, l * 32 + 32); i++) { const [text, f] = jobs[i]; c.font = FONTS[f]; const m = c.measureText(text).width, s = min(1.12, 488 / m); c.setTransform(s, 0, 0, s, i % 2 * 512 + 256, ((i % 32 >> 1) + .5) * 64 + 2); c.fillText(text, 0, 0); wide[i] = m * s / 512; }
    if (l === 3) { c.lineWidth = 6; c.lineCap = c.lineJoin = 'round'; Object.keys(ICONS).forEach((k, i) => { c.setTransform(1.16, 0, 0, 1.16, i % 8 * 128 + 6, 768 + (i >> 3) * 128 + 6); c.stroke(new Path2D(ICONS[k])); icons[k] = i; }); }
    const px = c.getImageData(0, 0, N, N).data; for (let y = 0; y < N; y++) for (let x = 0, p = y * N * 4, o = (N - 1 - y) * N * 4 + l; x < N; x++, p += 4, o += 4) d[o] = px[p];
  }
  a.width = a.height = 0; return { words: mipped(new THREE.DataTexture(d, N, N)), cells, wide, icons };
}

const SHEET = { h: [0, 768, 192, 192], plan: [192, 768, 192, 256], menu: [384, 768, 160, 240], lunch: [544, 768, 160, 240], map: [704, 768, 160, 240], letter: [864, 768, 64, 64], eu: [928, 768, 96, 64], de: [864, 832, 64, 48], ac: [928, 832, 64, 48], glass: [864, 880, 160, 48] };
/** Texture rectangle [u0, v0, u1, v1] of a picture. */
const pic = k => { const [x, y, w, h] = SHEET[k]; return [(x + 1) / N, 1 - (y + h - 1) / N, (x + w - 1) / N, 1 - (y + 1) / N]; };
/** Eight invented posters of 256 x 384 on top, small panels below. */
function pictureSheet() {
  const a = paper(), g = a.getContext('2d'), R = seeded(9), H = '"Helvetica Neue", Arial, sans-serif', F = 'Futura, "Century Gothic", sans-serif', D = 'Didot, Georgia, serif', S = '"Snell Roundhand", "Brush Script MT", cursive';
  const box = (col, x, y, w, h) => { g.fillStyle = col; g.fillRect(x, y, w, h); }, text = (s, x, y, font, col, al = 'center') => { g.fillStyle = col; g.font = font; g.textAlign = al; g.textBaseline = 'alphabetic'; g.fillText(s, x, y); }, disc = (x, y, r, col) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
  const on = (x, y, w, h, s, f) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); g.scale(s, s); f(); g.restore(); }, at = (k, s, f) => on(...SHEET[k], s, f);
  box('#777', 0, 0, N, N);
  [
    () => { box('#14213d', 0, 0, 256, 384); for (let i = 0; i < 7; i++) { g.strokeStyle = ['#fca311', '#e5e5e5', '#e63946'][i % 3]; g.lineWidth = 7; g.beginPath(); g.arc(150, 190, 22 + i * 15, i * .8, i * .8 + 3.6); g.stroke(); } text('JAZZ', 20, 66, `700 62px ${F}`, '#fff', 'left'); text('im Hof', 22, 100, `400 28px ${F}`, '#fca311', 'left'); text('Freitag 20 Uhr', 22, 350, `500 22px ${H}`, '#fff', 'left'); text('Eintritt frei', 22, 372, `400 16px ${H}`, '#bbb', 'left'); },
    () => { box('#ffd23f', 0, 0, 256, 384); box('#ee4266', 0, 230, 256, 70); text('Floh-', 128, 90, `700 74px ${H}`, '#22223b'); text('markt', 128, 160, `700 74px ${H}`, '#22223b'); text('Sonntag 10–17 Uhr', 128, 274, `700 24px ${H}`, '#fff'); text('Trödel · Bücher · Platten', 128, 340, `400 18px ${H}`, '#22223b'); },
    () => { box('#2d1e40', 0, 0, 256, 384); for (let i = 0; i < 13; i++) box(`hsl(${280 + i * 4}, 40%, ${32 + i * 3}%)`, 26 + i * 16, 80 + abs(i - 6) * 17, 11, 190 - abs(i - 6) * 17); text('Orgelnacht', 128, 54, `italic 400 42px ${D}`, '#f2e9e4'); text('Werke aus vier Jahrhunderten', 128, 318, `400 16px ${D}`, '#f2e9e4'); text('Samstag 21 Uhr', 128, 350, `400 24px ${D}`, '#d4a373'); },
    () => { box('#f1faee', 0, 0, 256, 384); g.fillStyle = '#e63946'; g.beginPath(); g.moveTo(0, 210); g.lineTo(256, 90); g.lineTo(256, 230); g.lineTo(0, 350); g.fill(); text('STADTLAUF', 128, 60, `700 38px ${H}`, '#1d3557'); g.save(); g.translate(128, 235); g.rotate(-.44); text('10 km', 0, 14, `700 66px ${H}`, '#fff'); g.restore(); text('Start 9 Uhr am Markt', 128, 368, `500 19px ${H}`, '#1d3557'); },
    () => { box('#e9edc9', 0, 0, 256, 384); disc(90, 190, 62, '#588157'); disc(170, 230, 50, '#d4a373'); box('#344e41', 100, 150, 34, 140); disc(180, 150, 26, '#e07a5f'); text('Kunst im', 24, 56, `600 36px ${F}`, '#344e41', 'left'); text('Garten', 24, 94, `600 36px ${F}`, '#344e41', 'left'); text('Skulpturen · Mai bis Oktober', 24, 356, `400 15px ${H}`, '#344e41', 'left'); },
    () => { box('#101010', 0, 0, 256, 384); g.strokeStyle = '#8d99ae'; g.lineWidth = 2; for (let i = 0; i < 60; i++) { const x = R() * 270, y = R() * 300; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 9, y + 34); g.stroke(); } text('Der Regen-', 128, 150, `400 44px ${D}`, '#fff'); text('könig', 128, 196, `400 44px ${D}`, '#fff'); box('#d90429', 58, 218, 140, 4); text('Schauspiel in drei Akten', 128, 336, `400 17px ${D}`, '#edf2f4'); text('Theater · täglich 19.30', 128, 362, `400 17px ${D}`, '#d90429'); },
    () => { box('#6a040f', 0, 0, 256, 384); for (let r = 0; r < 5; r++) for (let i = 0; i <= 4 - r; i++) disc(84 + i * 22 + r * 11, 130 + r * 20, 12, ['#9d4edd', '#7b2cbf', '#5a189a'][(r + i) % 3]); text('Weinfest', 128, 74, `italic 700 50px ${D}`, '#ffe5b4'); text('am Marktplatz', 128, 290, `400 26px ${D}`, '#ffe5b4'); text('Musik · Flammkuchen · Wein', 128, 350, `400 16px ${H}`, '#ffe5b4'); },
    () => { const q = g.createLinearGradient(0, 0, 0, 384); q.addColorStop(0, '#03045e'); q.addColorStop(1, '#ff7b00'); g.fillStyle = q; g.fillRect(0, 0, 256, 384); for (let i = 0; i < 50; i++) disc(R() * 256, R() * 200, .6 + R() * 1.6, '#fff'); box('#111', 40, 230, 176, 92); box('#fdf0d5', 46, 236, 164, 80); text('Kino unter', 128, 82, `600 36px ${F}`, '#fff'); text('Sternen', 128, 122, `600 44px ${F}`, '#ffd166'); text('Juli und August', 128, 362, `500 20px ${F}`, '#03045e'); },
  ].forEach((f, i) => on(i % 4 * 256, (i >> 2) * 384, 256, 384, 1, f));
  at('h', .75, () => { box('#0a7a3b', 0, 0, 256, 256); disc(128, 128, 106, '#ffd100'); box('#0a7a3b', 76, 64, 28, 128); box('#0a7a3b', 152, 64, 28, 128); box('#0a7a3b', 90, 114, 76, 28); });
  at('plan', 1, () => { box('#f7f7f4', 0, 0, 192, 256); box('#0a7a3b', 0, 0, 192, 34); text('Fahrplan', 12, 25, `700 21px ${H}`, '#fff', 'left'); for (let r = 0; r < 18; r++) { text(String(r + 5).padStart(2, '0'), 12, 56 + r * 11, `700 9px ${H}`, '#222', 'left'); for (let k = 0; k < 6; k++) text(String(round(k * 10 + R() * 3)).padStart(2, '0'), 42 + k * 24, 56 + r * 11, `400 9px ${H}`, '#444', 'left'); } });
  [['menu', 'Frühstück', 'ab 9 Uhr', ['Rührei mit Speck  7,50', 'Müsli mit Obst  5,90', 'Croissant  2,40', 'Kaffee  3,20', 'frischer Saft  4,50']], ['lunch', 'Heute', 'Mittagstisch', ['Sauerbraten  14,90', 'Reibekuchen  9,50', 'Suppe des Tages  6,80', 'Flammkuchen  11,20', 'Limonade  4,20']]].forEach(([k, h, s, l]) => at(k, .625, () => { box('#6b4a2c', 0, 0, 256, 384); box('#20262a', 14, 14, 228, 356); text(h, 128, 74, `400 46px ${S}`, '#fff'); text(s, 128, 110, `400 22px ${D}`, '#ffd166'); l.forEach((t, i) => text(t, 128, 162 + i * 38, `400 20px ${D}`, '#eee')); }));
  at('map', .625, () => { box('#efe9dc', 0, 0, 256, 384); g.strokeStyle = '#fff'; for (let i = 0; i < 46; i++) { g.lineWidth = 2 + R() * 5; g.beginPath(); g.moveTo(R() * 256, 40 + R() * 340); g.lineTo(R() * 256, 40 + R() * 340); g.stroke(); } for (let i = 0; i < 9; i++) box('#bcd6a4', R() * 220, 60 + R() * 280, 24 + R() * 40, 18 + R() * 30); box('#1d3557', 0, 0, 256, 44); text('Stadtplan', 14, 31, `700 24px ${H}`, '#fff', 'left'); disc(128, 215, 8, '#e63946'); });
  at('letter', .5, () => { box('#f5bd00', 0, 0, 128, 128); g.strokeStyle = '#1a1a1a'; g.lineWidth = 7; g.strokeRect(24, 38, 80, 54); g.beginPath(); g.moveTo(24, 40); g.lineTo(64, 70); g.lineTo(104, 40); g.stroke(); });
  at('eu', 1, () => { box('#003399', 0, 0, 96, 64); for (let i = 0; i < 12; i++) disc(48 + 20 * sin(i / 12 * TAU), 32 + 20 * cos(i / 12 * TAU), 2.8, '#ffcc00'); }); at('de', 1, () => { box('#111', 0, 0, 64, 16); box('#c8102e', 0, 16, 64, 16); box('#ffcd00', 0, 32, 64, 16); }); at('ac', 1, () => { box('#ffd100', 0, 0, 64, 24); box('#111', 0, 24, 64, 24); });
  [['Weißglas', '#e8ecea', '#222'], ['Grünglas', '#1f6b3a', '#fff'], ['Braunglas', '#6b3f1d', '#fff']].forEach(([t, f, e], i) => on(864, 880 + i * 48, 160, 48, 1, () => { box(f, 0, 0, 160, 48); text(t, 80, 33, `700 26px ${H}`, e); }));
  const t = mipped(new THREE.CanvasTexture(a)); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---- the shader
const uEye = { value: new THREE.Vector3() }, colours = (n, a) => `const vec3 ${n}[ ${a.length} ] = vec3[ ${a.length} ]( ${a.map(h => `vec3( ${new THREE.Color(h).toArray().map(x => x.toFixed(4)).join(', ')} )`).join(', ')} );`;
const BACK = ['#f4f1ea', '#17402f', '#151515', '#16294d', '#b3202a', '#efe3c8', '#3a3f44', '#f2c230', '#5c1626', '#0f6a70', '#c9cdd0', '#4a2f1d'], FRONT = ['#b3202a', '#efe3c8', '#d9ae54', '#ffffff', '#ffffff', '#5a3418', '#ffffff', '#1a1a1a', '#efe0c0', '#ffffff', '#1d1d1d', '#f0dfba'];
const CLOTHS = ['#a8232d', '#1f5135', '#20406f', '#e9dfc7', '#c9762b', '#6d1f33', '#4d5257', '#d9b04a', '#2f6f78', '#8a8f94', '#35322f', '#7c8f3c'], TINTS = ['#1b1c1e', '#22406e', '#8d1f27', '#d8dade', '#2d5b46', '#6c7278', '#c46a24', '#5a7f9b', '#e8e4d8', '#3a3f44', '#7a5230', '#b9bdc2'];
const SIGNAL = 'float sigT( float id ) { return mod( uTime + floor( id * .5 + .01 ) * 13.7 + mod( id, 2. ) * 22., 44. ); }';      // the clock of signals.js
const at4 = k => { const [a, b, c, d] = pic(k); return `vec4( ${[a, b, c - a, d - b].map(x => x.toFixed(5)).join(', ')} )`; };

/** thin = seen from both sides and cut out by alpha (cloth, signs, spokes, falling water). */
function propMaterial(thin, words, pictures) {
  const opt = thin ? { side: THREE.DoubleSide, alphaTest: .5, alphaToCoverage: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor } : {};
  return patch(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, ...opt }), thin ? 'propThin' : 'prop', {
    vHead: `attribute vec4 aData;\nattribute vec4 aI;\nattribute vec3 aUv;\nuniform vec3 uEye;\nflat varying vec4 vD;\nflat varying vec4 vI;\nvarying vec2 vM;`,
    vMain: /* glsl */`
      vD = vec4( floor( aData.x * 255. + .5 ), aData.yzw ); vI = aI; vM = aUv.xy;
      #ifdef USE_INSTANCING
        if ( vD.x == 15. || vD.x == 12. ) vM.x *= length( instanceMatrix[ 2 ].xyz );      // signs and cloth: metres along the front
        if ( vD.x == 16. ) { float k = aUv.y / 2., t = uTime * 4.2 + instanceMatrix[ 3 ].x; transformed.z += ( sin( t - k * 7.5 ) * .14 + sin( t * .53 - k * 4. ) * .12 ) * k; transformed.y -= k * k * ( .16 + .10 * sin( t * .31 ) ); vM = vec2( k, aUv.x ); }
        transformed *= 1. - smoothstep( .70, 1., distance( uEye, instanceMatrix[ 3 ].xyz ) / aUv.z );      // shrinks away before it is dropped
      #endif`,
    fHead: /* glsl */`
      flat varying vec4 vD; flat varying vec4 vI; varying vec2 vM; uniform sampler2D tWords, tPics; float gRough = .6, gMetal = 0.; vec3 gTrans = vec3( 0. ), gWave = vec3( 0. );
      ${colours('SB', BACK)} ${colours('SF', FRONT)} ${colours('CL', CLOTHS)} ${colours('TI', TINTS)} ${SIGNAL}
      float ink( vec2 uv, float layer ) { return sqrt( dot( texture2D( tWords, uv ), vec4( equal( vec4( layer ), vec4( 0., 1., 2., 3. ) ) ) ) ); }
      float word( float i, vec2 p ) { float c = mod( i, 32. ), w = ink( vec2( ( mod( c, 2. ) + .5 + p.x ) * .5, 1. - ( floor( c * .5 ) + .5 - p.y ) / 16. ), floor( i / 32. ) ); return abs( p.x ) < .497 && abs( p.y ) < .47 ? w : 0.; }
      float icon( float i, vec2 p ) { float w = ink( vec2( ( mod( i, 8. ) + .5 + p.x ) / 8., 1. - ( 6. + floor( i / 8. ) + .5 - p.y ) / 8. ), 3. ); return max( abs( p.x ), abs( p.y ) ) < .49 ? w : 0.; }
      vec3 pal( vec3 c ) { return c * mix( .86, 1.12, fract( vI.x * 7.31 ) ); }`,
    color: /* glsl */`
      float code = vD.x, alpha = 1.; vec3 c = pow( vD.yzw, vec3( 2.2 ) ), up0 = normalize( ( vec4( normalize( vNormal ), 0. ) * viewMatrix ).xyz )${thin ? ' * ( gl_FrontFacing ? 1. : - 1. )' : ''};
      float grime = fbm( vM * 1.7 + vI.x * 40. ), high = vW.y - vGround; int pi = int( clamp( floor( vI.y + .5 ), 0., 11. ) );
      if ( code == 0. ) { c *= mix( .86, 1.08, grime ); gRough = .48; }
      else if ( code == 1. ) { gMetal = .75; gRough = .42 + .2 * grime; }
      else if ( code == 2. ) { float g = noise( vec2( vM.x * 34., vM.y * 2.2 ) + vI.x * 50. ) * .6 + noise( vec2( vM.x * 90., vM.y * 5. ) ) * .4; c *= mix( .62, 1.25, g ); gRough = .72; }
      else if ( code == 3. ) { c *= mix( .66, 1.16, fbm( vM * 2.3 + vW.xz * .3 ) ) * mix( .9, 1.1, noise( vM * 46. ) ); gRough = .88; }
      else if ( code == 4. ) gRough = .85;
      else if ( code == 5. ) { vec4 r = ${at4('glass')}; c = texture2D( tPics, r.xy + vM * r.zw - vec2( 0., vI.z * .046875 ) ).rgb; gRough = .5; }
      else if ( code == 6. ) { float h = .3 * fract( vI.x * 3.7 ); gEmit = mix( vec3( .95, .86, .72 ), vec3( 1., .66, .36 ), vI.y ) * smoothstep( .25 + h, .45 + h, uLampOn ) * 9.; c = vec3( .55, .56, .54 ); gRough = .2; }
      else if ( code >= 7. && code <= 9. ) {
        float t = sigT( vI.w ); vec3 l = code == 7. ? vec3( 1., .045, .02 ) : code == 8. ? vec3( 1., .52, .03 ) : vec3( .04, 1., .42 ); bool lit = code == 7. ? t >= 20. : code == 8. ? ( t >= 17. && t < 20. ) || t >= 42.5 : t < 17.;
        c = l * .05 + .01; gRough = .25; if ( lit ) gEmit = l * ( .75 + .35 * smoothstep( .5, .2, length( fract( vM * 48. ) - .5 ) ) ) * mix( 6., 2.6, uNight );
      }
      else if ( code == 10. ) { c = texture2D( tPics, vM ).rgb * mix( .85, 1.05, grime ); gRough = .5; }
      else if ( code == 11. ) { c = vec3( .018, .036, .034 ); gRough = .04; vec2 w = vW.xz; gWave = vec3( noise( w * 7. + uTime * 1.7 ) - noise( w * 6. - uTime * 1.4 + 9. ), 0., noise( w * 6.5 + 40. - uTime * 1.5 ) - noise( w * 7.5 + uTime * 1.6 ) ) * .35; }
      else if ( code == 12. ) {
        c = pal( CL[ pi ] ); if ( vI.w > .5 && fract( vM.x / .44 ) > .5 ) c = vec3( .74, .71, .64 );
        c *= mix( .80, 1.05, fbm( vM * 1.3 + vI.x * 30. ) ); gTrans = c; gRough = .82; if ( vM.y > .5 ) alpha = 1. - smoothstep( - .012, .012, vM.y - 1.17 - .035 * cos( vM.x * 21. ) );      // scalloped edge
      }
      else if ( code == 13. ) { c = pal( TI[ pi ] ) * mix( .85, 1.06, grime ); gRough = .34; }
      else if ( code == 14. ) { float v = smoothstep( .42, .68, fbm( vM * 3.1 + vI.x * 20. ) + .28 * up0.y ); c = mix( vec3( .23, .135, .070 ), vec3( .105, .235, .190 ), v ); gMetal = mix( .85, .1, v ); gRough = mix( .38, .75, v ); }
      else if ( code == 15. ) {
        // info: letter scale, colours, word, style (0 lit box, 1 framed board, 2 loose letters)
        bool face = vD.y > .5; float w = word( floor( vI.z + .5 ), vM / ( vec2( 4., .5 ) * vI.x ) ), px = fwidth( vM.y ); w = face ? smoothstep( .42, .60, w ) : 0.;
        if ( vI.w > 1.5 ) { alpha = w; c = SB[ pi ]; gEmit = c * .75 * uNight; }
        else { float rim = face ? smoothstep( .245 - px, .245, abs( vM.y ) ) : 1.; c = mix( SB[ pi ], SF[ pi ], max( w, vI.w < .5 ? 0. : rim * .8 ) ); gEmit = c * ( vI.w < .5 ? .62 : .10 ) * uNight * ( face ? 1. : .3 ); c *= mix( .84, 1.04, grime ); }
        gRough = .38;
      }
      else if ( code == 16. ) { vec4 r = vI.x < .34 ? ${at4('de')} : vI.x < .67 ? ${at4('eu')} : ${at4('ac')}; c = texture2D( tPics, r.xy + vM * r.zw ).rgb; gTrans = c; gRough = .8; }
      else if ( code == 17. ) { alpha = smoothstep( .40, .62, noise( vec2( vM.x * 22., vM.y * 2.6 + uTime * 5.5 ) ) * .7 + noise( vec2( vM.x * 60., vM.y * 6. + uTime * 9. ) ) * .4 ); c = vec3( .62, .68, .70 ); gRough = .15; }
      else if ( code == 18. ) { float r = length( vM ), k = abs( fract( atan( vM.y, vM.x ) * 3.1831 + r * 2.4 ) - .5 ) * .31416 * r, w = max( fwidth( vM.x ), fwidth( vM.y ) ); alpha = r > .315 ? 0. : ( 1. - smoothstep( .0022, .0022 + w, k ) ) * ( 1. - smoothstep( .006, .012, w ) ); c = vec3( .55 ); gMetal = .7; gRough = .35; }
      else if ( code == 19. ) {
        // posters: u counts pictures, instance and place choose which one
        float i = mod( floor( vM.x ) + vI.z, 8. ); vec2 k = vec2( .25, .375 ); c = textureGrad( tPics, vec2( mod( i, 4. ) + fract( vM.x ), 0. ) * k + vec2( 0., 1. - ( floor( i / 4. ) + 1. - vM.y ) * .375 ), dFdx( vM ) * k, dFdy( vM ) * k ).rgb;
        gEmit = c * vD.y * uLampOn * 1.1; gRough = mix( .55, .12, vD.y ); c *= mix( mix( .8, 1.05, grime ), 1., vD.y );
      }
      else if ( code == 20. ) { float f = noise( vM * 40. ), g = noise( vM * 17. + 5. ); c = mix( vec3( .030, .070, .014 ), vec3( .110, .170, .036 ), f ); if ( g > .66 && uSnow < .5 ) c = pal( vec3( .55, .10, .18 ) ); gRough = .8; gAO = .55 + .45 * f; }
      else if ( code == 21. ) { float w = vD.y > .5 ? smoothstep( .35, .6, icon( floor( vI.z + .5 ), vM ) ) : 0.; if ( max( abs( vM.x ), abs( vM.y ) ) > .455 ) w = 1.; c = mix( SB[ pi ], SF[ pi ], w ); gEmit = c * .60 * uNight; gRough = .4; }
      if ( max( gEmit.r, gEmit.g ) < .001 ) c *= mix( .70, 1., smoothstep( 0., .35, high + .1 * grime ) );      // splashed dirt near the ground
      bool moving = code == 11. || code == 17. || code == 16.; float sn = moving ? 0. : uSnow * smoothstep( .35, .75, up0.y + .3 * ( noise( vM * 6. ) - .5 ) ), wet = uWet * ( 1. - sn );
      if ( ! moving && code != 6. ) { c *= mix( 1., code == 2. || code == 3. || code == 12. ? .6 : .85, wet ); gRough *= mix( 1., .5, wet ); }
      gSnow = sn; c = mix( c, vec3( .80, .83, .88 ), sn ); gRough = mix( gRough, .85, sn ); gMetal *= 1. - sn; gTrans *= 1. - sn; diffuseColor = vec4( c, alpha );`,
    rough: 'roughnessFactor = gRough;',
    normal: /* glsl */`metalnessFactor = gMetal; if ( code == 11. ) normal = normalize( ( viewMatrix * vec4( normalize( vec3( gWave.x, 1., gWave.z ) ), 0. ) ).xyz );
      if ( code == 16. ) normal = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );`,
    after: thin ? /* glsl */`
      #if NUM_DIR_LIGHTS > 0
        gl_FragColor.rgb += gTrans * directionalLights[ 0 ].color * sunShadow * max( 0., - dot( nW, uSunDir ) ) * .16;      // sun through cloth
      #endif
      gRefl = 1. - diffuseColor.a;` : '',
  }, { tWords: { value: words }, tPics: { value: pictures }, uEye });
}
/** Spokes and falling water throw no shadow. */
function thinDepth() {
  const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); m.customProgramCacheKey = () => 'propDepth';
  m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aData;').replace('#include <begin_vertex>', '#include <begin_vertex>\nif ( abs( aData.x * 255. - 17.5 ) < .7 ) transformed *= 0.;'); }; return m;
}
const paneMaterial = () => patch(new THREE.MeshStandardMaterial({ roughness: .06, metalness: 0, color: 0x9fb4ae, transparent: true, opacity: .20, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }), 'propPane', {
  vHead: 'attribute vec3 aUv;\nvarying vec2 vM;', vMain: 'vM = aUv.xy;', fHead: 'varying vec2 vM;', color: 'diffuseColor.a += .25 * step( .5, fract( vM.y * 12. ) ) * step( abs( vM.y - 1.35 ), .125 ) + .10 * fbm( vM * 2. );',      // printed stripes at eye level
  after: 'gl_FragColor.a = clamp( gl_FragColor.a + dot( reflectedLight.indirectSpecular + reflectedLight.directSpecular, vec3( .33 ) ) * .8, 0., .9 );',
});

// ---- models. far = the simple version
/** Flat luminaire over the road, glass below. */
function luminaire(k, x, y, l, w, far) {
  const u = y - (far ? .022 : .024), a = l * .42, b = w * .40; k.ink(PAINT, 0x4a5055); if (far) k.box(x, y - .02, 0, l, .09, w); else k.box(x, y, 0, l, .035, w, .96).box(x - .02, y + .035, 0, l * .86, .05, w * .80, .72).box(x, y - .022, 0, l * .90, .022, w * .86);
  k.ink(LAMP).quad([x - a, u, -b], [x + a, u, -b], [x + a, u, b], [x - a, u, b]);
}
const plinth = (k, w, h) => k.ink(STONE, 0x9a958a).box(0, 0, 0, w + .22, .16, w + .22).box(0, .16, 0, w + .08, .10, w + .08, .92).box(0, .26, 0, w * .84, h - .40, w * .84).box(0, h - .14, 0, w, .14, w);
/** Robed figure, 1.87 m tall at s = 1. */
function figure(k, y, s, reads, z = 0) {
  const limb = (pts, r, n = 7) => k.tube(pts.map(p => p.map(q => q * s)), r.map(q => q * s), n); k.ink(BRONZE).at(0, y, z);
  k.lathe([[.30, 0], [.33, .04], [.27, .35], [.235, .70], [.20, 1.0], [.215, 1.15], [.255, 1.34], [.24, 1.45], [.13, 1.53], [.062, 1.57], [.060, 1.64]].map(p => p.map(q => q * s)), 14, true, .78, 1);
  for (let i = 0; i < 7; i++) { const a = -1.3 + i * .43; limb([[cos(a) * .255, .03, sin(a) * .325], [cos(a) * .20, .6, sin(a) * .25], [cos(a + .1) * .155, 1.0, sin(a + .1) * .195]], [.024, .010], 5); }      // folds
  k.at(.015 * s, y + 1.745 * s, z).ball(.098 * s, .128 * s, .088 * s, 11, 8).at(-.02 * s, y + 1.79 * s, z).ball(.105 * s, .105 * s, .098 * s, 10, 6).at(0, y, z);
  limb([[0, 1.42, .235], [-.03, 1.20, .315], [.05, 1.03, .315], [.24, 1.10, .13]], [.068, .038]); limb(reads ? [[0, 1.42, -.235], [.03, 1.20, -.32], [.16, 1.06, -.30], [.28, 1.14, -.10]] : [[0, 1.42, -.235], [.02, 1.55, -.36], [.10, 1.78, -.42], [.13, 1.95, -.40]], [.068, .038]);
  if (reads) k.at(.30 * s, y + 1.14 * s, z, 0, 0, .5).box(0, 0, 0, .05 * s, .24 * s, .20 * s); k.at();
}
const MODELS = {
  lamp0: far => k => { k.ink(METAL, 0x555b60); if (!far) k.lathe([[.10, 0], [.10, .04], [.085, .06], [.085, .95], [.062, 1.0]], 10); k.tube([[0, far ? 0 : .95, 0], [0, 5.0, 0]], [.062, .042], far ? 4 : 9, false).tube(far ? [[0, 5.0, 0], [.72, 5.5, 0]] : [[0, 5.0, 0], [.05, 5.24, 0], [.2, 5.42, 0], [.45, 5.50, 0], [.74, 5.52, 0]], [.042, .028], far ? 4 : 7); luminaire(k, 1.0, 5.5, .62, .25, far); },
  lamp1: far => k => {
    const n = far ? 5 : 12; k.ink(PAINT, 0x1d2824).lathe(far ? [[.13, 0], [.09, .8], [.045, .9], [.035, 3.78], [.09, 3.93]] : [[.17, 0], [.17, .10], [.13, .14], [.125, .62], [.15, .66], [.15, .72], [.075, .84], [.06, 1.0], [.055, 1.9], [.075, 1.93], [.075, 1.98], [.05, 2.02], [.038, 3.55], [.065, 3.58], [.065, 3.63], [.035, 3.68], [.035, 3.78], [.10, 3.90], [.115, 3.93]], n);
    if (!far) { k.tube([[0, 3.45, -.28], [0, 3.45, .28]], .014, 6); for (let a = 0; a < 6; a++) { const c = cos(a / 6 * TAU), s = sin(a / 6 * TAU); k.tube([[c * .115, 3.93, s * .115], [c * .205, 4.40, s * .205]], .010, 4, false); } }
    k.ink(LAMP).lathe([[.105, 3.93], [.193, 4.40]], 6).ink(PAINT, 0x1d2824).lathe(far ? [[.235, 4.39], [.05, 4.62], [0, 4.76]] : [[.19, 4.385], [.24, 4.39], [.235, 4.43], [.13, 4.55], [.06, 4.61], [.06, 4.65], [.03, 4.67], [.035, 4.71], [0, 4.79]], far ? 6 : 12);
  },
  lamp2: far => k => { k.ink(METAL, 0x6a7075); if (!far) k.lathe([[.15, 0], [.15, .04], [.12, .07], [.12, 1.1], [.09, 1.16]], 10); k.tube([[0, far ? 0 : 1.1, 0], [0, 7.1, 0]], [.09, .058], far ? 4 : 9, false).tube(far ? [[0, 7.1, 0], [.6, 7.8, 0], [1.7, 8.02, 0]] : [[0, 7.1, 0], [.08, 7.42, 0], [.32, 7.70, 0], [.75, 7.88, 0], [1.25, 7.97, 0], [1.72, 8.02, 0]], [.058, .034], far ? 4 : 7); luminaire(k, 2.0, 8.0, .78, .30, far); },
  signal: far => k => {
    k.ink(METAL, 0x6d7377); if (!far) k.lathe([[.085, 0], [.085, .3], [.057, .34]], 9); k.tube([[0, 0, 0], [0, 3.42, 0]], .057, far ? 4 : 9).ink(BLACK, 0x141617).box(.13, 2.27, 0, .16, .96, .31);
    if (!far) { k.box(.055, 2.16, 0, .012, 1.18, .54).ink(PAINT, 0xe8e8e4); for (const s of [-1, 1]) k.box(.056, 2.16, s * .275, .014, 1.18, .02).box(.056, s < 0 ? 2.14 : 3.34, 0, .014, .02, .57); k.ink(PAINT, 0xe0a800).box(.085, 1.0, 0, .07, .2, .10); }
    [[RED, 3.08], [YELLOW, 2.76], [GREEN, 2.44]].forEach(([c, y]) => {
      k.ink(c).at(.2115, y, 0, PI / 2).disc(.10, 0, far ? 8 : 18); if (far) return; k.ink(BLACK, 0x101112);      // visor above the lens
      const q = (t, z, r) => [cos(t) * r, sin(t) * r, z], out = t => .05 + .11 * max(0, sin(t) * .5 + .5); for (let i = 0; i < 10; i++) { const a = -.45 + i / 10 * (PI + .9), b = -.45 + (i + 1) / 10 * (PI + .9); k.quad(q(a, 0, .112), q(b, 0, .112), q(b, out(b), .112), q(a, out(a), .112)).quad(q(b, 0, .108), q(a, 0, .108), q(a, out(a), .108), q(b, out(b), .108)); }
    }); k.at();
  },
  benchA: k => { k.ink(PAINT, 0x23282a); for (const z of [-.7, .7]) k.tube([[.22, 0, z], [.20, .40, z], [-.18, .40, z], [-.32, .86, z]], .022, 6).tube([[-.18, .40, z], [-.26, 0, z]], .022, 6).tube([[.20, .40, z], [.24, .62, z], [-.22, .62, z]], .016, 5); k.ink(WOOD, 0x8a5a34); for (let i = 0; i < 5; i++) k.box(.20 - i * .088, .415, 0, .072, .032, 1.8); for (let i = 0; i < 3; i++) k.at(-.215 - i * .042, .55 + i * .115, 0, 0, 0, .29).box(0, 0, 0, .028, .088, 1.8); k.at(); },
  benchB: k => { k.ink(STONE, 0xa9a69d).box(0, 0, -.62, .42, .40, .28).box(0, 0, .62, .42, .40, .28).ink(WOOD, 0x94673e); for (let i = 0; i < 5; i++) k.box(-.2 + i * .1, .40, 0, .085, .05, 1.9); },
  bin: k => { k.ink(METAL, 0x5a5f63).tube([[-.24, 0, 0], [-.24, 1.12, 0]], .028, 7).ink(TINT).lathe([[0, .30], [.17, .30], [.20, .86], [.215, .87], [.215, .90], [.185, .90]], 14).ink(BLACK, 0x0c0c0c).lathe([[.185, .90], [.17, .78], [0, .78]], 14).ink(METAL, 0x70767a).box(-.02, 1.10, 0, .52, .02, .44); for (const z of [-.12, .12]) k.tube([[.16, .89, z], [.16, 1.10, z]], .010, 4); k.box(-.21, .5, 0, .05, .3, .12); },
  hoop: k => k.ink(METAL, 0xa9aeb2).tube([[-.38, 0, 0], [-.38, .66, 0], [-.35, .75, 0], [-.27, .80, 0], [.27, .80, 0], [.35, .75, 0], [.38, .66, 0], [.38, 0, 0]], .024, 7, false),
  bike: far => k => {
    const n = far ? 3 : 6, T = [-.21, .74, 0], B = [-.09, .28, 0], A = [-.54, .34], F = [.54, .34], hl = [.375, .62, 0], ht = [.335, .82, 0];
    for (const [x] of [A, F]) { k.at(x, .34, 0).ink(BLACK, 0x161616).ring(.325, .018, far ? 10 : 22, far ? 3 : 5); if (!far) k.ink(METAL, 0xb0b4b8).ring(.302, .008, 22, 4).ink(SPOKES).quad([-.32, -.32, 0], [.32, -.32, 0], [.32, .32, 0], [-.32, .32, 0], [-.32, -.32, .32, .32]).ink(METAL, 0x777777).tube([[0, 0, -.05], [0, 0, .05]], .018, 6).ink(TINT).ring(.36, .012, 10, 4, x < 0 ? .35 : .7, x < 0 ? 3.0 : 2.7); k.at(); }
    k.ink(TINT).tube([B, T], .015, n).tube([B, hl], .018, n).tube([[-.17, .60, 0], ht], .015, n).tube([hl, ht], .019, n); for (const z of far ? [0] : [-.05, .05]) k.tube([[...A, z], [B[0], B[1], z * .5]], .010, n).tube([[...A, z], [T[0], T[1] - .04, z * .3]], .009, n).tube([[hl[0], hl[1], z * .7], [.42, .5, z], [...F, z]], .011, n);
    k.ink(METAL, 0xa0a4a8).tube([T, [-.235, .88, 0]], .012, n).tube([ht, [.30, 1.0, 0]], .012, n).tube([[.12, .98, -.30], [.20, 1.0, -.24], [.31, 1.01, -.08], [.31, 1.01, .08], [.20, 1.0, .24], [.12, .98, .30]], .011, n).ink(BLACK, 0x1a1715).at(-.25, .91, 0).ball(.14, .035, .075, far ? 5 : 9, far ? 3 : 5).at(); if (far) return;
    for (const z of [-.30, .30]) k.tube([[.13, .98, z], [.03, .965, z * 1.03]], .016, 6); k.ink(METAL, 0x777a7d).tube([[-.09, .28, -.09], [-.09, .28, .09]], .014, 6).at(-.09, .28, .055).ring(.085, .006, 14, 4).at();
    for (const s of [-1, 1]) k.ink(METAL, 0x777a7d).tube([[-.09, .28, s * .085], [-.09 + s * .12, .28 - s * .11, s * .09]], .008, 4).ink(BLACK, 0x1a1a1a).box(-.09 + s * .12, .27 - s * .11, s * .13, .09, .02, .08);
    k.ink(BLACK, 0x24262a); for (const z of [-.055, 0, .055]) k.tube([[-.80, .73, z], [-.30, .73, z]], .006, 4); for (const z of [-.055, .055]) k.tube([[-.72, .73, z], [-.54, .36, z]], .005, 4); k.ink(METAL, 0xc4c8ca).at(.44, .80, 0).ball(.03, .035, .035, 7, 4).at();
  },
  bollard: k => k.ink(PAINT, 0x33383c).lathe([[.075, 0], [.07, .03], [.055, .06], [.055, .86], [.05, .90], [.03, .93], [0, .94]], 10).ink(PAINT, 0xe9e9e6).lathe([[.0565, .70], [.0565, .78]], 10),
  stop: k => { const r = pic('plan'); k.ink(METAL, 0x8c9296).tube([[0, 0, 0], [0, 2.95, 0]], .032, 8).at(0, 2.72, 0).ink(PICTURE).disc(.215, .042, 24, pic('h')).disc(.215, -.042, 24, pic('h'), true).ink(METAL, 0x9a9fa3).ring(.217, .012, 24, 4).at().ink(PAINT, 0xd9dcdd).box(0, 1.15, 0, .37, .56, .05).ink(PICTURE).quad([-.165, 1.18, .0265], [.165, 1.18, .0265], [.165, 1.68, .0265], [-.165, 1.68, .0265], r).quad([.165, 1.18, -.0265], [-.165, 1.18, -.0265], [-.165, 1.68, -.0265], [.165, 1.68, -.0265], r); },
  shelter: k => {
    k.ink(PAINT, 0x3b4146); for (const z of [-1.95, -.65, .65, 1.95]) k.box(-.68, 0, z, .07, 2.36, .07); for (const z of [-1.95, 1.95]) k.box(.55, 0, z, .06, 2.36, .06).box(-.06, .28, z, 1.2, .04, .04); k.box(-.68, .28, 0, .04, .04, 3.9).box(-.02, 2.36, 0, 1.66, .11, 4.25).ink(METAL, 0x9aa0a4).box(-.02, 2.47, 0, 1.56, .03, 4.15);
    k.ink(WOOD, 0x8a5a34); for (let i = 0; i < 3; i++) k.box(-.52 + i * .13, .46, -.35, .115, .03, 2.3); k.ink(PAINT, 0x3b4146); for (const z of [-1.3, .6]) k.box(-.42, 0, z, .05, .46, .05);
    k.ink(PAINT, 0x24282b).box(-.05, .32, 1.92, 1.28, 1.86, .14).ink(POSTER, 0xff0000).quad([-.62, .40, 1.992], [.52, .40, 1.992], [.52, 2.10, 1.992], [-.62, 2.10, 1.992], [.002, 0, .998, 1]).quad([.52, .40, 1.848], [-.62, .40, 1.848], [-.62, 2.10, 1.848], [.52, 2.10, 1.848], [3.002, 0, 3.998, 1]);
    k.ink(PICTURE).quad([-.64, 1.0, .98], [-.64, 1.0, .72], [-.64, 1.5, .72], [-.64, 1.5, .98], pic('map')).ink(LAMP).quad([-.5, 2.355, -.08], [.4, 2.355, -.08], [.4, 2.355, .08], [-.5, 2.355, .08]);
  },
  panes: k => { for (const z of [-1.3, 0, 1.3]) k.quad([-.68, .33, z + .6], [-.68, .33, z - .6], [-.68, 2.3, z - .6], [-.68, 2.3, z + .6], [0, .33, 1.2, 2.3]); k.quad([-.62, .33, -1.95], [.5, .33, -1.95], [.5, 2.3, -1.95], [-.62, 2.3, -1.95], [0, .33, 1.1, 2.3]); },
  column: k => {
    k.ink(STONE, 0x8f8d86).lathe([[.72, 0], [.72, .22], [.66, .28], [.66, .34]], 24).ink(PAINT, 0xc9c6ba).lathe([[.62, .3], [.62, 2.9]], 24).ink(PAINT, 0x24483a).lathe([[.66, 2.84], [.78, 2.92], [.80, 3.02], [.72, 3.06], [.60, 3.20], [.36, 3.38], [.12, 3.46], [.10, 3.52], [.13, 3.58], [.10, 3.66], [0, 3.74]], 24);
    k.ink(POSTER); for (let p = 0; p < 5; p++) for (const [y, o] of [[.38, 3], [1.60, 0]]) k.wrap(.628, y, 1.18, (p + .01) / 5 * TAU, (p + .99) / 5 * TAU, 6, p + o + .003, p + o + .997);
  },
  cabinet: k => { k.ink(STONE, 0x8a8a86).box(0, 0, 0, .40, .10, .92).ink(PAINT, 0xa8aca2).box(0, .10, 0, .36, 1.05, .86).ink(PAINT, 0x969a90).box(0, 1.15, 0, .42, .05, .92).ink(BLACK, 0x5c6058).box(.181, .16, 0, .004, .94, .012).box(.184, .62, .06, .02, .12, .03); for (let i = 0; i < 4; i++) for (const z of [-.24, .24]) k.box(.181, .95 + i * .04, z, .004, .014, .26); },
  postbox: k => {
    k.ink(PAINT, 0x54585b).box(0, 0, 0, .14, .72, .20).box(0, 0, 0, .34, .03, .40).ink(PAINT, 0xf5bd00).box(0, .72, 0, .32, .52, .46); const q = (t, z) => [cos(t) * .16, 1.24 + sin(t) * .10, z];
    for (let i = 0; i < 8; i++) { const a = i / 8 * PI, b = (i + 1) / 8 * PI; k.quad(q(a, .23), q(a, -.23), q(b, -.23), q(b, .23)); for (const s of [1, -1]) { const e = k.v(0, 1.24, s * .23, 0, 0, s, 0, 0); k.v(...q(a, s * .23), 0, 0, s, 0, 0); k.v(...q(b, s * .23), 0, 0, s, 0, 0); k.i.push(e, e + (s > 0 ? 1 : 2), e + (s > 0 ? 2 : 1)); } }
    k.ink(BLACK, 0x1a1a1a).box(.162, 1.15, 0, .008, .035, .32).ink(PICTURE).quad([.1615, .84, .12], [.1615, .84, -.12], [.1615, 1.08, -.12], [.1615, 1.08, .12], pic('letter'));
  },
  flag: k => { k.ink(PAINT, 0xe6e7e6).lathe([[.09, 0], [.09, .12], [.055, .16], [.032, 7.4], [.055, 7.42], [.055, 7.50], [0, 7.55]], 9).ink(FLAG); for (let i = 0; i < 14; i++) { const a = i / 14 * 2, b = (i + 1) / 14 * 2, o = k.v(a + .04, 6.05, 0, 0, 0, 1, 0, a); k.v(b + .04, 6.05, 0, 0, 0, 1, 0, b); k.v(b + .04, 7.3, 0, 0, 0, 1, 1, b); k.v(a + .04, 7.3, 0, 0, 0, 1, 1, a); k.i.push(o, o + 1, o + 2, o, o + 2, o + 3); } },
  fountain: k => {
    k.ink(STONE, 0xa39d90).lathe([[1.42, 0], [1.42, .12], [1.30, .16], [1.30, .50], [1.38, .54], [1.38, .64], [1.16, .64], [1.16, .30]], 8).lathe([[.30, .3], [.30, .52], [.17, .58], [.13, 1.02], [.18, 1.10], [.60, 1.28], [.62, 1.36], [.54, 1.36], [.40, 1.26]], 16).lathe([[.10, 1.26], [.07, 1.62], [.14, 1.70], [.10, 1.80], [0, 1.88]], 10);
    k.ink(WATER); for (const [r, y, n] of [[1.17, .50, 8], [.55, 1.33, 16]]) k.at(0, y, 0, 0, -PI / 2).disc(r, 0, n); k.at().ink(FALL).lathe([[.74, .50], [.70, .85], [.635, 1.22], [.60, 1.365], [.55, 1.37]], 20, true); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + .4, c = cos(a), s = sin(a); k.tube([[c * .10, 1.72, s * .10], [c * .2, 1.80, s * .2], [c * .32, 1.74, s * .32], [c * .42, 1.55, s * .42], [c * .47, 1.34, s * .47]], .012, 4, false); }
  },
  figure: k => { plinth(k, .95, 1.15); figure(k, 1.15, 1.12, true); },
  twist: k => { k.ink(STONE, 0x6d6c68).box(0, 0, 0, 1.1, .35, 1.1).ink(BRONZE); for (let i = 0; i < 15; i++) k.at(sin(i * .42) * .10, .35 + i * .155, cos(i * .42) * .10, i * .21).box(0, 0, 0, .62 - i * .022, .15, .26 + .10 * sin(i * .6)); k.at(); },
  pair: k => { k.ink(STONE, 0x8f8d86).lathe([[.95, 0], [.95, .16], [.88, .20], [0, .20]], 12); figure(k, .2, 1.0, true, -.32); figure(k, .2, .66, false, .36); },
  rings: k => k.ink(STONE, 0x7d7b75).box(0, 0, 0, 1.0, .5, 1.0).ink(BRONZE).at(0, 1.25, 0, .3).ring(.70, .085, 26, 8).at(.05, 1.55, 0, 1.6, .5).ring(.55, .07, 24, 8).at(0, 1.95, .05, 2.6, -.6).ring(.40, .06, 22, 8).at(),
  glassbank: k => k.ink(PAINT, 0x4b5154).lathe([[.40, 0], [.40, .06], [.56, .10]], 14).ink(TINT).lathe([[.56, .10], [.66, .55], [.66, .95], [.58, 1.30], [.40, 1.56], [.16, 1.68], [0, 1.70]], 18, true).ink(BLACK, 0x0e0e0e).at(.632, 1.12, 0, PI / 2, -.225).disc(.11, 0, 14).ink(METAL, 0x9aa0a4).ring(.11, .014, 14, 4).at(0, 1.77, 0).ring(.08, .014, 12, 4).at().ink(LABEL).wrap(.668, .60, .17, -.42, .42, 5, 0, 1),
  poster: k => k.ink(PAINT, 0x33383c).box(0, 0, 0, .34, .5, .13).box(0, .46, 0, 1.34, 1.98, .16).ink(POSTER, 0xff0000).quad([-.6, .56, .0815], [.6, .56, .0815], [.6, 2.34, .0815], [-.6, 2.34, .0815], [.002, 0, .998, 1]).quad([.6, .56, -.0815], [-.6, .56, -.0815], [-.6, 2.34, -.0815], [.6, 2.34, -.0815], [2.002, 0, 2.998, 1]),
  planter: k => { k.ink(STONE, 0x8d8a82).lathe([[.40, 0], [.52, .50], [.56, .52], [.56, .58], [.46, .58], [.44, .48], [0, .48]], 16).ink(LEAF); for (let i = 0; i < 6; i++) k.at(cos(i * 1.05) * .24, .62 + .05 * (i % 2), sin(i * 1.05) * .24, i * 1.05).ball(.24, .22, .22, 9, 5); k.at(0, .82, 0).ball(.27, .28, .27, 10, 6).at(); },
  fascia: k => { const h = .275, x = .075, f = [-.5, -h, .5, h]; k.ink(SIGN, 0xff0000).quad([x, -h, .5], [x, -h, -.5], [x, h, -.5], [x, h, .5], f).ink(SIGN).quad([0, h, .5], [x, h, .5], [x, h, -.5], [0, h, -.5]).quad([0, -h, -.5], [x, -h, -.5], [x, -h, .5], [0, -h, .5]).quad([0, -h, .5], [x, -h, .5], [x, h, .5], [0, h, .5]).quad([x, -h, -.5], [0, -h, -.5], [0, h, -.5], [x, h, -.5]); },
  blade: k => { const f = [-.5, -.5, .5, .5], e = [.1, .1, .2, .2]; k.ink(PAINT, 0x202224).tube([[0, .26, 0], [.2, .26, 0]], .012, 5).tube([[0, -.26, 0], [.2, -.26, 0]], .012, 5).ink(BLADE, 0xff0000).quad([.16, -.31, .04], [.78, -.31, .04], [.78, .31, .04], [.16, .31, .04], f).quad([.78, -.31, -.04], [.16, -.31, -.04], [.16, .31, -.04], [.78, .31, -.04], f).ink(BLADE).quad([.78, -.31, .04], [.78, -.31, -.04], [.78, .31, -.04], [.78, .31, .04], e).quad([.16, .31, .04], [.78, .31, .04], [.78, .31, -.04], [.16, .31, -.04], e).quad([.16, -.31, -.04], [.78, -.31, -.04], [.78, -.31, .04], [.16, -.31, .04], e); },
  awning: k => { const P = [[0, 0], [.45, -.10], [.9, -.25], [1.3, -.43]]; k.ink(CLOTH); for (let i = 0; i < 3; i++) { const [a, b] = [P[i], P[i + 1]]; k.quad([b[0], b[1], .5], [b[0], b[1], -.5], [a[0], a[1], -.5], [a[0], a[1], .5], [-.5, i * .1, .5, i * .1 + .1]); } k.quad([1.3, -.67, .5], [1.3, -.67, -.5], [1.3, -.43, -.5], [1.3, -.43, .5], [-.5, 1.24, .5, 1.0]).ink(METAL, 0xb6babd).box(1.28, -.455, 0, .035, .03, 1.0).box(.05, -.05, 0, .10, .06, 1.0); for (const z of [-.40, .40]) k.quad([.02, -.50, z], [1.26, -.47, z], [1.26, -.44, z], [.02, -.46, z]); },
  table: k => { k.ink(WOOD, 0x9c6f45).lathe([[0, .71], [.355, .71], [.36, .72], [.36, .735], [0, .735]], 18).ink(BLACK, 0x202325).tube([[0, .02, 0], [0, .71, 0]], .024, 7); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + .4; k.tube([[0, .10, 0], [cos(a) * .15, .05, sin(a) * .15], [cos(a) * .27, .012, sin(a) * .27]], .014, 5); } },
  chair: k => { k.ink(TINT); for (const z of [-.17, .17]) k.tube([[.21, 0, z], [.18, .44, z * .92]], .012, 5).tube([[-.24, 0, z], [-.18, .44, z], [-.25, .84, z * .92]], .012, 5); k.tube([[-.25, .84, -.157], [-.265, .875, -.10], [-.268, .885, 0], [-.265, .875, .10], [-.25, .84, .157]], .013, 5).ink(WOOD, 0xa9804f).box(0, .44, 0, .40, .022, .38); for (const y of [.56, .66, .76]) k.box(-.205 - (y - .44) * .17, y, 0, .014, .055, .33); },
  parasol: k => { k.ink(METAL, 0xc9ccce).tube([[0, .06, 0], [0, 2.72, 0]], .024, 7).ink(STONE, 0x6d6c68).lathe([[.27, 0], [.27, .055], [.05, .08]], 12).ink(CLOTH); const q = (t, r, y) => [cos(t) * r, y, sin(t) * r]; for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, b = (i + 1) / 8 * TAU, u = .02 + i % 2 * .22, w = u + .18; k.quad(q(b, 1.5, 2.16), q(a, 1.5, 2.16), q(a, .10, 2.68), q(b, .10, 2.68), [u, .02, w, .3]).quad(q(b, 1.51, 1.98), q(a, 1.51, 1.98), q(a, 1.5, 2.16), q(b, 1.5, 2.16), [u, .4, w, .3]).quad(q(b, .10, 2.68), q(a, .10, 2.68), q(a, .001, 2.73), q(b, .001, 2.73), [u, .3, w, .32]); } },
  board: k => { [['menu', 1], ['lunch', -1]].forEach(([p, s]) => k.at(.17 * s, 0, 0, s < 0 ? PI : 0, 0, .19).ink(PICTURE).quad([.012, 0, .30], [.012, 0, -.30], [.012, .92, -.30], [.012, .92, .30], pic(p)).ink(WOOD, 0x6b4a2c).box(0, 0, 0, .022, .92, .62)); k.at(); },
};
// name: [thin, last distance of each version, widest shadow cascade it is drawn into, radius for the view test]
const KINDS = {
  lamp0: [0, [48, 780], 130, 3], lamp1: [0, [42, 575], 130, 3], lamp2: [0, [60, 900], 130, 4], signal: [0, [48, 505], 130, 2], benchA: [0, [255], 30, 1.2], benchB: [0, [255], 30, 1.2], bin: [0, [220], 30, 1], hoop: [0, [155], 0, 1], bike: [1, [24, 195], 30, 1], bollard: [0, [220], 0, 1], stop: [0, [350], 30, 2], shelter: [0, [480], 130, 3], panes: [2, [480], 0, 3], column: [0, [480], 130, 2], cabinet: [0, [275], 30, 1], postbox: [0, [290], 30, 1], flag: [1, [575], 30, 4], fountain: [1, [320], 30, 2],
  figure: [0, [405], 130, 2], twist: [0, [405], 130, 2], pair: [0, [405], 130, 2], rings: [0, [405], 130, 2], glassbank: [0, [320], 30, 1.5], poster: [0, [350], 130, 2], planter: [0, [245], 30, 1], fascia: [1, [495], 0, 3], blade: [0, [275], 0, 1], awning: [1, [480], 130, 3], table: [0, [180], 30, 1], chair: [0, [160], 30, 1], parasol: [1, [335], 130, 2], board: [0, [185], 30, 1],
};

/** Glow around lamps and signals: rows [x, y, z, code], code = lamp kind + warmth / 2, or 10 + signal id + heading / turn. */
function glows(rows) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aP', new THREE.InstancedBufferAttribute(rows, 4)); g.instanceCount = rows.length / 4; slim(g);
  const m = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: /* glsl */`
      attribute vec4 aP; uniform float uTime, uFog, uRain, uNight, uLampOn; varying vec2 vQ; flat varying vec3 vC; ${SIGNAL} ${BEND}
      void main() {
        vec3 p = bent( aP.xyz ), e = cameraPosition - p, c; float r = length( e ), haze = max( clamp( uFog * 420., 0., 1. ), uRain * .55 ), k = aP.w, size;
        if ( k < 10. ) { c = mix( vec3( .95, .86, .72 ), vec3( 1., .66, .36 ), fract( k ) * 2. ) * uLampOn * ( k >= 2. ? 1.3 : 1. ); size = mix( .75, 3.4, haze ); }
        else {
          float t = sigT( floor( k ) - 10. ), a = fract( k ) * 6.2831853; c = t < 17. ? vec3( .03, .8, .34 ) : t < 20. ? vec3( .9, .45, .03 ) : vec3( 1., .05, .02 ); p.y -= t < 17. ? .64 : t < 20. ? .32 : 0.;
          c *= mix( .10, .55, uNight ) * smoothstep( .0, .45, dot( e / max( r, .01 ), vec3( cos( a ), 0., - sin( a ) ) ) ); size = mix( .34, 1.5, haze );
        }
        c *= mix( .30, .62, haze ) * exp( - r * uFog * 1.5 ) * smoothstep( 1.5, 6., r ) * ( 1. - smoothstep( 500., 900., r ) ); size = max( c.r, c.g ) < .002 ? 0. : size + r * .0045;
        p += e / max( r, .01 ) * min( .45, r * .3 ); vec4 v = viewMatrix * vec4( p, 1. ); v.xy += position.xy * size; vQ = position.xy; vC = c; gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: /* glsl */`varying vec2 vQ; flat varying vec3 vC; void main() { float d = dot( vQ, vQ ), f = max( 0., 1. - d ); gl_FragColor = vec4( vC * ( exp( - d * 26. ) * 1.1 + exp( - d * 6. ) * .30 + .06 ) * f * f, 1. ); }` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; g.boundingSphere = new THREE.Sphere(); o.matrixAutoUpdate = false; o.renderOrder = 25; return o;
}

const hash = (x, z, s = 0) => abs(sin(x * 12.9898 + z * 78.233 + s * 37.719) * 43758.5453) % 1;
/** Lamp colour, by the same number the light on the ground was baked with (rnd in tools/geo.py). */
const isWarm = (x, z) => { let h = Number(BigInt.asUintN(32, BigInt(trunc(x * 10 - z * 7)) * 2654435761n + 93351n)); h = Math.imul(h ^ h >>> 15, 2246822519) >>> 0; return (Math.imul(h ^ h >>> 13, 3266489917) >>> 0) / 2 ** 32 < .8 ? 1 : 0; };
const SEATS = { cafe: .9, ice_cream: .9, restaurant: .55, pub: .6, bar: .5, bakery: .4, fast_food: .35, confectionery: .6 };
const SHADE = { cafe: .6, bakery: .55, restaurant: .4, ice_cream: .75, greengrocer: .9, florist: .8, butcher: .6, jewelry: .4, clothes: .28, deli: .6, books: .35, shoes: .35, optician: .3, pharmacy: .25, confectionery: .7, kiosk: .3, fast_food: .3, antiques: .4 };

export function buildProps(scene, world) {
  const P = world.props, sheet = wordSheet(), pictures = pictureSheet(), mats = [propMaterial(false, sheet.words, pictures), propMaterial(true, sheet.words, pictures), paneMaterial()], depth = thinDepth(), names = Object.keys(KINDS);
  // everything is first listed in one flat array: kind, 4 numbers for the shader, 16 of the matrix
  const rows = [], colliders = [], taken = new Map(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), v = new THREE.Vector3(), s = new THREE.Vector3(), m4 = new THREE.Matrix4();
  const cell = (x, z) => floor(x / 2) * 65536 + floor(z / 2), take = (x, z, r) => { const k = cell(x, z), l = taken.get(k); if (l) l.push(x, z, r); else taken.set(k, [x, z, r]); };
  const free = (x, z, r) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const l = taken.get(cell(x + i * 2, z + j * 2)); if (l) for (let k = 0; k < l.length; k += 3) if (hypot(l[k] - x, l[k + 1] - z) < r + l[k + 2]) return false; } return true; };
  const wall = (x, z, r, h, light, b = -1) => { colliders.push({ x, z, r, h, light, i: colliders.length, b }); take(x, z, r); };
  /** Places one object and returns its height. info = the four numbers the shader sees, hit = [radius, height, light]. */
  const put = (name, x, z, a, info, hit, { y = world.groundY(x, z), lean = 0, h = 1, w = 1 } = {}) => { m4.compose(v.set(x, y, z), q.setFromEuler(e.set(lean, a, 0)), s.set(1, h, w)); if (hit) wall(x, z, hit[0], hit[1], !!hit[2], rows.length / 21); rows.push(names.indexOf(name), ...info, ...m4.elements); return y; };

  for (const [x, z, h, k] of P.trees) { const r = trunkRadius(k, h); if (r) wall(x, z, max(.12, r * 1.15), h, false); else take(x, z, h * .4); }
  for (const [x, z, a] of P.cars || []) for (const d of [-1.4, 0, 1.4]) take(x + cos(a) * d, z - sin(a) * d, 1);      // no tables on parked cars
  const lampHeads = new Float32Array(P.lamps.length * 4), glow = new Float32Array((P.lamps.length + P.signal.length) * 4);
  P.lamps.forEach(([x, z, a, k], i) => { const w = isWarm(x, z), y = put('lamp' + k, x, z, a, [hash(x, z), w, 0, 0], [[.11, .18, .16][k], [5.5, 4.7, 8][k]]) + [5.45, 4.18, 7.95][k], o = [1, 0, 2][k]; lampHeads.set([x + cos(a) * o, y, z - sin(a) * o, k], i * 4); glow.set([x + cos(a) * o, y, z - sin(a) * o, k + w * .5], i * 4); });
  P.signal.forEach(([x, z, a, id], i) => { const y = put('signal', x, z, a, [hash(x, z), 0, 0, id], [.12, 3.4]); glow.set([x + cos(a) * .25, y + 3.08, z - sin(a) * .25, 10 + id + (a / TAU % 1 + 1) % 1 * .99], (P.lamps.length + i) * 4); });

  const each = (rows, f) => { for (const [x, z, a, k] of rows || []) f(x, z, a, k, hash(x, z)); };
  each(P.bench, (x, z, a, k, h) => put(k % 3 ? 'benchA' : 'benchB', x, z, a, [h, 0, 0, 0], [.55, .5]));
  each(P.bin, (x, z, a, k, h) => put('bin', x, z, a, [h, [9, 4, 5, 6][k % 4], 0, 0], [.27, 1.1, 1]));
  each(P.bollard, (x, z, a, k, h) => put('bollard', x, z, a, [h, 0, 0, 0], [.09, .92]));
  each(P.bikes, (x, z, a, k, h) => {      // up to three hoops in a row, bicycles leaning on some of them
    const n = world.blocked(x, z, 1.5) ? 1 : 3; let left = h < .16 ? 0 : 1 + floor(hash(x, z, 1) * 3);
    for (let i = 0; i < n; i++) {
      const d = n > 1 ? (i - 1) * .95 : 0, X = x + sin(a) * d, Z = z + cos(a) * d; put('hoop', X, Z, a, [h, 0, 0, 0], [.16, .8]); if (left-- <= 0) continue;
      const g = hash(X, Z, 2), side = g < .5 ? 1 : -1, turn = hash(X, Z, 3) < .5 ? 1 : -1, l = (g - .5) * .3; put('bike', X + sin(a) * .13 * side + cos(a) * l, Z + cos(a) * .13 * side - sin(a) * l, a + (turn < 0 ? PI : 0) + (g - .5) * .14, [g, floor(hash(X, Z, 4) * 9), 0, 0], [.38, 1.0, 1], { lean: -side * turn * .10 });
    }
  });
  each(P.busstop, (x, z, a, k, h) => {
    put('stop', x, z, a, [h, 0, 0, 0], [.08, 2.9]); if (k % 2) return; const c = cos(a), n = sin(a);
    for (const d of [2.0, 1.5]) {
      const X = x - c * d - n * .9, Z = z + n * d - c * .9; if (world.blocked(X, Z, 1.9) || world.surfaceAt(X, Z) > 4 || world.surfaceAt(X + c * .9, Z - n * .9) > 4) continue;
      for (const t of ['shelter', 'panes']) put(t, X, Z, a, [h, 0, k % 8, 0]); for (const [u, w, r] of [[-.68, -1.95, .2], [-.68, -1.0, .35], [-.68, 0, .35], [-.68, 1.0, .35], [-.05, 1.92, .6], [.5, -1.95, .1], [-.05, -1.95, .4]]) wall(X + c * u + n * w, Z - n * u + c * w, r, 2.4, false); break;
    }
  });
  each(P.column, (x, z, a, k, h) => put('column', x, z, a, [h, 0, k % 8, 0], [.72, 3.6])); each(P.cabinet, (x, z, a, k, h) => put('cabinet', x, z, a, [h, 0, 0, 0], [.42, 1.2], { w: k % 3 ? 1 : 1.8, h: .9 + .3 * h })); each(P.postbox, (x, z, a, k, h) => put('postbox', x, z, a, [h, 0, 0, 0], [.27, 1.35]));
  each(P.flag, (x, z, a, k, h) => put('flag', x, z, .7 + (h - .5) * .3, [(k % 3 + .1) / 3, 0, 0, 0], [.1, 7.5])); each(P.fountain, (x, z, a, k, h) => put('fountain', x, z, a, [h, 0, 0, 0], [1.42, 1.0])); each(P.statue, (x, z, a, k, h) => put(['figure', 'twist', 'pair', 'rings'][k % 4], x, z, a, [h, 0, 0, 0], [[.75, .75, .95, .7][k % 4], 2.5]));
  each(P.recycle, (x, z, a, k, h) => { for (let i = -1; i <= 1; i++) { const X = x + sin(a) * i * 1.5, Z = z + cos(a) * i * 1.5; if (!world.blocked(X, Z, .7)) put('glassbank', X, Z, a, [h, [8, 4, 10][i + 1], i + 1, 0], [.68, 1.7]); } });
  each(P.poster, (x, z, a, k, h) => put('poster', x, z, a, [h, 0, k % 8, 0], [.45, 2.4])); each(P.planter, (x, z, a, k, h) => put('planter', x, z, a, [h, 0, 0, 0], [.56, .8, 1]));

  // shop fronts: sign, blade sign, awning, menu board, tables
  const paved = (x, z) => { const s = world.surfaceAt(x, z); return s === 1 || s === 4; };
  for (const [x, y, z, nx, nz, w, type, cuisine, id] of world.city.signs) {
    if (type === 'vacant') continue;
    const a = Math.atan2(-nz, nx), h = id / 1e6, [h1, h2, h3, h4, h5, h6, h7] = [91.7, 713.3, 3571.9, 37.7, 57.1, 23.9, 11.3].map(k => h * k % 1), tx = -nz, tz = nx, key = [cuisine, ALIAS[cuisine], type, ALIAS[type], 'other'].find(k => sheet.cells[k]), word = sheet.cells[key][floor(h1 * sheet.cells[key].length)], wide = sheet.wide[word];
    const style = h3 < .42 ? 0 : h3 < .72 ? 1 : 2, W = style === 2 ? w : min(w, max(2, 1.5 + wide * 4.6)), colour = style === 2 ? [0, 2, 4, 6, 10, 5][floor(h2 * 6)] : key === 'pharmacy' ? (h2 < .6 ? 0 : 4) : key === 'kiosk' ? [7, 4, 3][floor(h2 * 3)] : key === 'greengrocer' || key === 'florist' ? [1, 0, 9][floor(h2 * 3)] : floor(h2 * 12);
    put('fascia', x + nx * .02, z + nz * .02, a, [min(1, W * .23 / wide), colour, word, style], null, { y, w: W });
    const icon = ICON_OF[key] || ICON_OF[type], ground = world.groundY(x + nx * 1.2, z + nz * 1.2), clear = y - ground, kerb = world.surfaceAt(x + nx * 1.35, z + nz * 1.35) <= 4;
    if (icon && h4 < .42 && clear > 2.4) { const o = (h1 < .5 ? .5 : -.5) * W; put('blade', x + tx * o, z + tz * o, a, [h, key === 'pharmacy' ? 1 : colour, sheet.icons[icon], 0], null, { y: y + .62 }); }
    if (h5 < (SHADE[type] || .06) && kerb && clear > 3.05) put('awning', x + nx * .03, z + nz * .03, a, [h, floor(h3 * 12), 0, h1 < .4 ? 1 : 0], null, { y: y - .32, w: min(w, 4.4) });
    if (clear > 6 || clear < 1.5) continue;
    if (h6 < (SEATS[type] ? .45 : .10) && kerb) { const o = (h2 < .5 ? 1 : -1) * (W * .5 - .3), X = x + nx + tx * o, Z = z + nz + tz * o; if (paved(X, Z) && !world.blocked(X, Z, .35) && free(X, Z, .4)) put('board', X, Z, a + PI / 2 + (h1 - .5) * .5, [h, 0, 0, 0], [.34, .9, 1]); }
    if (h7 > (SEATS[type] || 0)) continue; const deep = world.surfaceAt(x + nx * 4, z + nz * 4) === 4 ? 3 : 1, cloth = floor(h2 * 12), tint = floor(h3 * 12); let left = deep * 3 + 1;
    for (let row = 0; row < deep; row++) for (let i = -2; i <= 2 && left; i++) {
      const o = i * 1.95 + row % 2 * .5, d = 1.55 + row * 1.9, X = x + nx * d + tx * o, Z = z + nz * d + tz * o, g = hash(X, Z); if (g < .14 || !paved(X, Z) || !paved(X + nx * .8, Z + nz * .8) || abs(world.groundY(X, Z) - ground) > .6 || world.blocked(X, Z, .85) || !free(X, Z, .85)) continue; left--;
      const n = g < .6 ? 2 : 4, a0 = a + (n === 2 ? PI / 2 : PI / 4) + (g - .5) * .5; put('table', X, Z, a0, [g, 0, 0, 0], [.36, .75, 1]);
      if (h1 < .62 && (i + row) % 2 === 0 && !world.blocked(X, Z, 1.5)) put('parasol', X + tx * .42, Z + tz * .42, a, [h, cloth, 0, h3 < .3 ? 1 : 0], [.14, 2.7, 1]);
      for (let j = 0; j < n; j++) { const b = a0 + j / n * TAU + (hash(X, Z, j) - .5) * .3, r = .60 + .10 * hash(X, Z, j + 5), cx = X + cos(b) * r, cz = Z - sin(b) * r; if (!world.blocked(cx, cz, .22)) { const f = b + PI + (hash(X, Z, j + 9) - .5) * .5; (world.seats ||= []).push([cx, put('chair', cx, cz, f, [h, tint, 0, 0], [.24, .88, 1]), cz, f]); } }
    }
  }

  const count = rows.length / 21, F = new Field(scene, count, 6, true), used = new Set(); for (let i = 0; i < count; i++) used.add(rows[i * 21]);
  names.forEach((name, i) => { const [mat, far, cast] = KINDS[name]; F.type(used.has(i) ? far.map((d, l) => { const k = new Kit(far.at(-1)); (far.length > 1 ? MODELS[name](l) : MODELS[name])(k); return { geo: k.done(), mat: mats[mat], depth: mat === 1 ? depth : null, far: d, cast: l ? 0 : cast, order: mat === 2 ? 20 : 1 }; }) : []); });
  for (let i = 0; i < count; i++) { const o = i * 21; F.add(rows[o], m4.fromArray(rows, o + 5), KINDS[names[rows[o]]][3], 1, rows.slice(o + 1, o + 5)); }
  F.build(); scene.add(glows(glow)); rows.length = 0; taken.clear();

  // ---- things that fly when hit
  const R = seeded(31), ax = new THREE.Vector3(), up = new THREE.Vector3(), o = new THREE.Vector3(), dq = new THREE.Quaternion(), rest = new THREE.Quaternion(), still = new THREE.Quaternion();
  const bodies = Array.from({ length: 40 }, () => ({ on: false, age: 0, rest: 0, col: null, p: new THREE.Vector3(), v: new THREE.Vector3(), w: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3() }));
  /** Kicks a light prop with the velocity of whatever hit it. */
  function knock(i, vx, vz) {
    const col = colliders[i]; if (!col?.light) return; let b = bodies.find(x => x.on && x.col === col); if (b?.age < .35) return;
    if (!b) { b = bodies.find(x => !x.on) || bodies.reduce((p, x) => x.age > p.age ? x : p); b.col = col; m4.fromArray(F.M, col.b * 16).decompose(b.p, b.q, b.s); b.p.add(o.set(0, col.h / 2, 0).applyQuaternion(b.q)); }
    const sp = hypot(vx, vz), k = min(1, 17 / (sp + .01)) * (.85 + .35 * R()), j = sp * .25; b.on = true; b.age = b.rest = 0; b.v.set(vx * k + (R() - .5) * j, min(5.5, .9 + sp * .26 * (.7 + .6 * R())), vz * k + (R() - .5) * j);
    b.w.set(vz, 0, -vx).multiplyScalar(min(1.5, 1.1 / max(.6, col.h))).add(o.set(R() - .5, R() - .5, R() - .5).multiplyScalar(sp * .5)).clampLength(0, 14);
  }
  function fly(b, dt) {
    const { col, p, v, w, q } = b, px = p.x, pz = p.z; b.age += dt; v.y -= 9.81 * dt; p.addScaledVector(v, dt); if (world.blocked(p.x, p.z, .2)) { p.x = px; p.z = pz; v.x *= -.35; v.z *= -.35; }
    const sp = w.length(); if (sp > 1e-4) q.premultiply(dq.setFromAxisAngle(ax.copy(w).divideScalar(sp), sp * dt)).normalize(); up.set(0, 1, 0).applyQuaternion(q); const u = abs(up.y), low = world.groundY(p.x, p.z) + u * col.h / 2 + sqrt(max(0, 1 - u * u)) * min(col.r, .4);
    if (p.y < low) {
      p.y = low; if (v.y < 0) v.y = v.y < -1.2 ? -v.y * .32 : 0; const f = exp(-5.5 * dt); v.x *= f; v.z *= f; w.multiplyScalar(f);
      // settles standing if it is nearly upright, else lying
      if (up.y > .88) ax.set(0, 1, 0); else ax.set(up.x, 0, up.z).normalize(); q.premultiply(dq.copy(still).slerp(rest.setFromUnitVectors(up, ax), 1 - exp(-7 * dt))); b.rest = hypot(v.x, v.z) < .25 && abs(v.y) < .2 ? b.rest + dt : 0; if (b.rest > .7 || b.age > 12) b.on = false;
    }
    F.set(col.b, m4.compose(o.set(0, -col.h / 2, 0).applyQuaternion(q).add(p), q, b.s)); col.x = p.x; col.z = p.z;
  }

  return {
    colliders, lampHeads, knock, field: F,
    update(dt, camera, state) { F.move = 6 + min(14, (state?.high || 0) * .3); camera.getWorldPosition(uEye.value); F.update(camera); const d = min(dt || 0, .04); for (let i = 0; i < bodies.length; i++) if (bodies[i].on) fly(bodies[i], d); },
  };
}
