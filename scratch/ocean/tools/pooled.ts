import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const res = join(dirname(fileURLToPath(import.meta.url)), '..', 'results-realgpu');
const lines: string[] = [];
const say = (s: string) => { lines.push(s); console.log(s); };

const names = process.argv[2]?.split(',') ?? ['error-table-k32', 'error-table-4c'];
for (const name of names) {
  for (const [sfx, label] of [['', 'full'], ['-gf', 'glitter-free'], ['-df', 'disc-free']] as const) {
    if (!existsSync(join(res, `${name}${sfx}.json`))) continue;
    const doc = JSON.parse(readFileSync(join(res, `${name}${sfx}.json`), 'utf8'));
    for (const variant of ['p0', 'p1', 'p2', 'n0', 'v0', 's0'].filter((v) => doc.sceneStats[0].summary.variants[v])) {
      for (const level of ['block', 'pixel'] as const) {
        const pool = (get: (s: any) => any[]) => [0, 1, 2].map((c) => {
          let n = 0, signed = 0, abs = 0;
          for (const s of doc.sceneStats) { const v = get(s.summary)[c]; n += v.n; signed += v.n * v.meanSigned; abs += v.n * v.meanAbs; }
          return { n, signed: signed / n, abs: abs / n };
        });
        const e = pool((s) => s.variants[variant][level]);
        const nz = pool((s) => s[`${level}Noise`]);
        say(`${name} ${label} ${variant} ${level}: n ${e[0]!.n} | R ${e[0]!.abs.toFixed(2)} / ${e[0]!.signed.toFixed(2)} | G ${e[1]!.abs.toFixed(2)} / ${e[1]!.signed.toFixed(2)} | B ${e[2]!.abs.toFixed(2)} / ${e[2]!.signed.toFixed(2)} | noise ${nz.map((v) => v.abs.toFixed(2)).join(' / ')}`);
      }
    }
  }
}
writeFileSync(join(res, process.argv[3] ?? 'pooled-4c.txt'), lines.join('\n') + '\n');
