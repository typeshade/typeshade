// Verifies: Rule 4.2 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { reflect } from '../../../core/reflect.js';
import { bothTake } from '../../../testing/both-halves.js';

const U = '"use typeshade";\n';

describe.each(['array', 'Map', 'vec3', 'f64', 'mat3'])(
  'a type and a value that are both named %s',
  (n) => {
    it.each([
      ['a constant before an alias', `const ${n} = 2.;\ntype ${n} = i32;`, `v + i32(${n})`, 7, 9],
      ['a constant after an alias', `type ${n} = i32;\nconst ${n} = 2.;`, `v + i32(${n})`, 7, 9],
      [
        'a function before an interface',
        `function ${n}(a: i32): i32 { return a * 2; }\ninterface ${n} { x: i32; q: i32 }`,
        `v.q + ${n}(v.x)`,
        { x: 3, q: 4 },
        10,
      ],
      [
        'a function after an interface',
        `interface ${n} { x: i32; q: i32 }\nfunction ${n}(a: i32): i32 { return a * 2; }`,
        `v.q + ${n}(v.x)`,
        { x: 3, q: 4 },
        10,
      ],
      [
        'a namespace before an interface',
        `namespace ${n} { export const K: i32 = 3; }\ninterface ${n} { q: i32 }`,
        `v.q + ${n}.K`,
        { q: 4 },
        7,
      ],
      [
        'a class that merges with a namespace',
        `class ${n} { q: i32 = 1; }\nnamespace ${n} { export const K: i32 = 3; }`,
        `v.q + ${n}.K`,
        { q: 4 },
        7,
      ],
    ])('reads each by its place: %s', (_, declarations, value, argument, expected) => {
      const { result } = bothTake(
        `${U}${declarations}\nexport function f(v: ${n}): i32 { return ${value}; }`,
      );
      expect(result.eval('f', [argument])).toBe(expected);
    });

    it('reads each of an imported pair', () => {
      const library = `${U}export function ${n}(a: i32): i32 { return a * 2; }\nexport interface ${n} { x: i32 }`;
      const { result } = bothTake(
        `${U}import { ${n} } from './lib.shade';\nexport function f(v: ${n}): i32 { return ${n}(v.x); }`,
        { compile: { readDocument: () => library } },
      );
      expect(result.eval('f', [{ x: 3 }])).toBe(6);
    });

    it.each([
      [`interface ${n} { q: f32 }\ndeclare const ${n}: uniform<${n}>;`],
      [`declare const ${n}: uniform<${n}>;\ninterface ${n} { q: f32 }`],
    ])('keeps the name of a binding that the host reads: %s', (declarations) => {
      const { result } = bothTake(
        `${U}export {};\n${declarations}\n@fragment export function fs(): vec4 { return vec4(${n}.q); }`,
      );
      const names = reflect(result.module).bindGroups.flatMap((g) => g.entries.map((e) => e.name));
      expect(names).toEqual([n]);
    });

    it('keeps the name of an override and of an entry', () => {
      const { result } = bothTake(
        `${U}interface ${n} { q: f32 }\ndeclare const ${n}: override<f32>;\nfunction g(v: ${n}): f32 { return v.q; }\n@fragment export function fs(): vec4 { return vec4(${n} * g({ q: 1. })); }`,
      );
      expect(result.module.overrides?.map((o) => o.name)).toEqual([n]);
      const entry = bothTake(
        `${U}interface ${n} { q: f32 }\nfunction g(v: ${n}): f32 { return v.q; }\n@fragment export function ${n}(): vec4 { return vec4(g({ q: 1. })); }`,
      );
      expect(entry.result.module.funcs.map((f) => f.name)).toContain(n);
    });
  },
);
