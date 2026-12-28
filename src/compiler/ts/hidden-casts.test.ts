// Verifies: Rule 9.5 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse } from '../../testing/both-halves.js';

const program = (body: string): string => `"use typeshade";\n${body}\n`;
const hides = (name: string): string =>
  `"${name}" is declared here, and the declaration hides the built-in conversion of that name (Rule 9.5).`;
const F32 = 'function f32(x: f32): f32 { return x + 1.; }\n';
const I32 = 'function i32(x: i32): i32 { return x + 1; }\n';
const U32 = 'function u32(x: u32): u32 { return x + 1; }\n';

describe('a sentence offers no conversion that a declaration hides (change 0206)', () => {
  const sum = 'export function g(x: f32, i: i32): f32 { return x + i; }';
  const cannot = 'Type mismatch: cannot + f32 and i32 — no implicit int/float conversion.';
  it.each([
    ['nothing', '', `${cannot} Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).`],
    ['f32', F32, `${cannot} Cast explicitly: i32(floatVal) / u32(floatVal). ${hides('f32')}`],
    ['i32', I32, `${cannot} Cast explicitly: f32(intVal) / u32(floatVal). ${hides('i32')}`],
    ['u32', U32, `${cannot} Cast explicitly: f32(intVal) or i32(floatVal). ${hides('u32')}`],
    [
      'all three',
      F32 + I32 + U32,
      `${cannot} "f32", "i32" and "u32" are declared here, and the declarations hide the ` +
        `built-in conversions of those names (Rule 9.5).`,
    ],
  ])('a mismatch in a file that declares %s', (_name, before, sentence) => {
    bothRefuse(program(before + sum), 'TS8003', sentence);
  });

  it('keeps the call that the author wrote', () => {
    bothRefuse(
      program(`${U32}export function g(x: f32): u32 { return x | u32(1); }`),
      'TS8003',
      `Bitwise "|" needs i32 or u32 operands, got f32. ${hides('u32')}`,
    );
  });

  it.each([
    ['', ' Write "u32((3000000000 | 0) + x)" for the u32 value.'],
    [U32, ` ${hides('u32')}`],
  ])('two readings of a value, after %j', (before, remedy) => {
    bothRefuse(
      program(`${before}export function g(x: u32): u32 { return (3000000000 | 0) + x; }`),
      'TS8003',
      'The compiler cannot prove that the u32 bits and the TypeScript value of ' +
        '"(3000000000 | 0) + x" agree, so the "u32" written for the result of "g" does not say ' +
        `which value it means.${remedy}`,
    );
  });

  it('a division that no operand types', () => {
    const body = 'export function g(i: i32): f32 { const a = K / 2; const b = i + K; return a; }';
    const message = (before: string): string =>
      bothHalves(program(`const K = 7;\n${before}${body}`)).compiler.join('\n');
    expect(message('')).toContain('f32(');
    expect(message(F32)).toEndWith(hides('f32'));
    expect(message(F32)).not.toContain('f32(');
  });

  it('leaves the conversion that is not hidden, around a call of the declaration', () => {
    const body = 'export function g(x: u32): u32 { return i32(x) / 2 + i32(9 / 2); }';
    const { compiler } = bothHalves(program(`function i32(x: u32) { return x / 2 + 1; }\n${body}`));
    expect(compiler[0]).toEndWith('Write u32(…) around "i32(x)" to choose the division.');
  });

  it.each([
    [
      'a scalar where a vector is declared',
      'function vec2(a: f32): f32 { return a; }\n',
      'export function g(v: vec2f, x: f32): bool { return all(v == x); }',
      'splat',
      'vec2',
    ],
    [
      'a list with no type',
      'function array(a: f32): f32 { return a; }\n',
      'export function g(x: f32): f32 { let s = 0.; for (const v of [1., 2.]) { s += v; } return s; }',
      'call array<',
      'array',
    ],
  ])('offers no constructor for %s', (_name, before, body, offer, hidden) => {
    expect(bothHalves(program(body)).compiler.join()).toContain(offer);
    const { compiler, editor } = bothHalves(program(before + body));
    expect(compiler.join()).not.toContain(offer);
    expect(compiler.join()).toEndWith(hides(hidden));
    expect(editor).toEqual([...compiler]);
  });

  it('a bitcast of a bool: no part of the sentence is left broken', () => {
    const body = 'export function g(b: bool): f32 { return bitcast<f32>(b); }';
    const said = bothHalves(program(F32 + body)).compiler.join();
    expect(bothHalves(program(body)).compiler.join()).toContain('it does not convert: f32(x)');
    expect(said).not.toContain('it does not.');
    expect(said).toEndWith(hides('f32'));
  });

  it('keeps the elements of a call that the author wrote', () => {
    const list = (name: string): string =>
      program(
        `function ${name}(x: f32): vec3f { return vec3(x); }\nexport function g(x: f32): f32 { const a = [...${name}(x)]; return x; }`,
      );
    const said = (name: string): string => bothHalves(list(name)).compiler.join();
    expect(said('q')).toContain('q(x).x, q(x).y, q(x).z');
    expect(said('f32')).toBe(said('q').replaceAll('q(x)', 'f32(x)'));
  });

  it('a vector of another element type', () => {
    const body = 'export function g(v: vec3i, w: vec3f): vec3f { return w + v; }';
    const cannotAdd =
      'Type mismatch: cannot + vec3 and vec3i. Vectors must have the same element type.';
    bothRefuse(
      program(`function vec3(x: f32): f32 { return x; }\n${body}`),
      'TS8003',
      `${cannotAdd} ${hides('vec3')}`,
    );
    bothRefuse(program(F32 + body), 'TS8003', `${cannotAdd} ${hides('f32')}`);
  });

  it.each([
    ['import { f32 } from "./lib.shade";\n', true],
    ['import { a as f32 } from "./lib.shade";\n', true],
    ['import { f32 as w } from "./lib.shade";\n', false],
    ['import { a } from "./lib.shade";\n', false],
  ])('asks the scope of the file that the sentence stands in: %s', (before, hidden) => {
    const lib =
      '"use typeshade";\nexport function f32(x: f32): f32 { return x + 1.; }\nexport function a(x: f32): f32 { return x; }\n';
    const { compiler, editor } = bothHalves(program(before + sum), {
      fileName: '/app/main.shade.ts',
      compile: { readDocument: (file) => (file === '/app/lib.shade.ts' ? lib : undefined) },
    });
    expect(compiler).toHaveLength(1);
    expect(compiler[0]!.endsWith(hides('f32'))).toBe(hidden);
    expect(compiler[0]!.includes('f32(intVal)')).toBe(!hidden);
    expect(editor).toEqual([...compiler]);
  });

  it('leaves the sentence where a type or a value has the name', () => {
    for (const before of [
      'const f32 = 3.;\n',
      'namespace N { export function f32(x: f32): f32 { return x; } }\n',
    ])
      bothRefuse(
        program(before + sum),
        'TS8003',
        `${cannot} Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).`,
      );
  });
});
