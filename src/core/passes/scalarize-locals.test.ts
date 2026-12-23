import { describe, expect, it } from 'bun:test';
import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { bothTake } from '../../testing/both-halves.js';
import type { ModuleDecl, Stmt } from '../ir/index.js';
import { eachStmtExpr } from '../ir/visit.js';
import { compileModule } from '../oracle.js';
import { lowerWgsl } from '../backends/wgsl.js';
import type { OptLevel } from './opt/optimize.js';
import { restructureCalls } from './restructure-calls.js';
import { withSharedApi } from '../../compiler/ts/program/session.js';

const INPUT = Array.from({ length: 8 }, (_, i) => i / 2 - 1);

const helpers = (loopBody: string, extra = ''): string => `
${extra}
function produce(base: u32): array<f32, 4> {
  let p: array<f32, 4> = fill<f32, 4>(0.);
  for (let i: u32 = 0; i < 4; i++) { ${loopBody} }
  return p;
}
function consume(p: array<f32, 4>, x: f32): f32 {
  let a = 0.;
  if (x > 1.) { a = p[0] * x; } else { a = p[3] - x; }
  a = a + a + x + p[0] + p[3];
  a = a + p[0] - x - a * 3. + p[3] * 2.;
  a = a + x + p[3] - a * 5. + p[0] * 4.;
  return a + p[3];
}
export function run(base: u32, x: f32): f32 { return consume(produce(base), x); }
`;

const program = (loopBody: string, extra = ''): string => `"use typeshade";
declare const input: storage<array<f32>>;
declare const output: storage<array<f32>, "read_write">;
${helpers(loopBody, extra)}
@compute([1]) export function main(): void {
  output[0] = consume(produce(0), output[1]);
  output[2] = consume(produce(4), output[3]);
}`;

const typescriptValue = (loopBody: string, extra: string, base: number, x: number): number => {
  const { outputText } = withSharedApi((api) =>
    api.transpileModule(helpers(loopBody, extra).replace('export ', ''), {
      compilerOptions: { target: ScriptTarget.ES2022, module: ModuleKind.None },
    }),
  );
  const run = new Function(
    'input',
    'fill',
    'f32',
    `${outputText.replace(/fill\(0\.\)/g, 'fill(4)')}; return run;`,
  )(INPUT, (n: number) => Array<number>(n).fill(0), Math.fround) as (
    b: number,
    v: number,
  ) => number;
  return run(base, x);
};

const statementsOf = (m: ModuleDecl, name: RegExp, counts: (s: Stmt) => boolean): number => {
  let found = 0;
  const visit = (s: Stmt): void => {
    if (counts(s)) found++;
    eachStmtExpr(s, () => {}, visit);
  };
  for (const f of m.funcs) if (name.test(f.name)) f.body.forEach(visit);
  return found;
};

const loopsOf = (m: ModuleDecl, name: RegExp): number =>
  statementsOf(m, name, (s) => s.s === 'for');

const arrayLocalsOf = (m: ModuleDecl, name: RegExp): number =>
  statementsOf(m, name, (s) => s.s === 'var' && s.type.kind === 'array');

const runWithLoadCount = (m: ModuleDecl, base: number, x: number): [unknown, number] => {
  let loads = 0;
  const cpu = compileModule(m, { precision: 'f32' });
  cpu.setBinding(
    'input',
    new Proxy([...INPUT], {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) loads++;
        return Reflect.get(target, key, receiver) as unknown;
      },
    }),
  );
  const value: unknown = cpu.fns['run']!(base, x);
  return [value, loads];
};

const mainAt = (m: ModuleDecl, level: OptLevel, x: number): [readonly number[], number] => {
  const lowered = lowerWgsl(m, level);
  let loads = 0;
  const cpu = compileModule(lowered, { precision: 'f32' });
  cpu.setBinding(
    'input',
    new Proxy([...INPUT], {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) loads++;
        return Reflect.get(target, key, receiver) as unknown;
      },
    }),
  );
  const output = [0, x, 0, x];
  cpu.setBinding('output', output);
  cpu.dispatch('main', [1, 1, 1]);
  return [[output[0]!, output[2]!], loads];
};

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const BODIES: readonly (readonly [string, string, string])[] = [
  ['one local', 'const k = input[base + i]; p[i] = k * k + k;', ''],
  ['a local that the body writes', 'let k = input[base + i]; k = k * 2.; p[i] = k + 1.;', ''],
  [
    'a local in a branch',
    'if (i > 1) { const k = input[base + i]; p[i] = k * 3.; } else { p[i] = input[base + i]; }',
    '',
  ],
  [
    'an inner loop with its own counter and local',
    'let s = 0.; for (let j: u32 = 0; j < 2; j++) { const k = input[base + i]; s += k * f32(j); } p[i] = s;',
    '',
  ],
  [
    'a function that has the name of a copy',
    'const k = input[base + i]; p[i] = _u0_flow3_local(k);',
    'function _u0_flow3_local(v: f32): f32 { return v * v; }',
  ],
];

describe('a producer loop with a local of its own is expanded (issue 2218)', () => {
  it.each(BODIES)('%s: no array is left in the fused helper', (_label, body, extra) => {
    const { result } = bothTake(program(body, extra));
    expect(arrayLocalsOf(result.module, /^produce$/)).toBe(1);
    const out = restructureCalls(result.module);
    expect(out.funcs.some((f) => f.name.endsWith('_fused'))).toBe(true);
    expect(arrayLocalsOf(out, /_fused$/)).toBe(0);
  });

  it('loads the two elements that the consumer reads, and not the four', () => {
    const { result } = bothTake(program('const k = input[base + i]; p[i] = k * k + k;'));
    const [before, loadsBefore] = runWithLoadCount(result.module, 0, 3);
    const [after, loadsAfter] = runWithLoadCount(restructureCalls(result.module), 0, 3);
    expect(after).toBe(before);
    expect([loadsBefore, loadsAfter]).toEqual([4, 2]);
  });

  it.each(BODIES)('%s: O0, O1 and O2 give the value of TypeScript', (_label, body, extra) => {
    const m = bothTake(program(body, extra)).result.module;
    const o2 = lowerWgsl(m, 'O2');
    expect(o2.funcs.some((f) => f.name.endsWith('_fused'))).toBe(true);
    expect(arrayLocalsOf(o2, /_fused$/)).toBe(0);
    for (const x of [-2, 0.5, 3]) {
      const expected = [0, 4].map((base) => typescriptValue(body, extra, base, x));
      for (const level of LEVELS) expect(mainAt(m, level, x)[0]).toEqual(expected);
    }
  });

  it('keeps a loop that loads one element in every trip, so the load is not repeated', () => {
    const body =
      'const g = input[base]; if (g > 50.) { const k = input[base + i]; p[i] = k * k + k; }';
    const m = bothTake(program(body)).result.module;
    const [o0] = mainAt(m, 'O0', 3);
    expect(mainAt(m, 'O2', 3)).toEqual([o0, 2]);
  });

  it('expands a loop whose load names a variable that each trip moves', () => {
    const body = 'const g = input[base + at]; at = (at + 1) % 4; p[i] = g * 2.;';
    const source = program(body).replace('  for (let i', '  let at: u32 = 1;\n  for (let i');
    const m = bothTake(source).result.module;
    expect(arrayLocalsOf(restructureCalls(m), /_fused$/)).toBe(0);
    expect(mainAt(m, 'O2', 3)[0]).toEqual(mainAt(m, 'O0', 3)[0]);
  });

  it('keeps the loops with a local where the copies pass the size limit, and expands the other loop', () => {
    const loops = Array.from(
      { length: 20 },
      (_, n) =>
        `for (let j${n}: u32 = 0; j${n} < 8; j${n}++) { const k${n} = input[base + j${n} % 4] + ${n}.; p[j${n} % 4] = p[j${n} % 4] * 0.5 + k${n} * k${n} - k${n} * 3.; }`,
    ).join('\n');
    const source = program('p[i] = 0.;').replace('  return p;', `${loops}\n  return p;`);
    const out = restructureCalls(bothTake(source).result.module);
    expect(out.funcs.some((f) => f.name.endsWith('_fused'))).toBe(true);
    expect(loopsOf(out, /_fused$/)).toBe(20);
  });

  it('keeps a loop whose copies pass the node budget', () => {
    const work = Array.from({ length: 20 }, (_, n) => `k = k * k + ${n}.;`).join(' ');
    const { result } = bothTake(program(`let k = input[base + i]; ${work} p[i] = k;`));
    expect(loopsOf(restructureCalls(result.module), /_fused$/)).toBe(1);
  });
});

describe('a local that a call takes as a place stays one variable', () => {
  const CLASSES = `function md(x: f32): f32 { return x - floor(x / 251.) * 251.; }
class A { v: f32 = 3.; e: f32 = 0.; constructor() { this.e = this.v * 7.; }
  q(x: f32): f32 { return x - 8.; } m0(x: f32): f32 { return md(this.q(4.) + this.q(4.)); } }
class B extends A { w: f32 = 1.; }
function up(o: A, x: f32): f32 { return o.m0(x); }`;
  const placesTaken = (wgsl: string): string[] =>
    [...wgsl.matchAll(/&(\w+)(\()?/g)].filter((m) => m[2] !== undefined).map((m) => m[1]!);

  it.each([
    [
      'an initializer beside a constructor that the author wrote',
      `function ap(f: (a: f32) => f32, x: f32): f32 { return f(x); }\n${CLASSES.replace(
        'e: f32 = 0.; constructor() { this.e = this.v * 7.; }',
        'e: f32 = ap((z: f32): f32 => z * 7. + this.v, 7.); constructor() {}',
      )}`,
    ],
    [
      'a field initializer with an arrow function',
      CLASSES.replace(
        'e: f32 = 0.; constructor() { this.e = this.v * 7.; }',
        'e: f32 = ap((z: f32): f32 => z * 7. + this.v, 7.);',
      ).replace(
        'class A',
        'function ap(f: (a: f32) => f32, x: f32): f32 { return f(x); }\nclass A',
      ),
    ],
  ])('in %s', (_, classes) => {
    const { result } = bothTake(`"use typeshade"
${classes}
export function t(): f32 { let a = new A(); let tr = a.m0(9.); tr = md(tr * 31. + up(new A(), 7.)); tr = md(tr * 31. + up(new B(), 4.)); return tr; }
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(t(), 0., 0., 1.); }
`);
    expect((compileModule(result.module).fns['t'] as () => number)()).toBe(88);
    expect(placesTaken(result.wgsl!)).toEqual([]);
  });
});
