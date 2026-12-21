import { describe, expect, it } from 'bun:test';
import { resolve } from 'node:path';
import { hostFace } from '../../compiler/ts/host-face.js';
import { bothTake } from '../../testing/both-halves.js';
import type { KernelFace } from '../host-kernel.js';

const RUNTIME = resolve(__dirname, '../../runtime/host/runtime.ts');

function kernel(scalar: string, statement: string): string {
  return `"use typeshade";
export function changed(numbers: array<${scalar}>) {
  for (let i: u32 = 0; i < numbers.length; i++) {
    ${statement};
  }
}
`;
}

function planOf(source: string): { loops: number; glsl: string; noWebgl2?: string } {
  bothTake(source);
  const face = hostFace(source, { fileName: '/app/changed.shade.ts', runtime: RUNTIME });
  const exported = face.exports?.find((e) => e.kind === 'kernel');
  if (exported?.kind !== 'kernel') throw new Error('changed is not a kernel export');
  const kernelFace: KernelFace = exported.face;
  return {
    loops: kernelFace.gl?.loops.length ?? 0,
    glsl: (kernelFace.gl?.loops[0]?.glsl as string | undefined) ?? '',
    noWebgl2: kernelFace.noWebgl2,
  };
}

const ARITHMETIC = ['+', '-', '*', '/', '%'];
const INTEGER_ARITHMETIC = ['-', '/', '%'];
const INTEGER_SHIFTS = ['<<', '>>'];
const INTEGER_ATOMIC_OR_REDUCTION = ['+', '*', '&', '|', '^'];

const FORMS: readonly { scalar: string; rhs: string; ops: string[] }[] = [
  { scalar: 'f32', rhs: '3', ops: ARITHMETIC },
  { scalar: 'i32', rhs: '3', ops: [...INTEGER_ARITHMETIC, ...INTEGER_SHIFTS] },
  { scalar: 'u32', rhs: '3', ops: [...INTEGER_ARITHMETIC, ...INTEGER_SHIFTS] },
];

describe('a compound assignment to the loop element gets a WebGL2 plan (Rule 8.22, Rule 11.8)', () => {
  for (const { scalar, rhs, ops } of FORMS) {
    for (const op of ops) {
      it(`numbers[i] ${op}= ${rhs} on array<${scalar}> draws the plain form's program`, () => {
        const compound = planOf(kernel(scalar, `numbers[i] ${op}= ${rhs}`));
        const plain = planOf(kernel(scalar, `numbers[i] = numbers[i] ${op} ${rhs}`));
        expect(compound.noWebgl2).toBeUndefined();
        expect(compound.loops).toBe(1);
        expect(compound.glsl).toBe(plain.glsl);
      });
    }
  }

  for (const [scalar, steps] of [
    ['f32', ['++', '--']],
    ['i32', ['--']],
    ['u32', ['--']],
  ] as const) {
    for (const [form, plainOp] of steps.flatMap((step) => [
      [`numbers[i]${step}`, step === '++' ? '+' : '-'],
      [`${step}numbers[i]`, step === '++' ? '+' : '-'],
    ])) {
      it(`${form} on array<${scalar}> draws the plain form's program`, () => {
        const step = planOf(kernel(scalar, form));
        const plain = planOf(kernel(scalar, `numbers[i] = numbers[i] ${plainOp} 1`));
        expect(step.noWebgl2).toBeUndefined();
        expect(step.loops).toBe(1);
        expect(step.glsl).toBe(plain.glsl);
      });
    }
  }

  for (const scalar of ['i32', 'u32']) {
    for (const op of INTEGER_ATOMIC_OR_REDUCTION)
      it.todo(
        `numbers[i] ${op}= 3 on array<${scalar}> is rewritten as an atomic or a reduction, and the plain form too`,
      );
  }
});
