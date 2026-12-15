// Evaluates the generator on the CPU oracle for every texel of the 4K level and writes work/gen-4k.f32 (RGB float32).
import { compile, compileModuleJs } from '../../../src/index.ts';
import { readFileSync, writeFileSync } from 'node:fs';
const N = Number(process.argv[2] ?? 4096);
const r: any = compile(readFileSync(new URL('./sandgen.shade.ts', import.meta.url), 'utf8'));
const cpu = compileModuleJs(r.module);
const sand = cpu.fns['sand'] as (x: number, y: number) => number[];
const out = new Float32Array(N * N * 3);
const t0 = performance.now();
for (let y = 0; y < N; y++) {
  for (let x = 0; x < N; x++) {
    const c = sand(x, y);
    const o = (y * N + x) * 3;
    out[o] = c[0];
    out[o + 1] = c[1];
    out[o + 2] = c[2];
  }
}
console.log(`oracle: ${N * N} texels in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
writeFileSync(new URL(`../work/gen-${N}.f32`, import.meta.url), Buffer.from(out.buffer));
