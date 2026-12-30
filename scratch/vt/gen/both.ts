import { bothHalves } from '../../../src/testing/both-halves.ts';
import { readFileSync } from 'node:fs';
const show = (name: string, source: string) => {
  const b = bothHalves(source);
  console.log(`== ${name}\n compile errors: ${JSON.stringify(b.compiler)}\n compile warnings: ${JSON.stringify(b.result.diagnostics.filter((d: any) => d.category !== 'error').map((d: any) => d.code + ' ' + d.message))}\n editor: ${JSON.stringify(b.editor)}`);
};
show('sandgen.shade.ts', readFileSync(new URL('./sandgen.shade.ts', import.meta.url), 'utf8'));
show('exp2 octave scale', `"use typeshade"\nexport function f(x: u32, o: u32): f32 { return f32(x) * exp2(-f32(o + 2)); }\n`);
show('u32 literal above i32 range', `"use typeshade"\nexport function f(v: u32): u32 { return v * 747796405 + 2891336453; }\n`);
show('i32 literal above range', `"use typeshade"\nexport function f(v: i32): i32 { return v + 2891336453; }\n`);
show('u32 from negative i32', `"use typeshade"\nexport function f(v: i32): u32 { return u32(v); }\n`);
