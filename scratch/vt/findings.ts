import { bothHalves } from '../../src/testing/both-halves.ts';
import { readFileSync } from 'node:fs';

const show = (name: string, src: string) => {
  const b = bothHalves(src);
  console.log(`## ${name}\ncompile(): ${JSON.stringify(b.compiler)}\neditor:    ${JSON.stringify(b.editor)}`);
};
for (const f of ['terrain', 'dedup']) show(`shader ${f}`, readFileSync(new URL(`./shaders/${f}.shade.ts`, import.meta.url), 'utf8'));
show('u suffix', `"use typeshade";\nexport function f(x: u32): u32 { return x + 1u; }`);
show('bool to f32', `"use typeshade";\nexport function f(x: u32): f32 { return f32(x == 1); }`);
show('two fragments', `"use typeshade";\n@fragment export function a(): vec4 { return vec4(1.); }\n@fragment export function b(): vec4 { return vec4(0.); }`);
show('uint16 fragment out', `"use typeshade";\n@fragment export function a(): vec4u { return vec4u(1, 2, 3, 4); }`);
show('1 << u32', `"use typeshade";\nexport function f(l: i32): f32 { return 8192. / f32(1 << u32(l)); }`);
