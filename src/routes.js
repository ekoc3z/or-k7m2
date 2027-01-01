// Shortest way along the streets, for the map's guide line and the race course. One-way signs are ignored on purpose.
export function router(graph) {
  const N = graph.nodes, near = N.map(() => []), id = new Set();
  for (const [ids] of graph.edges) for (let i = 0; i + 1 < ids.length; i++) { const a = ids[i], b = ids[i + 1], d = Math.hypot(N[a][0] - N[b][0], N[a][1] - N[b][1]); near[a].push([b, d]); near[b].push([a, d]); id.add(a).add(b); }
  const snap = (x, z) => { let q = 0, d = 1e18; for (const i of id) { const e = (N[i][0] - x) ** 2 + (N[i][1] - z) ** 2; if (e < d) { d = e; q = i; } } return q; };
  /** Polyline [[x, z], ...] from one spot to another, null if the streets do not connect. */
  return (ax, az, bx, bz) => {
    const s = snap(ax, az), t = snap(bx, bz), D = new Float64Array(N.length).fill(1e18), from = new Int32Array(N.length).fill(-1), H = [[0, s]]; D[s] = 0;
    while (H.length) {
      const [d, a] = H[0], z = H.pop(); if (H.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[c][0] >= z[0]) break; H[i] = H[c]; i = c; } H[i] = z; }
      if (a === t) break; if (d > D[a]) continue; for (const [b, l] of near[a]) if (d + l < D[b]) { D[b] = d + l; from[b] = a; const e = [d + l, b]; let i = H.push(e) - 1; while (i > 0) { const p = i - 1 >> 1; if (H[p][0] <= e[0]) break; H[i] = H[p]; i = p; } H[i] = e; }
    }
    if (D[t] > 1e17) return null; const P = []; for (let i = t; i >= 0; i = from[i]) P.push([N[i][0], N[i][1]]); return P.reverse();
  };
}
export const length = P => { let l = 0; for (let i = 1; i < P.length; i++) l += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); return l; };
/** Point and direction after s metres. */
export const along = (P, s) => { for (let i = 1; i < P.length; i++) { const dx = P[i][0] - P[i - 1][0], dz = P[i][1] - P[i - 1][1], l = Math.hypot(dx, dz); if (s <= l && l > 0 || i === P.length - 1) { const t = Math.min(1, s / (l || 1)); return [P[i - 1][0] + dx * t, P[i - 1][1] + dz * t, dx / (l || 1), dz / (l || 1)]; } s -= l; } };
