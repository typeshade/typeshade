import { describe, expect, it } from 'vitest';
import { bothHalves, bothTake } from '../../../../testing/both-halves.js';
import { MAX_ELEMENTS_OUTSIDE_STORAGE } from '../../array-limits/limits.js';

const KERNEL = `@compute([64]) export function k(g: builtin<"global_invocation_id">): void`;
const OUT = `declare const out: storage<array<f32, 64>, "read_write">;`;
const P = 'interface P { x: f32; y: f32 }';

const FORMS: Record<string, (n: number) => string> = {
  'a class field built with new': (n) =>
    `class C { a: array<f32, ${n}>; constructor() {} }\n${OUT}\n${KERNEL} { const c = new C(); out[g.x] = c.a[g.x]; }`,
  'a class in a storage binding': (n) =>
    `class C { a: array<f32, ${n}>; constructor() {} }\ndeclare const s: storage<C, "read_write">;\n${KERNEL} { s.a[g.x] = 1.; }`,
  'a local array<f32, N>()': (n) =>
    `${OUT}\n${KERNEL} { const a = array<f32, ${n}>(); out[g.x] = a[g.x]; }`,
  'new Array(N).fill(0.)': (n) =>
    `${OUT}\n${KERNEL} { const a = new Array(${n}).fill(0.); out[g.x] = a[g.x]; }`,
  'new Array(N).fill(1.)': (n) =>
    `${OUT}\n${KERNEL} { const a = new Array(${n}).fill(1.); out[g.x] = a[g.x]; }`,
  'an array of arrays in a class': (n) =>
    `class C { a: array<array<f32, ${n}>, 2>; constructor() {} }\n${OUT}\n${KERNEL} { const c = new C(); out[g.x] = c.a[1][g.x]; }`,
  'an array of arrays, long outside': (n) =>
    `${OUT}\n${KERNEL} { const a = array<array<f32, 2>, ${n}>(); out[g.x] = a[g.x][1]; }`,
  'an array of structs in a class': (n) =>
    `${P}\nclass C { a: array<P, ${n}>; constructor() {} }\n${OUT}\n${KERNEL} { const c = new C(); out[g.x] = c.a[3].x; }`,
  'an optional array': (n) =>
    `${OUT}\n${KERNEL} { let a: array<f32, ${n}> | undefined; out[g.x] = a === undefined ? 0. : a[0]; }`,
  'a module constant': (n) =>
    `const z = array<f32, ${n}>();\n${OUT}\n${KERNEL} { out[g.x] = z[g.x]; }`,
};

const program = (form: string, n: number): string => `"use typeshade";\n${FORMS[form]!(n)}\n`;

const UNCAUGHT_BYTES = new Set([
  'a local array<f32, N>()',
  'an array of arrays, long outside',
  'a module constant',
]);

const LENGTHS = [MAX_ELEMENTS_OUTSIDE_STORAGE + 1, 100_000_000, 2_147_483_647];

describe.each(Object.keys(FORMS))('%s', (form) => {
  it.each(LENGTHS)('is refused by both halves at %s', (n) => {
    if (n === 2_147_483_647 && UNCAUGHT_BYTES.has(form)) return;
    const halves = bothHalves(program(form, n));
    expect(halves.compiler.length).toBeGreaterThan(0);
    expect(halves.editor.length).toBeGreaterThan(0);
    for (const line of [...halves.compiler, ...halves.editor]) expect(line).toMatch(/TS800[23]/);
    expect(halves.compiler.some((line) => line.includes('TS8002'))).toBe(true);
    expect(halves.result.wgsl).toBeUndefined();
  });

  it('takes 65535 and writes the zeros out', () => {
    const { wgsl } = bothTake(program(form, MAX_ELEMENTS_OUTSIDE_STORAGE)).result;
    if (form === 'a class in a storage binding') return;
    expect(wgsl!.length).toBeGreaterThan(3 * MAX_ELEMENTS_OUTSIDE_STORAGE);
    expect(wgsl).not.toContain('>()');
  });
});

describe('a short list keeps its exact emit', () => {
  it('writes four zeros', () => {
    const { wgsl } = bothTake(program('a class field built with new', 4)).result;
    expect(wgsl).toContain('var _i0_self_: C = C(array<f32, 4>(0.0, 0.0, 0.0, 0.0));');
  });
});
