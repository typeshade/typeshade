import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../testing/both-halves.js';
import { createTypeshadeLanguageService } from '../service.js';

function labelsAt(source: string, needle: string) {
  const service = createTypeshadeLanguageService();
  service.openDocument('/a.shade.ts', source);
  const position = service.positionAt('/a.shade.ts', source.indexOf(needle) + needle.length);
  return service.getSignatureHelp('/a.shade.ts', position)?.signatures.map((s) => s.label);
}

function activeAt(source: string, needle: string) {
  const service = createTypeshadeLanguageService();
  service.openDocument('/a.shade.ts', source);
  const position = service.positionAt('/a.shade.ts', source.indexOf(needle) + needle.length);
  const help = service.getSignatureHelp('/a.shade.ts', position);
  return help?.signatures[help.activeSignature]?.label;
}

const program = (body: string, head = '') =>
  `"use typeshade";\n${head}export function f(v: vec3, w: vec2): f32 { ${body} }\n`;

describe('signature help on a call that the compiler refuses lists only declared forms', () => {
  it.each([
    [
      'a wrong argument type',
      'return normalize(true).x',
      'normalize(',
      ['normalize(v: vec2): vec2'],
      'typeshade TS8036: normalize takes an f32, or a vector of them; got bool.',
    ],
    [
      'too many arguments',
      'return length(v, v)',
      'length(v, ',
      ['length(v: vec2): f32', 'length(v: f32): f32'],
      'typeshade TS8019: length expects 1 argument(s), got 2.',
    ],
    [
      'a wrong Math call',
      'return Math.abs(v, 1)',
      'abs(',
      ['abs(x: f32): f32'],
      'typeshade TS8019: Math.abs expects 1 argument(s), got 2.',
    ],
    [
      'a wrong element of array<f32, 2>',
      'return array<f32, 2>(1., true)[0]',
      'array<f32, 2>(1., ',
      ['array(...values: readonly T[]): array<T, N>'],
      'typeshade TS8003: array<f32, 2> element 1 must be f32, got bool. There is no implicit conversion; cast it.',
    ],
  ])('%s', (_name, body, needle, labels, refusal) => {
    const source = program(body);
    expect(bothHalves(source).compiler).toEqual([refusal]);
    expect(labelsAt(source, needle)).toEqual(labels);
  });

  it('shows the declared form of an author generic function', () => {
    const source = program('return gen(v, w)', 'function gen<T>(x: T): T { return x }\n');
    expect(bothHalves(source).compiler).toEqual([
      'typeshade TS8019: "gen" expects 1 argument(s), got 2.',
    ]);
    expect(labelsAt(source, 'gen(v, ')).toEqual(['gen<T>(x: T): T']);
  });

  it('keeps the arguments of an accepted call in the active form', () => {
    const source = program('return length(v)');
    expect(bothHalves(source).compiler).toEqual([]);
    expect(labelsAt(source, 'length(')).toContain('length(v: vec3): f32');
  });

  it.each([
    [
      'a sum with another type',
      'return dot(v, v) + n',
      'dot(',
      'dot(a: vec3, b: vec3): f32',
      'TS8003',
    ],
    [
      'a component that is not there',
      'return normalize(v).w',
      'normalize(',
      'normalize(v: vec3): vec3',
      'TS8022',
    ],
    [
      'a sum of two number types',
      'return max(n, 2) + 1.5',
      'max(',
      'max(a: i32, b: i32): i32',
      'TS8003',
    ],
    [
      'a condition that is not bool',
      'if (dot(v, v)) { return 1. } return 0.',
      'dot(',
      'dot(a: vec3, b: vec3): f32',
      'TS8003',
    ],
    [
      'a product with another type',
      'const a = clamp(v, v, v) * n; return 1.',
      'clamp(',
      'clamp(x: vec3, low: vec3, high: vec3): vec3',
      'TS8003',
    ],
    [
      'a property of the result of an author function',
      'return gen(v).foo',
      'gen(',
      'gen(x: vec3): vec3',
      'TS8022',
    ],
    [
      'an argument that the outer call refuses',
      'return mix(v, vec2(1.), 0.5).x',
      'vec2(',
      'vec2(value: f32): vec2',
      'TS8036',
    ],
  ])(
    'keeps the form of a call when the error is around it: %s',
    (_name, body, needle, label, code) => {
      const source = program(
        `const n: i32 = 1; ${body}`,
        'function gen<T>(x: T): T { return x }\n',
      );
      const { compiler } = bothHalves(source);
      expect(compiler).toHaveLength(1);
      expect(compiler[0]).toStartWith(`typeshade ${code}: `);
      expect(activeAt(source, needle)).toBe(label);
    },
  );
});
