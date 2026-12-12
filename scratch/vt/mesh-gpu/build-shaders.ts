import { compile } from '../../../src/index.ts';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const names = ['coast'];
const out: Record<string, { wgsl: string; diagnostics: unknown[] }> = {};
let failed = false;
for (const name of names) {
  const r: any = compile(readFileSync(new URL(`./shaders/${name}.shade.ts`, import.meta.url), 'utf8'));
  for (const d of r.diagnostics) {
    console.log(name, d.category, JSON.stringify(d));
    if (d.category !== 'warning') failed = true;
  }
  out[name] = { wgsl: r.wgsl, diagnostics: r.diagnostics };
}
mkdirSync(new URL('./out', import.meta.url), { recursive: true });
writeFileSync(new URL('./out/shaders.json', import.meta.url), JSON.stringify(out, null, 1));
if (failed) process.exit(1);
console.log('ok');
