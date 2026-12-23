import { ScriptTarget } from 'typescript/ast';
import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../../../core/passes/opt/optimize.js';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { withSharedApi } from '../../program/session.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const program = (classes: string, call: string): string => `"use typeshade"
${classes}
export function t(): f32 { return ${call}; }
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(t(), 0., 0., 1.); }
`;

const typeScriptValue = (source: string): number => {
  const script = source
    .split('\n')
    .filter((line) => !line.startsWith('@fragment') && !line.startsWith('"use'))
    .join('\n')
    .replace('export ', '');
  const js = withSharedApi((api) =>
    api.transpileModule(script, {
      compilerOptions: { target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const helpers = 'const f32 = Math.fround, i32 = (x) => x | 0, u32 = (x) => x >>> 0;\n';
  return new Function(`${helpers}${js}\nreturn t();`)() as number;
};

const valuesAt = (source: string): number[] => {
  const { result } = bothTake(source);
  return LEVELS.map((level) =>
    (
      compileModule(optimizeAt(result.module, level), { precision: 'f32' }).fns['t'] as () => number
    )(),
  );
};

const BASE = 'class B { static m(x): f32 { return f32(x) / 2.; } }';
const HANDED = 'class B { static m(g: (a: f32) => f32): f32 { return g(1.); } }';

describe('super.m of a static that is copied for each call (Rule 8.18, change 0134)', () => {
  it.each([
    [
      'an untyped parameter takes the type of the argument',
      `${BASE}\nclass C extends B { static k(): f32 { return super.m(u32(3)); } }`,
      'C.k()',
      1.5,
    ],
    [
      'three calls at three types take three copies',
      `${BASE}\nclass C extends B { static k(): f32 { return super.m(u32(3)) + super.m(1.5) + super.m(i32(-4)); } }`,
      'C.k()',
      0.25,
    ],
    [
      'a written number',
      `${BASE}\nclass C extends B { static k(): f32 { return super.m(3); } }`,
      'C.k()',
      1.5,
    ],
    [
      'an override passes its own untyped parameter on',
      `${BASE}\nclass C extends B { static m(x): f32 { return super.m(x) + 10.; } }`,
      'C.m(u32(3))',
      11.5,
    ],
    [
      'the body above reads the statics of the class that calls',
      'class B { static K: f32 = 1.; static m(x): f32 { return f32(x) + this.K; } }\nclass C extends B { static K: f32 = 5.; static k(): f32 { return super.m(u32(1)); } }',
      'C.k()',
      6,
    ],
    [
      'the body above calls the override of the class that calls',
      'class B { static m(x): f32 { return f32(x) * 2.; } static p(x): f32 { return this.m(x); } }\nclass C extends B { static m(x): f32 { return f32(x) + 10.; } static k(): f32 { return super.p(u32(3)); } }',
      'C.k()',
      13,
    ],
    [
      'two levels of super',
      'class A { static m(x): f32 { return f32(x) + 1.; } }\nclass B extends A { static m(x): f32 { return super.m(x) * 3.; } }\nclass C extends B { static k(): f32 { return super.m(u32(1)); } }',
      'C.k()',
      6,
    ],
    [
      'a call inside an arrow function',
      `${BASE}\nclass C extends B { static k(): f32 { const g = (y: f32): f32 => y + super.m(u32(3)); return g(2.); } }`,
      'C.k()',
      3.5,
    ],
    [
      'a method with no written result',
      'class B { static m(x) { return x; } }\nclass C extends B { static k(): f32 { return f32(super.m(u32(7))); } }',
      'C.k()',
      7,
    ],
    [
      'a statement whose callee returns nothing',
      'let n: f32 = 0.;\nclass B { static m(x): void { n += f32(x); } }\nclass C extends B { static k(): f32 { super.m(u32(3)); return n; } }',
      'C.k()',
      3,
    ],
    [
      'a handed function that captures a parameter and reads a static',
      `${HANDED}\nclass C extends B { static K: f32 = 3.; static k(q: f32): f32 { return super.m((a: f32) => a + q + this.K); } }`,
      'C.k(2.)',
      6,
    ],
    [
      'a typed parameter, which takes no copy',
      'class B { static m(x: u32): f32 { return f32(x); } }\nclass C extends B { static k(): f32 { return super.m(u32(1)); } }',
      'C.k()',
      1,
    ],
  ])('%s', (_, classes, call, want) => {
    const source = program(classes, call);
    expect(typeScriptValue(source)).toBe(want);
    expect(valuesAt(source)).toEqual([want, want, want]);
  });

  it('refuses in both halves what the copied body refuses', () => {
    bothRefuse(
      program(
        'class B { static m(x): f32 { const t = 3000000000 | 0; return f32(t) + f32(x); } }\nclass C extends B { static k(): f32 { return super.m(u32(1)); } }',
        'C.k()',
      ),
      'TS8003',
      '"t" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "f32()" does not say which value it means. Write "const t = u32(3000000000 | 0)" for the u32 value.',
    );
  });

  it('refuses in both halves a call that leaves the argument out', () => {
    bothRefuse(
      program(`${BASE}\nclass C extends B { static k(): f32 { return super.m(); } }`, 'C.k()'),
      'TS8019',
      '"super.m" expects 1 argument(s), got 0.',
    );
  });
});
