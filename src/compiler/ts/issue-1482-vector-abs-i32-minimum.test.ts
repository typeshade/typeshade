// Verifies: Rule 5.1 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../core/passes/opt/optimize.js';

const HELPERS =
  'function idv(p: vec2<i32>): vec2<i32> {\n  return p;\n}\n' +
  'function id(p: i32): i32 {\n  return p;\n}\n';

const program = (body: string, result = 'f32'): string =>
  `"use typeshade";\n${HELPERS}export function t(ii: i32, vi: u32, f: f32): ${result} {\n  ${body}\n}\n`;

const H = 'let h = (1 << 30);\n  let k = i32(h + h);\n  ';
const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const valuesAt = (source: string, args: readonly unknown[] = [-9, 7, 1.5]): unknown[] => {
  const { result } = bothTake(source);
  return LEVELS.map((level) => {
    const cpu = compileModule(optimizeAt(result.module, level), { precision: 'f32' });
    return (cpu.fns['t'] as (...a: readonly unknown[]) => unknown)(...args);
  });
};

const same = (value: number): number[] => LEVELS.map(() => value);

const NO_EDIT = (subject: string): string =>
  `The compiler cannot prove that the u32 bits and the TypeScript value of "${subject}" agree, ` +
  `so the "abs" does not say which value it means.`;

describe('the vector abs of a proven i32 minimum is refused with no edit (issue 1482)', () => {
  it.each([
    ['a vec2', `${H}let v = abs(vec2<i32>(k, 1));\n  return f32(v.x);`, 'vec2<i32>(k, 1)'],
    ['a vec3', `${H}let v = abs(vec3<i32>(k, 1, 2));\n  return f32(v.x);`, 'vec3<i32>(k, 1, 2)'],
    [
      'a vector bound by a const',
      `${H}const w = vec2<i32>(k, 1);\n  let v = abs(w);\n  return f32(v.x);`,
      'w',
    ],
    [
      'a vector bound by a let',
      `${H}let w = vec2<i32>(1, k);\n  let v = abs(w);\n  return f32(v.y);`,
      'w',
    ],
    [
      'a vector bound with a written type',
      `${H}const w: vec2<i32> = vec2<i32>(k, 1);\n  return f32(abs(w).x);`,
      'w',
    ],
    ['a vec2i', `${H}let v = abs(vec2i(k, 1));\n  return f32(v.x);`, 'vec2i(k, 1)'],
    ['a splat', `${H}let v = abs(vec4<i32>(k));\n  return f32(v.w);`, 'vec4<i32>(k)'],
    [
      'a nested vector',
      `${H}let v = abs(vec4i(vec2i(1, k), 2, 3));\n  return f32(v.y);`,
      'vec4i(vec2i(1, k), 2, 3)',
    ],
    [
      'a written conversion in the vector',
      'let h = (1 << 30);\n  let v = abs(vec2<i32>(i32(h + h), 1));\n  return f32(v.x);',
      'vec2<i32>(i32(h + h), 1)',
    ],
    [
      'a vector read only by a swizzle',
      `${H}const w = vec2<i32>(k, 1);\n  let z = w.x + 1;\n  return f32(abs(w).x) + f32(z);`,
      'w',
    ],
    [
      'a written minimum in the vector',
      'return f32(abs(vec2<i32>(-2147483648, 1)).x);',
      'vec2<i32>(-2147483648, 1)',
    ],
    [
      'a const minimum in the vector',
      'const m = -2147483648;\n  return f32(abs(vec2<i32>(m, 1)).x);',
      'vec2<i32>(m, 1)',
    ],
    [
      'a shifted minimum in the vector',
      'let a = (1 << 31);\n  return f32(abs(vec2<i32>(a, 1)).x);',
      'vec2<i32>(a, 1)',
    ],
    [
      'a vector passed to a user function',
      `${H}const w = vec2<i32>(k, 1);\n  const z = idv(w);\n  return f32(abs(w).x) + f32(z.x);`,
      'w',
    ],
    [
      'a component passed to a user function',
      `${H}const w = vec2<i32>(k, 1);\n  const z = id(w.x);\n  return f32(abs(w).x) + f32(z);`,
      'w',
    ],
  ] as const)('refuses %s in both halves, where main accepted it', (_, body, subject) => {
    bothRefuse(program(body), 'TS8003', NO_EDIT(subject));
  });

  it('refuses a vector abs with an i32 result', () => {
    bothRefuse(
      program(`${H}return abs(vec2<i32>(k, 1)).x;`, 'i32'),
      'TS8003',
      NO_EDIT('vec2<i32>(k, 1)'),
    );
  });

  it('keeps the value of a vector that holds no proven i32 minimum, at every level', () => {
    const small = 'let h = (1 << 20);\n  let k = i32(h + h);\n  ';
    const cases: readonly (readonly [string, string, number])[] = [
      ['a vec2', `${small}let v = abs(vec2<i32>(k, 1));\n  return f32(v.x);`, 2097152],
      ['a vec3', `${small}let v = abs(vec3<i32>(k, 1, 2));\n  return f32(v.x);`, 2097152],
      [
        'a const-bound vector',
        `${small}const w = vec2<i32>(k, 1);\n  let v = abs(w);\n  return f32(v.x);`,
        2097152,
      ],
      ['a run-time component', 'let v = abs(vec2<i32>(ii, 1));\n  return f32(v.x);', 9],
      [
        'a component stored over the minimum',
        `${H}let w = vec2<i32>(k, 1);\n  w.x = ii;\n  return f32(abs(w).x);`,
        9,
      ],
      [
        'a vector assigned again',
        `${H}let w = vec2<i32>(k, 1);\n  w = vec2<i32>(ii, 1);\n  return f32(abs(w).x);`,
        9,
      ],
      [
        'components written by a destructuring',
        `${H}let w = vec2<i32>(k, 1);\n  [w.x, w.y] = [ii, 1];\n  return f32(abs(w).x);`,
        9,
      ],
      [
        'a written value above the minimum',
        'return f32(abs(vec2<i32>(-2147483647, 1)).x);',
        2147483648,
      ],
      [
        'an element store',
        `${H}let w = vec2<i32>(k, 1);\n  w[0] = ii;\n  return f32(abs(w).x);`,
        9,
      ],
      [
        'a compound store on a component',
        `${H}let w = vec2<i32>(k, 1);\n  w.x -= k;\n  return f32(abs(w).x);`,
        0,
      ],
      [
        'a component bound with a written i32 type, as #154 keeps it',
        'const m: i32 = -2147483648;\n  return f32(abs(vec2<i32>(m, 1)).x);',
        -2147483648,
      ],
    ];
    for (const [, body, value] of cases) expect(valuesAt(program(body))).toEqual(same(value));
  });
});
