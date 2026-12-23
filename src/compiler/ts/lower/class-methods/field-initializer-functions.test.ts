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
    api.transpileModule(script.replace(/array<[^>]*>/g, 'array'), {
      compilerOptions: { target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const helpers =
    'const f32 = Math.fround, i32 = (x) => x | 0, u32 = (x) => x >>> 0, array = (...xs) => xs;\n';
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

const APPLY = 'function apply(g: (a: f32) => f32): f32 { return g(1.); }';

describe('a function written in a field initializer of a class with no constructor (OD-13, Rule 8.18)', () => {
  it.each([
    [
      'is handed to a function of the file',
      'class B { v: f32 = apply((a: f32) => a + 1.); }',
      'new B().v',
      2,
    ],
    [
      'is handed inside a larger expression',
      'class B { v: f32 = 3. + apply((a: f32) => a + 1.); }',
      'new B().v',
      5,
    ],
    [
      'reads a field that is set before it',
      'class B { u: f32 = 4.; v: f32 = apply((a: f32) => a + this.u); }',
      'new B().v',
      5,
    ],
    [
      'is handed to a method of the class',
      'class B { v: f32 = this.p((a: f32) => a + 1.); p(g: (a: f32) => f32): f32 { return g(1.); } }',
      'new B().v',
      2,
    ],
    [
      'is called where it is written',
      'class B { v: f32 = ((a: f32): f32 => a + 1.)(1.); }',
      'new B().v',
      2,
    ],
    [
      'holds another one',
      'class B { v: f32 = apply((a: f32) => apply((b: f32) => a + b + 1.)); }',
      'new B().v',
      3,
    ],
    [
      'runs in the initializers of a class and of the class below it',
      'class B { v: f32 = apply((a: f32) => a + 1.); }\nclass C extends B { w: f32 = apply((a: f32) => a + this.v * 10.); }',
      'new C().w + new B().v',
      23,
    ],
    [
      'calls the override of the class that is built',
      'class B { h(): f32 { return 1.; } v: f32 = apply((a: f32) => a + this.h()); }\nclass C extends B { h(): f32 { return 5.; } }',
      'new C().v + new B().v * 10.',
      26,
    ],
    [
      'runs once for each field, in order',
      'let n: f32 = 0.;\nfunction tick(g: () => f32): f32 { n += g(); return n; }\nclass B { a: f32 = tick(() => 1.); b: f32 = tick(() => 2.); }\nfunction z(): f32 { const o = new B(); return o.a * 10. + o.b; }',
      'z()',
      13,
    ],
  ])('%s', (_, classes, call, want) => {
    const source = program(`${APPLY}\n${classes}`, call);
    expect(typeScriptValue(source)).toBe(want);
    expect(valuesAt(source)).toEqual([want, want, want]);
  });

  it('has its body refused in both halves', () => {
    bothRefuse(
      program(`${APPLY}\nclass B { v: f32 = apply((a: f32) => a + u32(1)); }`, 'new B().v'),
      'TS8003',
      'Type mismatch: cannot + f32 and u32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).',
    );
  });
});
