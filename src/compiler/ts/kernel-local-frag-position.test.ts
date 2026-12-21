// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { resolve } from 'node:path';
import { bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';
import { hostFace } from './host-face.js';

const RUNTIME = resolve(__dirname, '../../runtime/host/runtime.ts');
const HEADER = '"use typeshade";\n';
const NAME = 'typeshade_frag_pos';
const INPUT = [0.5, 1.5, -2.25, 3];

const SHAPES: readonly (readonly [string, string, readonly number[]])[] = [
  [
    'a local of the loop body',
    `export function k(a: f32[], out: f32[]): void { for (let i = 0; i < out.length; i++) { let ${NAME} = a[i] * 2.; out[i] = ${NAME}; } }`,
    [1, 3, -4.5, 6],
  ],
  [
    'a local before the loop',
    `export function k(a: f32[], out: f32[]): void { let ${NAME} = 3.; for (let i = 0; i < out.length; i++) { out[i] = a[i] * ${NAME}; } }`,
    [1.5, 4.5, -6.75, 9],
  ],
  [
    'a local of a kernel helper',
    `function h(x: f32): f32 { let ${NAME} = x * 2.; return ${NAME} + 1.; }\nexport function k(a: f32[], out: f32[]): void { for (let i = 0; i < out.length; i++) { out[i] = h(a[i]); } }`,
    [2, 4, -3.5, 7],
  ],
  [
    'a parameter of a kernel helper',
    `function h(${NAME}: f32): f32 { return ${NAME} * 2. + 1.; }\nexport function k(a: f32[], out: f32[]): void { for (let i = 0; i < out.length; i++) { out[i] = h(a[i]); } }`,
    [2, 4, -3.5, 7],
  ],
];

describe(`${NAME} in a host kernel keeps the WebGL2 tier (Rule 3.2)`, () => {
  for (const [what, source, expected] of SHAPES) {
    for (const fuse of [false, true]) {
      it(`${what}${fuse ? ', fuse on' : ''}: both tiers emit, WGSL keeps the name of a kernel local, the CPU value holds`, () => {
        const both = bothTake(HEADER + source);
        const face = hostFace(HEADER + source, {
          fileName: '/app/m.shade.ts',
          runtime: RUNTIME,
          fuse,
        });
        expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
        const kernel = face.exports?.find((e) => e.kind === 'kernel')?.face as unknown as {
          gpu: { wgsl: string };
          gl: { loops: { glsl: string }[] };
          noWebgl2?: string;
          noGpu?: string;
        };
        expect(kernel.noWebgl2).toBeUndefined();
        expect(kernel.noGpu).toBeUndefined();
        const glsl = kernel.gl.loops[0]!.glsl;
        expect(glsl).toMatch(/vec4 typeshade_frag_pos0 = gl_FragCoord;/u);
        expect(glsl).not.toMatch(new RegExp(`\\b(float|int|uint|vec4) ${NAME}\\b(?!\\()`, 'u'));
        if (what.startsWith('a local of the') || what.startsWith('a local before'))
          expect(kernel.gpu.wgsl).toContain(NAME);
        const cpu = compileModule(both.result.module);
        const out = new Array<number>(INPUT.length).fill(0);
        cpu.fns['k']!([...INPUT] as never, out as never);
        expect<unknown>(out).toEqual(expected);
      });
    }
  }
});
