import { describe, expect, it } from 'bun:test';
import { bothRefuse } from '../../testing/both-halves.js';

const FORMS: readonly (readonly [form: string, body: string, code: string, sentence: string])[] = [
  [
    'an override',
    'const k: override<f64> = 0.5;\nexport function f(): f64 { return k; }',
    'TS8014',
    'override "k" must be f32, i32, u32 or bool, not f64. An override of a double is not supported yet.',
  ],
  [
    'a subgroup operation',
    'export function f(a: f64): f64 { return subgroupAdd(a); }',
    'TS8003',
    'subgroupAdd takes an f32, i32 or u32, or a vector of them; got f64. subgroupAdd of a double is not supported yet.',
  ],
  [
    'a subgroup operation on a vector',
    'export function f(v: vec3f64): vec3f64 { return subgroupBroadcastFirst(v); }',
    'TS8003',
    'subgroupBroadcastFirst takes an f32, i32 or u32, or a vector of them; got vec3f64. subgroupBroadcastFirst of a double is not supported yet.',
  ],
  [
    'an array that a kernel function makes',
    'export function f(n: u32): array<f64> {\n  const out = new Array(n).fill(f64(0.5));\n  for (let i = 0; i < n; i++) { out[i] = f64(i); }\n  return out;\n}',
    'TS8099',
    'This function makes and returns array<f64>, an array of f64 whose length the call gives. An array of f64 made this way is not supported yet; an array of f32, i32 or u32, of a vector of them, or of a struct of these is.',
  ],
];

describe('a form of a double that has a meaning says that it is not supported yet (OD-9)', () => {
  it.each(FORMS)('%s', (_form, body, code, sentence) => {
    expect(bothRefuse(`"use typeshade";\n${body}\n`, code, sentence).compiler).toHaveLength(1);
  });

  it('an operation on bits, which has none, names what it takes and promises nothing', () => {
    const source = '"use typeshade";\nexport function f(a: f64): f64 { return subgroupAnd(a); }\n';
    const sentence = 'subgroupAnd takes an i32 or u32, or a vector of them; got f64.';
    expect(bothRefuse(source, 'TS8003', sentence).compiler).toHaveLength(1);
  });
});
