import { compile } from '../../src/index.ts';
import { readFileSync, writeFileSync } from 'node:fs';

const names = ['terrain', 'dedup'];
const out: Record<string, { wgsl: string }> = {};
let failed = false;
for (const name of names) {
  const r: any = compile(readFileSync(new URL(`./shaders/${name}.shade.ts`, import.meta.url), 'utf8'));
  for (const d of r.diagnostics.filter((x: any) => x.category !== 'warning')) {
    console.log(name, JSON.stringify(d));
    failed = true;
  }
  out[name] = { wgsl: r.wgsl };
}
writeFileSync(new URL('./out/shaders.json', import.meta.url), JSON.stringify(out, null, 1));
if (failed) process.exit(1);
console.log('ok');
