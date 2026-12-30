const PI = Math.PI;
function ff(th: number, n: number, mu: number) {
  const nu = (3 - mu) / 2, d180 = 4 / (3 * (n - 1) ** 2), s2 = Math.sin(th / 2) ** 2, d = d180 * s2, dn = d ** nu, c = Math.cos(th);
  const t1 = (nu * (1 - d) - (1 - dn) + (d * (1 - dn) - nu * (1 - d)) / s2) / (4 * PI * (1 - d) ** 2 * dn);
  const d180n = d180 ** nu;
  return t1 + ((1 - d180n) / (16 * PI * (d180 - 1) * d180n)) * (3 * c * c - 1);
}
// log-spaced angle integration
function integ(f: (th: number) => number, a: number, b: number) { const N = 4000; let s = 0; const la = Math.log(a), lb = Math.log(b); for (let i = 0; i < N; i++) { const th = Math.exp(la + ((i + 0.5) / N) * (lb - la)); s += f(th) * Math.sin(th) * th * ((lb - la) / N); } return s * 2 * PI; }
for (const n of [1.02, 1.05, 1.1, 1.15, 1.2]) for (const mu of [3.2, 3.5, 3.8, 4.0, 4.2]) {
  const f = (t: number) => ff(t, n, mu); const tot = integ(f, 1e-6, PI), bk = integ(f, PI / 2, PI), mc = integ((t) => f(t) * Math.cos(t), 1e-6, PI);
  console.log(`n ${n} mu ${mu} norm ${tot.toFixed(4)} B ${(bk / tot).toFixed(4)} g ${(mc / tot).toFixed(4)}`);
}
