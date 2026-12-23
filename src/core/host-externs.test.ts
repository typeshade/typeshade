// Verifies: Rule 6.12

import { describe, expect, it } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { startDebugSession } from '../debug/session.js';
import { startDebugSessionFromConfig } from '../debug/config.js';
import { bothTake } from '../testing/both-halves.js';
import { compileModuleJs } from './cpu-codegen.js';
import type { CpuValue } from './cpu-runtime.js';
import type { HostImplementations } from './host-externs.js';
import { arrayT, externFn, externVar, f32T, fn, module } from './ir/index.js';
import type { ModuleDecl } from './ir/nodes.js';
import { compileModule } from './oracle.js';

const D = `"use typeshade";\n`;

const EXAMPLE = `${D}declare function hostProject(p: vec2, height: f32): vec4;
declare const u_gain: extern<f32>;

interface VsOut { pos: builtin<"position">; }

@vertex
export function vs(p: location<0, vec2>): VsOut {
  return { pos: hostProject(p * u_gain, 0.) };
}
`;

const project: HostImplementations = {
  hostProject: (p, height) => [p[0], p[1], height, 1],
  u_gain: 2,
};

const moduleOf = (source: string): ModuleDecl =>
  bothTake(source, { allowedWarnings: ['Backend emit failed: the module needs host symbols'] })
    .result.module;

type Impl = Extract<HostImplementations[string], (...args: never[]) => unknown>;

type Trace = readonly (readonly [string, readonly unknown[]])[];

interface Run {
  readonly value: unknown;
  readonly trace: Trace;
}

const tracing = (
  host: Readonly<Record<string, Impl>>,
  values: Readonly<Record<string, number | readonly number[]>>,
): { externs: HostImplementations; trace: [string, unknown[]][] } => {
  const trace: [string, unknown[]][] = [];
  const externs = Object.fromEntries([
    ...Object.entries(values),
    ...Object.entries(host).map(([name, f]) => [
      name,
      (...args: unknown[]) => {
        trace.push([name, args]);
        return f(...(args as never[]));
      },
    ]),
  ]) as HostImplementations;
  return { externs, trace };
};

const PATHS: Readonly<
  Record<string, (m: ModuleDecl, args: CpuValue[], externs: HostImplementations) => unknown>
> = {
  oracle: (m, args, externs) => compileModule(m, { precision: 'f32', externs }).fns.main!(...args),
  codegen: (m, args, externs) =>
    compileModuleJs(m, { precision: 'f32', externs }).fns.main!(...args),
  debugger: (m, args, externs) => {
    const session = startDebugSession(m, 'main', args, { externs });
    while (session.pause) session.stepIn();
    return session.result;
  },
};

const CASES: readonly {
  readonly name: string;
  readonly source: string;
  readonly args: readonly CpuValue[];
  readonly values?: Readonly<Record<string, number | readonly number[]>>;
  readonly host: () => Readonly<Record<string, Impl>>;
  readonly value: unknown;
  readonly trace: Trace;
}[] = [
  {
    name: 'two equal calls, and an implementation that counts',
    source: `declare function next(x: f32): f32;
export function main(): f32 { return next(1.) * 10. + next(1.); }`,
    args: [],
    host: () => {
      let n = 0;
      return { next: () => ++n };
    },
    value: 12,
    trace: [
      ['next', [1]],
      ['next', [1]],
    ],
  },
  {
    name: 'a helper, a method and a default of a parameter',
    source: `declare function h(x: f32): f32;
class C { a: f32; constructor(a: f32) { this.a = a; } get(k: f32): f32 { return h(this.a + k); } }
function one(x: f32, y: f32 = h(100.)): f32 { return h(x) + y; }
export function main(): f32 { const c = new C(1.); return one(2.) + c.get(3.); }`,
    args: [],
    host: () => ({ h: (x: number) => x }),
    value: 106,
    trace: [
      ['h', [100]],
      ['h', [2]],
      ['h', [4]],
    ],
  },
  {
    name: 'conditional and short-circuit positions',
    source: `declare function yes(k: f32): bool;
declare function h(x: f32): f32;
export function main(c: bool): f32 {
  let r = c ? h(1.) : h(2.);
  if (c && yes(3.)) { r += 1.; }
  if (c || yes(4.)) { r += 1.; }
  if (yes(5.)) { r += 1.; } else if (yes(6.)) { r += 1.; }
  return r;
}`,
    args: [false],
    host: () => ({ yes: (k: number) => k !== 5, h: (x: number) => x }),
    value: 4,
    trace: [
      ['h', [2]],
      ['yes', [4]],
      ['yes', [5]],
      ['yes', [6]],
    ],
  },
  {
    name: 'a loop, an index on the left and a compound assignment',
    source: `declare function at(i: i32): i32;
declare function val(i: i32): f32;
declare function note(x: f32): void;
export function main(): f32 {
  let a: array<f32, 3> = [0., 0., 0.];
  for (let i: i32 = 0; i < 2; i++) {
    a[at(i)] = val(i);
    a[at(i)] += val(i);
  }
  note(a[0] + a[1]);
  return a[0] + a[1] * 10.;
}`,
    args: [],
    host: () => ({ at: (i: number) => i, val: (i: number) => i + 1, note: () => 'ignored' }),
    value: 42,
    trace: [
      ['at', [0]],
      ['val', [0]],
      ['at', [0]],
      ['val', [0]],
      ['at', [1]],
      ['val', [1]],
      ['at', [1]],
      ['val', [1]],
      ['note', [6]],
    ],
  },
  {
    name: 'a global, read twice, and arguments the host changes',
    source: `declare const g: extern<vec2>;
declare function spoil(v: vec2): f32;
export function main(): f32 {
  let v = vec2(3., 4.);
  const a = spoil(v) + spoil(g);
  return a * 100. + v.x * 10. + g.y;
}`,
    args: [],
    values: { g: [1, 2] },
    host: () => ({
      spoil: (v: number[]) => {
        const x = v[0]!;
        v[0] = 99;
        v[1] = 99;
        return x;
      },
    }),
    value: 432,
    trace: [
      ['spoil', [[99, 99]]],
      ['spoil', [[99, 99]]],
    ],
  },
];

describe('the three CPU paths run the host functions the same way (D5, D7)', () => {
  for (const c of CASES) {
    const m = moduleOf(`${D}${c.source}\n`);
    for (const [path, run] of Object.entries(PATHS)) {
      it(`${path}: ${c.name}`, () => {
        const { externs, trace } = tracing(c.host(), c.values ?? {});
        const got: Run = { value: run(m, [...c.args], externs), trace };
        expect(got).toEqual({ value: c.value, trace: c.trace });
      });
    }
  }

  it('dispatch runs them in each invocation, in order', () => {
    const m = moduleOf(`${D}declare function h(x: u32): f32;
declare const out: storage<array<f32>>;
@compute([2])
export function main(id: builtin<"global_invocation_id">) { out[id.x] = h(id.x) + h(id.x); }
`);
    for (const compileFor of [compileModule, compileModuleJs]) {
      const { externs, trace } = tracing({ h: (x: number) => x + 1 }, {});
      const cpu = compileFor(m, { externs });
      const out = [0, 0, 0, 0];
      cpu.setBinding('out', out);
      cpu.dispatch('main', 2);
      expect(out).toEqual([2, 4, 6, 8]);
      expect(trace.map(([, a]) => a[0])).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    }
  });

  it('keeps one run of each call across a barrier', () => {
    const m = moduleOf(`${D}declare function h(x: u32): f32;
declare const out: storage<array<f32>>;
@compute([2])
export function main(id: builtin<"global_invocation_id">) {
  const v = h(id.x);
  workgroupBarrier();
  out[id.x] = v + h(id.x);
}
`);
    for (const compileFor of [compileModule, compileModuleJs]) {
      const { externs, trace } = tracing({ h: (x: number) => x + 1 }, {});
      const cpu = compileFor(m, { externs });
      const out = [0, 0, 0, 0];
      cpu.setBinding('out', out);
      cpu.dispatch('main', 2);
      expect(out).toEqual([2, 4, 6, 8]);
      expect(trace).toHaveLength(8);
    }
  });
});

describe('compile().eval', () => {
  it('gives the vec4 of the example of the proposal', () => {
    const compiled = compile(EXAMPLE, { externs: project });
    expect(compiled.diagnostics).toEqual([]);
    expect(compiled.eval('vs', [[0.5, 0.5]])).toEqual({ pos: [1, 1, 0, 1] });
  });

  it('gives no diagnostic without an implementation, and the emit does not depend on one', () => {
    const without = bothTake(EXAMPLE).result;
    const given = compile(EXAMPLE, { externs: project });
    expect(given.wgsl).toBe(without.wgsl);
    expect(given.glsl).toEqual(without.glsl);
  });

  it('copies the value of a global once, when compile() is called', () => {
    const value = [1, 2];
    const compiled = compile(
      `${D}declare const g: extern<vec2>;\nexport function f(): vec2 { return g; }\n`,
      { externs: { g: value } },
    );
    value[0] = 7;
    const first = compiled.eval('f') as number[];
    first[1] = 9;
    expect(compiled.eval('f')).toEqual([1, 2]);
  });

  it('rounds a result and a value to f32', () => {
    const source = `${D}declare function h(): vec2;
declare const g: extern<f32>;
export function f(): vec3 { return vec3(h(), g); }
`;
    const compiled = compile(source, {
      externs: { h: () => new Float64Array([0.1, 0.2]), g: 0.3 },
    });
    expect(compiled.eval('f')).toEqual([0.1, 0.2, 0.3].map(Math.fround));
  });

  it('lets the error of a host function through', () => {
    const fail = new RangeError('no such tile');
    const compiled = compile(EXAMPLE, {
      externs: {
        u_gain: 1,
        hostProject: () => {
          throw fail;
        },
      },
    });
    expect(() => compiled.eval('vs', [[0, 0]])).toThrow(fail);
  });
});

describe('a symbol with no implementation', () => {
  const HELPERS = `${D}declare function h(x: f32): f32;
declare const g: extern<f32>;
export function one(): f32 { return 1.; }
export function two(x: f32): f32 { return h(x); }
export function three(): f32 { return two(g); }
export function four(): f32 { return g; }
`;
  const missing = (call: string): string =>
    'Cannot evaluate "vs": it uses "hostProject", which the host supplies. Pass an ' +
    `implementation: ${call}, { externs: { hostProject: (p, height) => … } }).`;

  it('is an error of each run of a function that reaches it, and of no other', () => {
    const m = moduleOf(HELPERS);
    for (const [compileFor, call] of [
      [compileModule, 'compileModule(module'],
      [compileModuleJs, 'compileModuleJs(module'],
    ] as const) {
      const { fns } = compileFor(m, {});
      expect(fns.one!()).toBe(1);
      expect(() => fns.two!(1)).toThrow(
        'Cannot evaluate "two": it uses "h", which the host supplies. Pass an implementation: ' +
          `${call}, { externs: { h: (x) => … } }).`,
      );
      expect(() => fns.four!()).toThrow(
        'Cannot evaluate "four": it uses "g", which the host supplies. Pass a value: ' +
          `${call}, { externs: { g: … } }).`,
      );
      expect(() => fns.three!()).toThrow(
        'Cannot evaluate "three": it uses "g" and "h", which the host supplies. Pass them: ' +
          `${call}, { externs: { g: …, h: (x) => … } }).`,
      );
    }
  });

  it('comes before the first statement of the run', () => {
    const seen: unknown[] = [];
    const compiled = compile(
      `${D}declare function first(): void;
declare function second(): void;
export function f() { first(); second(); }
`,
      { externs: { first: () => seen.push('first') } },
    );
    expect(() => compiled.eval('f')).toThrow('it uses "second"');
    expect(seen).toEqual([]);
  });

  it('names the call of each entry point', () => {
    const { result } = bothTake(EXAMPLE);
    const externs = { u_gain: 1 };
    const { module } = result;
    for (const [run, call] of [
      [() => compile(EXAMPLE, { externs }).eval('vs', [[0, 0]]), 'compile(source'],
      [() => compileModule(module, { externs }).fns.vs!([0, 0]), 'compileModule(module'],
      [() => compileModuleJs(module, { externs }).fns.vs!([0, 0]), 'compileModuleJs(module'],
      [
        () => startDebugSession(module, 'vs', [], { externs }),
        'startDebugSession(module, entry, args',
      ],
      [
        () => startDebugSessionFromConfig(module, { entry: 'vs' }, { externs }),
        'startDebugSessionFromConfig(module, config',
      ],
    ] as const) {
      expect(run).toThrow(missing(call));
    }
    const session = startDebugSessionFromConfig(
      result.module,
      { entry: 'vs' },
      { externs: project },
    );
    session.continue();
    expect(session.result).toEqual({ pos: [0, 0, 0, 1] });
  });

  it('is an error of dispatch before an invocation runs', () => {
    const m = moduleOf(`${D}declare function h(): void;
@compute([1])
export function main() { h(); }
`);
    for (const compileFor of [compileModule, compileModuleJs]) {
      expect(() => compileFor(m).dispatch('main', 1)).toThrow('it uses "h"');
    }
  });

  it('takes the names of Object.prototype as names', () => {
    const source = `${D}declare function toString(x: f32): f32;
declare const constructor: extern<f32>;
export function f(): f32 { return toString(constructor); }
`;
    expect(() => compile(source).eval('f')).toThrow('it uses "constructor" and "toString"');
    const externs = { toString: (x: number) => x + 1, constructor: 1 } as HostImplementations;
    expect(compile(source, { externs }).eval('f')).toBe(2);
  });
});

describe('an externs that does not fit the declarations', () => {
  const refuses = (externs: Record<string, unknown>, text: string, source = EXAMPLE): void => {
    const given = externs as HostImplementations;
    const m = moduleOf(source);
    for (const run of [
      () => compile(source, { externs: given }),
      () => compileModule(m, { externs: given }),
      () => compileModuleJs(m, { externs: given }),
      () => startDebugSession(m, m.funcs[0]!.name, [], { externs: given }),
    ]) {
      expect(run).toThrow(new TypeError(text));
      expect(run).toThrow(TypeError);
    }
  };

  it('names a key that the module does not declare, and the declared ones', () => {
    refuses(
      { hostProjekt: () => 0 },
      'externs names "hostProjekt", and the module declares "hostProject" and "u_gain".',
    );
    refuses(
      JSON.parse('{ "__proto__": 1 }') as Record<string, unknown>,
      'externs names "__proto__", and the module declares "hostProject" and "u_gain".',
    );
    refuses(
      { toString: 1 },
      'externs names "toString", and the module declares no host symbol.',
      `${D}export function f(): f32 { return 1.; }\n`,
    );
  });

  it('refuses a function for a global and the reverse', () => {
    refuses(
      { u_gain: () => 1 },
      '"u_gain" is a global the host supplies: externs takes its value, not a function.',
    );
    refuses(
      { hostProject: 1 },
      '"hostProject" is a function the host supplies: externs takes a function for it, not a number.',
    );
  });

  it('checks the value of a global', () => {
    refuses({ u_gain: '2' }, 'The value of "u_gain" in externs must be f32: got the string "2".');
    refuses(
      { g: 1.5 },
      'The value of "g" in externs must be u32: got 1.5, which is not a whole number in the u32 range.',
      `${D}declare const g: extern<u32>;\nexport function f(): u32 { return g; }\n`,
    );
  });

  it('checks the result of a function', () => {
    const run = (type: string, result: unknown) => () =>
      compile(
        `${D}declare function h(): ${type};\nexport function f(): ${type} { return h(); }\n`,
        {
          externs: { h: () => result },
        },
      ).eval('f');
    const must = 'The implementation of "h" must return';
    for (const [type, result, text] of [
      ['vec4', [1, 2, 3], 'vec4: got an array of length 3'],
      ['vec2', [1, 'a'], 'vec2: at [1], got the string "a"'],
      [
        'vec2i',
        [1, 2 ** 31],
        `vec2i: at [1], got ${2 ** 31}, which is not a whole number in the i32 range`,
      ],
      ['u32', -1, 'u32: got -1, which is not a whole number in the u32 range'],
      ['bool', 1, 'bool: got number 1'],
      ['f32', undefined, 'f32: got undefined'],
      ['mat2x2', [1, 2], 'mat2x2: got an array of length 2'],
    ] as const) {
      expect(run(type, result)).toThrow(new TypeError(`${must} ${text}.`));
    }
    expect(run('mat2x2', [1, 2, 3, 4])()).toEqual([1, 2, 3, 4]);
  });
});

describe('a module of the IR builder', () => {
  const host = externFn('hostF', { x: f32T }, f32T);
  const gain = externVar('gain', f32T);
  const f = fn('f', { x: f32T }, f32T, ({ x }) => host(x.mul(gain.node)));

  it('takes an implementation of each declaration that it lists', () => {
    const m = module({ funcs: [f], externs: [host.decl, gain.decl] });
    const externs: HostImplementations = { hostF: (x) => x + 1, gain: 3 };
    for (const compileFor of [compileModule, compileModuleJs]) {
      expect(compileFor(m, { externs }).fns.f!(2)).toBe(7);
    }
  });

  it('is as it was for a handle whose declaration it does not list', () => {
    const m = module({ funcs: [fn('f', { x: f32T }, f32T, ({ x }) => host(x))] });
    expect(() => compileModule(m).fns.f!(2)).toThrow('unknown fn hostF');
    expect(() => compileModule(m, { externs: { hostF: () => 0 } })).toThrow(
      'externs names "hostF", and the module declares no host symbol.',
    );
  });

  it('refuses a type that has no host value', () => {
    const odd = externFn('odd', {}, arrayT(f32T, 2));
    const g = fn('g', {}, f32T, () => odd().at(0));
    const m = module({ funcs: [g], externs: [odd.decl] });
    expect(() => compileModule(m, { externs: { odd: () => [1, 2] } }).fns.g!()).toThrow(
      'The host symbol "odd" has the type kind "array", which is not supported yet on the CPU.',
    );
  });
});

describe('what externs reads, and what a run shares (§79)', () => {
  const source = `${D}declare function h(): f32;
let count: f32 = 0.;
export function bump(): f32 { count += 1.; return count; }
export function f(): f32 { const a = h(); return a * 10. + bump(); }
`;

  it('does not count the methods of a class instance', () => {
    class Host {
      h(): number {
        return 1;
      }
    }
    const externs = new Host() as unknown as HostImplementations;
    expect(() => compileModule(moduleOf(source), { externs }).fns.f!()).toThrow(
      'it uses "h", which the host supplies',
    );
  });

  it('shares the module variables with a call into the same CPU module', () => {
    for (const compileFor of [compileModule, compileModuleJs]) {
      const inner: { call?: () => unknown } = {};
      const cpu = compileFor(moduleOf(source), {
        externs: { h: () => inner.call!() as number },
      });
      inner.call = cpu.fns.bump as () => unknown;
      expect(cpu.fns.bump!()).toBe(1);
      expect(cpu.fns.f!()).toBeGreaterThan(0);
    }
  });
});
