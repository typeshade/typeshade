const PI = Math.PI;
function ff(th: number, n: number, mu: number) {
  const nu = (3 - mu) / 2, d180 = 4 / (3 * (n - 1) ** 2), s2 = Math.sin(th / 2) ** 2, d = d180 * s2, dn = d ** nu, c = Math.cos(th);
  const t1 = (nu * (1 - d) - (1 - dn) + (d * (1 - dn) - nu * (1 - d)) / s2) / (4 * PI * (1 - d) ** 2 * dn);
  const d180n = d180 ** nu;
  const t2 = ((1 - d180n) / (16 * PI * (d180 - 1) * d180n)) * (3 * c * c - 1);
  return t1 + t2;
}
function integ(f: (th: number) => number, a = 1e-6, b = PI) { const N = 3000; let s = 0; const la = Math.log(a), lb = Math.log(b); for (let i = 0; i < N; i++) { const th = Math.exp(la + ((i + 0.5) / N) * (lb - la)); s += f(th) * Math.sin(th) * th * ((lb - la) / N); } return s * 2 * PI; }
const norm = (n: number, mu: number) => integ((t) => ff(t, n, mu));
const back = (n: number, mu: number) => integ((t) => ff(t, n, mu), PI / 2, PI) / norm(n, mu);
const meanCos = (n: number, mu: number) => integ((t) => ff(t, n, mu) * Math.cos(t)) / norm(n, mu);
const hg = (c: number, g: number) => (1 - g * g) / (4 * PI * (1 + g * g - 2 * g * c) ** 1.5);
const tt = (c: number, a: number, g1: number, g2: number) => a * hg(c, g1) + (1 - a) * hg(c, g2);
for (const n of [1.1]) {
  let lo = 3.2, hi = 4.0;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (back(n, m) > 0.0183) hi = m; else lo = m; }
  const mu = (lo + hi) / 2;
  console.log(`n ${n} mu ${mu.toFixed(5)} norm ${norm(n, mu).toFixed(6)} B ${back(n, mu).toFixed(5)} mean cos ${meanCos(n, mu).toFixed(5)}`);
}
const n = Number(process.argv[2] ?? 1.1);
let lo = 3.2, hi = 4.0;
for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (back(n, m) > 0.0183) hi = m; else lo = m; }
const mu = (lo + hi) / 2, N0 = norm(n, mu);
const angles = Array.from({ length: 400 }, (_, i) => 1e-3 * Math.pow(PI / 1e-3, i / 399));
const cost = (p: number[]) => {
  const [a, g1, g2] = p as [number, number, number];
  if (a < 0 || a > 1 || g1 <= 0 || g1 >= 0.9999 || g2 >= 0.99 || g2 <= -0.99) return 1e9;
  let s = 0, w = 0;
  for (let i = 0; i < angles.length; i++) { const th = angles[i]!, wt = Math.sin(th) * th; const e = Math.log(tt(Math.cos(th), a, g1, g2)) - Math.log(ff(th, n, mu) / N0); s += wt * e * e; w += wt; }
  const B = integ((t) => tt(Math.cos(t), a, g1, g2), PI / 2, PI), g = a * g1 + (1 - a) * g2;
  return s / w + 1e3 * (B / 0.0183 - 1) ** 2 + 1e3 * (g / meanCos(n, mu) - 1) ** 2 * 0;
};
// Nelder-Mead
let simplex = [[0.9, 0.95, -0.2], [0.8, 0.93, 0], [0.95, 0.96, -0.4], [0.85, 0.9, -0.1]];
for (let it = 0; it < 300; it++) {
  simplex.sort((x, y) => cost(x) - cost(y));
  const c = [0, 1, 2].map((k) => (simplex[0]![k]! + simplex[1]![k]! + simplex[2]![k]!) / 3);
  const w = simplex[3]!, r = c.map((v, k) => 2 * v - w[k]!);
  if (cost(r) < cost(simplex[0]!)) { const e = c.map((v, k) => 3 * v - 2 * w[k]!); simplex[3] = cost(e) < cost(r) ? e : r; }
  else if (cost(r) < cost(simplex[2]!)) simplex[3] = r;
  else { const k = c.map((v, i) => 0.5 * (v + w[i]!)); if (cost(k) < cost(w)) simplex[3] = k; else for (let j = 1; j < 4; j++) simplex[j] = simplex[j]!.map((v, i) => 0.5 * (v + simplex[0]![i]!)); }
}
simplex.sort((x, y) => cost(x) - cost(y));
const [a, g1, g2] = simplex[0]! as [number, number, number];
console.log(`FF n ${n} mu ${mu.toFixed(5)}; TTHG alpha ${a.toFixed(5)} g1 ${g1.toFixed(5)} g2 ${g2.toFixed(5)} cost ${cost(simplex[0]!).toExponential(3)}`);
console.log(`TTHG: norm ${integ((t) => tt(Math.cos(t), a, g1, g2)).toFixed(6)} B ${integ((t) => tt(Math.cos(t), a, g1, g2), PI / 2, PI).toFixed(5)} mean cos ${(a * g1 + (1 - a) * g2).toFixed(5)} (FF mean cos ${meanCos(n, mu).toFixed(5)})`);
for (const deg of [0.1, 0.5, 1, 3, 10, 30, 60, 90, 120, 150, 180]) { const th = (deg * PI) / 180; console.log(`${deg} deg  FF ${(ff(th, n, mu) / N0).toExponential(3)}  TTHG ${tt(Math.cos(th), a, g1, g2).toExponential(3)}  HG0.924 ${hg(Math.cos(th), 0.924).toExponential(3)}`); }
