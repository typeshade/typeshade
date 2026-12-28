import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse } from '../../testing/both-halves.js';
import { own } from './own-row.js';

const INHERITED = Object.getOwnPropertyNames(Object.prototype);
const source = (text: string): string => `"use typeshade";\n${text}\n`;

describe.each(INHERITED)('%s, a name of Object.prototype', (name) => {
  it('has no row in a table', () => {
    expect(own({ f32: 1 }, name)).toBeUndefined();
  });

  it('is an unknown function where it is called', () => {
    const sentence =
      `Unknown function "${name}". ` +
      'Declare it in this file, or import it from another shader module.';
    bothRefuse(source(`export function f(): f32 { return ${name}(1.); }`), 'TS8004', sentence);
    bothRefuse(source(`export function f(): f32 { ${name}(); return 1.; }`), 'TS8004', sentence);
  });

  it.each([
    [
      'a type argument of bitcast',
      (n: string) => `export function f(a: f32): u32 { return bitcast<${n}>(a); }`,
    ],
    [
      'an interpolate type',
      (n: string) =>
        `@fragment\nexport function fs(p: location<0, vec4, { interpolate: "${n}" }>): vec4 { return p; }`,
    ],
  ])('is refused in both halves as any unknown name is: %s', (_, write) => {
    const got = bothHalves(source(write(name)));
    const unknown = bothHalves(source(write('foo')));
    const renamed = (lines: readonly string[]): string[] =>
      lines.map((line) => line.replaceAll('foo', name));
    expect(unknown.compiler.length).toBeGreaterThan(0);
    expect(got.compiler).toEqual(renamed(unknown.compiler));
    expect(got.editor).toEqual(renamed(unknown.editor));
  });
});
