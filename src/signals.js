// Traffic-light clock shared by the lamps and the drivers. id = junction * 2 + phase.
export function signal(id, t) {
  const j = id >> 1, p = (t + j * 13.7 + (id & 1) * 22) % 44;
  return p < 17 ? 'green' : p < 20 ? 'yellow' : p < 42.5 ? 'red' : 'redyellow';
}
