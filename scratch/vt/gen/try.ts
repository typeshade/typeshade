import { compile, compileModuleJs } from '../../../src/index.ts';
import { readFileSync } from 'node:fs';
const r: any = compile(readFileSync(new URL('./sandgen.shade.ts', import.meta.url), 'utf8'));
for (const d of r.diagnostics) console.log(d.category, d.code, d.message);
console.log(JSON.stringify(r.determinism)?.slice(0, 400));
const cpu = compileModuleJs(r.module);
const pts = [[7, 9], [100, 200], [4095, 4095], [1234, 3210]];
console.log(JSON.stringify(pts.map(([x, y]) => cpu.fns['sandLuma'](x, y))));
