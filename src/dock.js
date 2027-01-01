// The skill bar at the bottom: what the character can do, the key on every tile, lit while it is switched on, dark while it recharges.
import { clamp } from './common.js';

const I = {      // drawn on a field of 24 by 24
  fly: 'M12 3v10M8 7l4-4 4 4M7 15l-2 6M12 16v5M17 15l2 6', beam: 'M3 12h4M10 12h11M16 7l5 5-5 5M7 9v6', gun: 'M3 9h13v4H9l-1 5H5l1-5H3zM19 8v6M21.500 9v4', leap: 'M4 20c2-12 8-16 15-9M19 5v6h-6', fist: 'M7 11V7a1.500 1.500 0 013 0V6a1.500 1.500 0 013 0v1a1.500 1.500 0 013 0v1a1.500 1.500 0 012 1.400V14a6 6 0 01-11 3l-2-4a1.500 1.500 0 012-2z',
  axe: 'M7 21L16 5M13 3c5 0 7 4 6 9-3-1-6-3-8-6z', bolt: 'M13 2L5 14h6l-1 8 9-13h-6z', hook: 'M12 2v11M12 13a4.500 4.500 0 11-5 4M12 13a4.500 4.500 0 015 4M7 17l-2-2M17 17l2-2', swing: 'M20 3L9 14M20 3h-5M20 3v5M6 17a2.500 2.500 0 105 0 2.500 2.500 0 00-5 0M3 9c0 6 2 9 4 10', sling: 'M12 22v-8M12 14c-4 0-5-4-5-9M12 14c4 0 5-4 5-9M7 6c3 3 7 3 10 0',
  wave: 'M2 17c4 0 4-10 11-10 5 0 6 5 2 6 3 5-2 6-5 5M2 21h20', jet: 'M12 12V2M8 6l4-4 4 4M7 21c0-4 3-4 3-8M17 21c0-4-3-4-3-8M12 21v-5', geyser: 'M12 21V9M12 9c-1-4-5-4-6-1M12 9c1-4 5-4 6-1M12 9c0-3 0-5 0-7M5 21h14M8 15l-2 2M16 15l2 2', wheel: 'M12 3a9 9 0 110 18 9 9 0 010-18M12 8a4 4 0 104 4c0-1.500-1-2.500-2-2.500s-2 .7-2 2', slab: 'M3 14l8-8 7 5-8 8zM7 10l7 5M15 5l3-2M19 8l3-1',
  horse: 'M7 21H4l2-3C3 11 6 4 12 4s9 7 6 14l2 3h-3M7 21c1-1 2-2 1-4-2-5 0-9 4-9s6 4 4 9c-1 2 0 3 1 4', gallop: 'M2 8h9M4 12h6M2 16h9M14 6l6 6-6 6', slam: 'M12 2v11M8 9l4 4 4-4M3 17l4 1 2-2 3 3 3-3 2 2 4-1M6 21h12', time: 'M12 3a9 9 0 110 18 9 9 0 010-18M12 7v5l4 2', gears: 'M3 20h6M7 15h6M11 10h6M15 5h6M3 20v-2M9 15v-2M13 10V8M17 5V3', hand: 'M11 6l-7 6 7 6zM20 6l-7 6 7 6z',
  pool: 'M12 9c6 0 10 2.500 10 5.500S18 20 12 20 2 17.500 2 14.500 6 9 12 9M12 2v9M8 8l4 4 4-4M7 15c3 2 7 2 10 0', shade: 'M2 20h20M6 20c0-6 2-9 6-9s6 3 6 9M12 11a3.500 3.500 0 100-7 3.500 3.500 0 000 7M10 7.500h.01M14 7.500h.01', claw: 'M7 22v-6c-3-2-4-5-3-6 1-.8 2 1 3 2V5c0-1.500 2-1.500 2 0v5V3c0-1.500 2.500-1.500 2.500 0v7V4c0-1.500 2.500-1.500 2.500 0v7V7c0-1.500 2-1.500 2 0v8c0 2-1 3-2 4v3',
  comic: 'M3 4h8v7H3zM13 4h8v7h-8zM3 13h12v7H3zM17 13h4v7h-4', brush: 'M20 3l-9 10M11 13l-3-2c-3 1-2 5-5 7 4 2 9 1 10-3zM20 3l1 1-8 11', dash: 'M3 8h9M2 12h12M4 16h8M14 6l6 6-6 6', word: 'M12 2l2 4 5-2-1 5 4 3-4 3 1 5-5-2-2 4-2-4-5 2 1-5-4-3 4-3-1-5 5 2zM12 8v5M12 15v1',
  fold: 'M3 20h11l6-3V3l-6 3v14M6 20v-3M10 20v-3M14 10l6-3M14 15l6-3', plane: 'M2 12L22 3l-6 18-4-8zM22 3L12 13M12 13l-3 6-1-5', storm: 'M4 4h16M6 8h13M8 12h9M10 16h5M11 20h3',
  magnet: 'M5 3h5v9a2 2 0 004 0V3h5v9a7 7 0 01-14 0zM5 7h5M14 7h5', car: 'M3 15v-3l3-1 2-4h7l3 4 3 1v3zM7 15a2 2 0 104 0M14 15a2 2 0 104 0M6 21h3M15 21h3M11 21h2', flip: 'M12 12m-2 0a2 2 0 104 0 2 2 0 10-4 0M8 8L4 4M4 4v4M4 4h4M16 8l4-4M20 4v4M20 4h-4M8 16l-4 4M4 20v-4M4 20h4M16 16l4 4M20 20v-4M20 20h-4', dance: 'M9 18a2.500 2.500 0 11-2.500-2.500H9V5l10-2v12M19 15a2.500 2.500 0 11-2.500-2.500H19M9 9l10-2', stilts: 'M8 2v20M16 2v20M6 9h4M14 7h4M8 22H6M16 22h-2', cannon: 'M3 21l6-13 7 7zM13 6l1-4M17 9l4-2M18 14l4 1M17 4l.5-.5M21 11h.5',
};
const G = h => h.gift, cool = h => G(h) && G(h).wait > 0 ? G(h).wait / (G(h).rest || .5) : 0, RC = 'Right click', on = h => !!G(h)?.on;
/** Key, name, picture, then: is it on, can it be used now, how much of the recharge is left. */
const MOVES = {
  Local: [['X', 'Punch', 'fist']],
  Robot: [['Q', 'Fly', 'fly', h => h.mode === 'fly'], ['Space', 'Rise', 'jet', 0, h => h.mode === 'fly'], ['Click', 'Shoulder gun', 'gun', h => h.gun], [RC, 'Hand beams', 'beam', h => h.ray]],
  Bahkauv: [['Space', 'Hold to leap', 'leap', h => h.charge > .05], ['X', 'Ground punch', 'slam']],
  'Storm rider': [['Q', 'Fly', 'fly', h => h.mode === 'fly'], ['1', 'Storm axe', 'axe', h => h.armed], [RC, 'Lightning', 'bolt', 0, h => h.armed]],
  'Roof runner': [['Q', 'Hook', 'hook', h => h.line.out], ['Space', 'Hold to swing', 'swing', h => h.mode === 'swing', h => h.line.out], [RC, 'Slingshot', 'sling']],
  'Spring spirit': [['Q', 'Wave', 'wave', on], ['Space', 'Steam jet', 'jet', h => G(h)?.thrust, on], [RC, 'Geyser', 'geyser', 0, 0, cool]],
  'Printen giant': [['Q', 'Wheel', 'wheel', on], [RC, 'Throw Printen', 'slab', 0, 0, cool]],
  'Bronze emperor': [['Q', 'Ghost horse', 'horse', on], ['Space', 'Gallop on air', 'gallop', h => G(h)?.glide, on], [RC, 'Ground slam', 'slam', 0, 0, cool]],
  Clockmaker: [['Q', 'Stop time', 'time', on, 0, 0, true], ['F', 'Gear steps', 'gears', h => G(h)?.go], [RC, 'Rewind a car', 'hand', h => !!G(h)?.rush, 0, cool]],
  'Magnet mechanic': [['Q', 'Magnet', 'magnet', on], ['F', 'Ride a car', 'car', h => !!G(h)?.board], [RC, 'Throw a car', 'flip', 0, 0, cool]],
  'Paper person': [['Q', 'Fold the city', 'fold', h => !!G(h)?.F.on, 0, 0, true], ['F', 'Paper plane', 'plane', on], ['Space', 'Climb', 'jet', 0, on], [RC, 'Page storm', 'storm', 0, 0, cool]],
  'Ink artist': [['Q', 'Comic world', 'comic', h => !!G(h)?.W.on, 0, 0, true], ['F', 'Brush', 'brush', on], ['Space', 'Hold to dash', 'dash', h => G(h)?.dash > 0, on], [RC, 'Drop a word', 'word', 0, 0, cool]],
  'Living shadow': [['Q', 'Dark pool', 'pool', h => !!G(h)?.P, 0, h => (G(h)?.rest2 || 0) / (G(h)?.rested || 1)], ['F', 'Glide flat', 'shade', on], ['Space', 'Jump out', 'leap', h => on(h) && G(h).air, on], [RC, 'Shadow hand', 'claw', h => !!G(h)?.H, 0, cool]],
  'Carnival jester': [['Q', 'Street party', 'dance', h => G(h)?.party > 0, 0, h => (G(h)?.rest2 || 0) / (G(h)?.rested || 1)], ['F', 'Spring stilts', 'stilts', on], ['Space', 'Hold to bound', 'leap', h => on(h) && G(h).air, on], [RC, 'Confetti cannon', 'cannon', 0, 0, cool]],
};
/** hero, and where he is: 'foot', 'car' or '' for nowhere. */
export function buildDock(el) {
  let who = '', tiles = [], moves = [], shown = null; const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  return (hero, where) => {
    const M = MOVES[hero.skin] || [], show = where === 'foot' && M.length || where === 'car' && M.some(m => m[6]) ? where : ''; if (shown !== show + hero.skin) { shown = show + hero.skin; el.classList.toggle('on', !!show); if (show) { who = hero.skin; moves = M.filter(m => where === 'foot' || m[6]); el.innerHTML = moves.map(([k, n, i]) => `<div><i>${svg(I[i])}<u></u></i><kbd>${k}</kbd><span>${n}</span></div>`).join(''); tiles = [...el.children].map(e => ({ e, c: '', p: -1 })); } } if (!show) return;
    moves.forEach(([, , , lit, can, rest], i) => { const t = tiles[i], c = (lit && lit(hero) ? 'lit' : '') + (can && !can(hero) ? ' off' : ''), p = rest ? Math.ceil(clamp(rest(hero)) * 20) / 20 : 0; if (t.c !== c) t.e.className = t.c = c; if (t.p !== p) { t.p = p; t.e.style.setProperty('--p', p); } });
  };
}
