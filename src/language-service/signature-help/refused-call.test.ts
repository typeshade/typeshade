import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../testing/both-halves.js';
import { createTypeshadeLanguageService } from '../service.js';

function labelsAt(source: string, needle: string) {
  const service = createTypeshadeLanguageService();
  service.openDocument('/a.shade.ts', source);
  const position = service.positionAt('/a.shade.ts', source.indexOf(needle) + needle.length);
  return service.getSignatureHelp('/a.shade.ts', position)?.signatures.map((s) => s.label);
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
    ],
    [
      'too many arguments',
      'return length(v, v)',
      'length(v, ',
      ['length(v: vec2): f32', 'length(v: f32): f32'],
    ],
    ['a wrong Math call', 'return Math.abs(v, 1)', 'abs(', ['abs(x: f32): f32']],
    [
      'a wrong element of array<f32, 2>',
      'return array<f32, 2>(1., true)[0]',
      'array<f32, 2>(1., ',
      ['array(...values: readonly T[]): array<T, N>'],
    ],
  ])('%s', (_name, body, needle, labels) => {
    const source = program(body);
    expect(bothHalves(source).compiler.length).toBeGreaterThan(0);
    expect(labelsAt(source, needle)).toEqual(labels);
  });

  it('shows the declared form of an author generic function', () => {
    const source = program('return gen(v, w)', 'function gen<T>(x: T): T { return x }\n');
    expect(bothHalves(source).compiler.length).toBeGreaterThan(0);
    expect(labelsAt(source, 'gen(v, ')).toEqual(['gen<T>(x: T): T']);
  });

  it('keeps the arguments of an accepted call in the active form', () => {
    const source = program('return length(v)');
    expect(bothHalves(source).compiler).toEqual([]);
    expect(labelsAt(source, 'length(')).toContain('length(v: vec3): f32');
  });
});
