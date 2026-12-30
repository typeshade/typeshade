import { describe, expect, it } from 'bun:test';
import { emitModule } from '../backends/wgsl.js';
import { emitGlslFragment } from '../backends/glsl.js';
import { f32T, i32T } from '../ir/index.js';
import type { Expr, FuncDecl, ModuleDecl, ShaderType, Stmt } from '../ir/index.js';
import { constValue } from './const-value.js';
import { buildGlCompute } from './gl-compute.js';
import { proveKernels } from './parallel-loop.js';
import { lowerKernel } from './kernel-lower.js';
import { compile } from '../../compiler/ts/compile.js';
import { mapStmt } from './opt/ir-transform.js';
import type { ExternDecl } from '../ir/host-functions.js';

function hosted(source: string, ...names: readonly string[]): ModuleDecl {
  const r = compile(`"use typeshade";\n${source}`, { fileName: 'm.shade.ts' });
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const m = r.module;
  const externs: ExternDecl[] = m.funcs
    .filter((f) => names.includes(f.name))
    .map((f) => ({
      kind: 'function',
      name: f.name,
      params: f.params,
      ret: f.ret,
    }));
  const globals = m.bindings.filter((b) => b.name.startsWith('ext_'));
  externs.push(...globals.map((b) => ({ name: b.name, type: b.type })));
  const isGlobal = new Set(globals.map((b) => b.name));
  const mark = (e: Expr): Expr => {
    if (e.op === 'varref' && e.name === 'sw_q') return { op: 'param', type: e.type, name: 'q' };
    if (e.op === 'varref' && isGlobal.has(e.name))
      return { op: 'externref', type: e.type, name: e.name };
    if (e.op === 'call' && names.includes(e.fn)) {
      const { declRef: _declRef, ...rest } = e;
      return { ...rest, host: true };
    }
    return e;
  };
  return {
    ...m,
    externs,
    bindings: m.bindings.filter((b) => !isGlobal.has(b.name) && b.name !== 'sw_q'),
    funcs: m.funcs
      .filter((f) => !names.includes(f.name))
      .map((f) => ({ ...f, body: f.body.map((s) => mapStmt(s, mark)) })),
  };
}

const F: ShaderType = f32T;
const I: ShaderType = i32T;
const B: ShaderType = { kind: 'scalar', scalar: 'bool' };

const num = (value: number, type: ShaderType = F): Expr => ({
  op: 'lit',
  type,
  value,
});
const ref = (name: string, type: ShaderType = F): Expr => ({
  op: 'varref',
  type,
  name,
});
const host = (name: string, args: Expr[] = [], type: ShaderType = F): Expr => ({
  op: 'call',
  type,
  fn: name,
  args,
  host: true,
});
const add = (a: Expr, b: Expr): Expr => ({
  op: 'binop',
  type: a.type,
  bop: '+',
  a,
  b,
});
const less = (a: Expr, b: Expr): Expr => ({
  op: 'compare',
  type: B,
  cop: '<',
  a,
  b,
});
const ret = (expr: Expr): Stmt => ({ s: 'return', expr });

function moduleOf(
  body: readonly Stmt[],
  names: readonly string[],
  helpers: readonly FuncDecl[] = [],
  results: Record<string, ShaderType> = {},
): ModuleDecl {
  return {
    consts: [],
    structs: [],
    bindings: [],
    externs: [
      ...names.map((name) => ({
        kind: 'function' as const,
        name,
        params: [],
        ret: results[name] ?? F,
      })),
      { name: 'u_gain', type: F },
    ],
    funcs: [
      ...helpers,
      {
        name: 'fs',
        params: [{ name: 'q', type: F, location: 0, attr: '@location(0)' }],
        ret: F,
        stage: 'fragment',
        attrs: ['@fragment'],
        retAttr: '@location(0)',
        body,
      },
    ],
  };
}

function texts(m: ModuleDecl): [string, string] {
  return [emitModule(m), emitGlslFragment(m, 'fragment', { entryPoints: true }).source];
}

const order = (text: string): string[] =>
  [...text.matchAll(/\b(host\w+)\(|\bu_gain\b/g)].map((x) => x[1] ?? 'u_gain');

function both(m: ModuleDecl, check: (text: string) => void): void {
  for (const text of texts(m)) check(text);
}

describe('a conditional operand runs only when it is taken', () => {
  const taken = (cond: Expr, a: Expr, b: Expr): Expr => ({
    op: 'select',
    type: a.type,
    cond,
    ifTrue: a,
    ifFalse: b,
  });

  it('a select arm with a host call is a branch', () => {
    const m = moduleOf(
      [ret(taken(less(ref('q'), num(0)), host('hostA'), host('hostB')))],
      ['hostA', 'hostB'],
    );
    both(m, (t) => {
      expect(t).toMatch(
        /if \([^\n]*\{\n\s*_hs\d = hostA\(\);\n\s*\} else \{\n\s*_hs\d = hostB\(\);/,
      );
    });
  });

  it('the right side of && and || is a branch', () => {
    for (const lop of ['&&', '||'] as const) {
      const cond: Expr = {
        op: 'logical',
        type: B,
        lop,
        a: less(ref('q'), num(0)),
        b: host('hostB', [], B),
      };
      const m = moduleOf([ret(taken(cond, num(1), num(2)))], ['hostB'], [], {
        hostB: B,
      });
      both(m, (t) => expect(t).toMatch(/if \([^\n]*\{\n\s*_hs\d = hostB\(\);/));
    }
  });

  it('a match arm with a host call is a case, and keeps the call before it first', () => {
    const match: Expr = {
      op: 'matchExpr',
      type: F,
      scrutinee: ref('k', I),
      cases: [[1, host('hostB')]],
      default: host('hostC'),
    };
    const m = moduleOf(
      [{ s: 'let', name: 'k', expr: host('hostK', [], I) }, ret(add(host('hostA'), match))],
      ['hostK', 'hostA', 'hostB', 'hostC'],
      [],
      { hostK: I },
    );
    both(m, (t) => expect(order(t)).toEqual(['hostK', 'hostA', 'hostB', 'hostC']));
  });
});

describe('a hoist moves no later call ahead of an earlier one', () => {
  const twice: FuncDecl = {
    name: 'twice',
    params: [{ name: 'x', type: F }],
    ret: F,
    body: [ret(add(ref('x'), ref('x')))],
  };
  const call = (x: Expr): Expr => ({
    op: 'call',
    type: F,
    fn: 'twice',
    args: [x],
    declRef: twice,
  });

  it('through a match hoist and a costly select', () => {
    const match: Expr = {
      op: 'matchExpr',
      type: F,
      scrutinee: { op: 'lit', type: I, value: 1 },
      cases: [[1, ref('q')]],
      default: num(0),
    };
    const costly: Expr = {
      op: 'select',
      type: F,
      cond: less(ref('q'), num(0)),
      ifTrue: call(host('hostB')),
      ifFalse: num(0),
    };
    const m = moduleOf(
      [ret(add(add(host('hostA'), costly), add(match, host('hostC'))))],
      ['hostA', 'hostB', 'hostC'],
      [twice],
    );
    both(m, (t) => expect(order(t)).toEqual(['hostA', 'hostB', 'hostC']));
  });

  it('through a host global, a module call that reads it and a later call', () => {
    const gain: Expr = { op: 'externref', type: F, name: 'u_gain' };
    const reads: FuncDecl = {
      name: 'gain',
      params: [],
      ret: F,
      body: [ret(gain)],
    };
    const readsCall: Expr = {
      op: 'call',
      type: F,
      fn: 'gain',
      args: [],
      declRef: reads,
    };
    const m = moduleOf([ret(add(add(gain, readsCall), host('hostA')))], ['hostA'], [reads]);
    both(m, (t) => {
      const body = t.slice(t.indexOf('main(') >= 0 ? t.indexOf('main(') : t.indexOf('fn fs'));
      expect(body.indexOf('u_gain')).toBeLessThan(body.indexOf('hostA('));
      expect(body.indexOf('gain()')).toBeLessThan(body.indexOf('hostA('));
    });
  });

  it('into an else-if condition', () => {
    const m = moduleOf(
      [
        {
          s: 'if',
          arms: [
            { cond: less(ref('q'), num(0)), body: [ret(num(1))] },
            {
              cond: less(add(host('hostA'), host('hostB')), num(0)),
              body: [ret(num(2))],
            },
          ],
          elseBody: [ret(num(3))],
        },
      ],
      ['hostA', 'hostB'],
    );
    both(m, (t) => expect(t.indexOf('hostA(')).toBeGreaterThan(t.indexOf('} else {')));
  });
});

describe('an operand a writer repeats holds no call', () => {
  const rem = (a: Expr, b: Expr): Expr => ({
    op: 'binop',
    type: a.type,
    bop: '%',
    a,
    b,
  });

  it.each([
    ['%', rem(host('hostA'), num(2)), 1],
    [
      'ldexp',
      {
        op: 'call',
        type: F,
        fn: 'ldexp',
        args: [ref('q'), host('hostI', [], I)],
      } as Expr,
      1,
    ],
  ])('%s', (_name, expr, calls) => {
    const m = moduleOf([ret(expr)], ['hostA', 'hostI'], [], { hostI: I });
    both(m, (t) => expect(order(t)).toHaveLength(calls));
  });

  it('%= of a host call, and /= at an index a host call names', () => {
    const list: ShaderType = { kind: 'array', elem: I, size: 2 };
    const at: Expr = {
      op: 'index',
      type: I,
      base: ref('v', list),
      idx: host('hostI', [], I),
    };
    const m = moduleOf(
      [
        { s: 'var', name: 'a', type: F, init: ref('q') },
        { s: 'assignOp', target: ref('a'), bop: '%', expr: host('hostA') },
        {
          s: 'var',
          name: 'v',
          type: list,
          init: { op: 'construct', type: list, args: [num(1, I), num(2, I)] },
        },
        { s: 'assignOp', target: at, bop: '/', expr: num(2, I) },
        ret(ref('a')),
      ],
      ['hostA', 'hostI'],
      [],
      { hostI: I },
    );
    both(m, (t) => expect(order(t)).toEqual(['hostA', 'hostI']));
  });

  const loopOver = (bound: Expr, step: Expr): ModuleDecl => {
    const i = ref('i', I);
    const loop: Stmt = {
      s: 'for',
      init: { s: 'var', name: 'i', type: I, init: num(0, I) },
      cond: less(i, bound),
      update: { s: 'assign', target: i, expr: add(i, step) },
      body: [],
    };
    return moduleOf([loop, ret(ref('q'))], ['hostI'], [], { hostI: I });
  };
  const call = host('hostI', [], I);

  it('a call that is one side of a loop condition stays there, once on each target', () => {
    const m = loopOver(call, num(1, I));
    const glsl = emitGlslFragment(m, 'fragment', { entryPoints: true }).source;
    for (const text of [emitModule(m), glsl]) {
      expect(text.match(/\(i < hostI\(\)\)/g)).toHaveLength(1);
      expect(text.match(/hostI\(\)/g)).toHaveLength(1);
    }
  });

  it.each([
    ['inside an expression of the condition', add(call, num(1, I)), num(1, I)],
    ['twice in the condition', add(call, call), num(1, I)],
    ['in the update', num(3, I), call],
  ])('a call %s is refused', (_, bound, step) => {
    const m = loopOver(bound, step);
    for (const emit of [emitModule, (x: ModuleDecl) => emitGlslFragment(x, 'fragment')])
      expect(() => emit(m)).toThrow(/not supported yet/);
  });
});

describe('a value that is assigned into', () => {
  it('is refused when it is the result of a host call, which auto-vars would move', () => {
    const v: ShaderType = { kind: 'vec', elem: 'f32', n: 2 };
    const target: Expr = {
      op: 'member',
      type: F,
      base: host('hostV', [], v),
      field: 'x',
    };
    const m = moduleOf(
      [{ s: 'assign', target, expr: host('hostA') }, ret(num(0))],
      ['hostV', 'hostA'],
      [],
      { hostV: v },
    );
    expect(() => emitModule(m)).toThrow(/not supported yet/);
  });
});

describe('a host function handle that the module does not list', () => {
  it('is read as the builtin of its name, as before', () => {
    const two = num(-2);
    const call: Expr = {
      op: 'call',
      type: F,
      fn: 'abs',
      args: [two],
      host: true,
    };
    expect(constValue(call, { consts: new Map(), round: Math.fround })).toEqual([2]);
  });
});

describe('the passes of a compute entry', () => {
  const u32: ShaderType = { kind: 'scalar', scalar: 'u32' };
  const counter: ShaderType = { kind: 'atomic', elem: 'u32' };
  const compute = (name: string): ModuleDecl => ({
    consts: [],
    structs: [],
    bindings: [
      {
        group: 0,
        binding: 0,
        name: 'n',
        space: 'storage',
        access: 'read_write',
        type: counter,
      },
    ],
    externs: [{ kind: 'function', name, params: [], ret: u32 }],
    funcs: [
      {
        name: 'main',
        params: [],
        ret: { kind: 'void' },
        stage: 'compute',
        attrs: ['@compute @workgroup_size(1)'],
        workgroupSize: 1,
        body: [
          {
            s: 'let',
            name: 'x',
            expr: add(host(name, [], u32), {
              op: 'call',
              type: u32,
              fn: 'atomicAdd',
              args: [ref('n', counter), num(1, u32)],
            }),
          },
        ],
      },
    ],
  });

  it('call a host function before the atomic operation written after it', () => {
    const { vertex } = buildGlCompute(compute('hostA'), 'main');
    const first = vertex.slice(vertex.indexOf('case 0u'), vertex.indexOf('case 1u'));
    expect(first).toContain('hostA()');
  });

  it('refuse a host function named like a name of the emulation', () => {
    expect(() => buildGlCompute(compute('_phx_rec'), 'main')).toThrow(/not supported yet/);
  });
});

describe('a kernel function', () => {
  const proof = (source: string, ...names: string[]) => proveKernels(hosted(source, ...names))[0]!;

  it('with a host call in a loop header is not of the kernel shape', () => {
    const p = proof(
      `function hostN(): u32 { return 4; }
export function render(out: array<f32>) {
  for (let i: u32 = 0; i < hostN(); i++) { out[i] = 1.; }
}`,
      'hostN',
    );
    expect(p.shape).toMatchObject({ why: 'host' });
  });

  it('that reads a host global does not run on the GPU', () => {
    const m = hosted(`declare const ext_gain: uniform<f32>;
export function render(out: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = ext_gain; }
}`);
    const f = m.funcs.find((x) => x.kernel === true)!;
    expect(lowerKernel(f, m, proveKernels(m)[0]!)).toMatchObject({
      noGpu: expect.stringContaining('ext_gain'),
    });
  });
});

const bumps = (name: string, body: readonly Stmt[]): FuncDecl => ({
  name,
  params: [{ name: 'x', type: F }],
  ret: F,
  body: [...body, ret(num(1))],
});
const writer = bumps('bump', [{ s: 'assignOp', bop: '+', target: ref('g'), expr: num(1) }]);
const killer = bumps('kill', [
  {
    s: 'if',
    arms: [{ cond: less(ref('q'), num(0)), body: [{ s: 'discard' }] }],
  },
]);
const call = (f: FuncDecl): Expr => ({
  op: 'call',
  type: F,
  fn: f.name,
  args: [ref('q')],
  declRef: f,
});
const withState = (m: ModuleDecl): ModuleDecl => ({
  ...m,
  vars: [{ name: 'g', type: F, space: 'private' }],
});

describe('an arm with an effect and no host call, before a host call', () => {
  const cond = less(ref('q'), num(0));
  const arms: [string, FuncDecl, Expr][] = [
    [
      'select that writes',
      writer,
      { op: 'select', type: F, cond, ifTrue: call(writer), ifFalse: num(0) },
    ],
    [
      'select that discards',
      killer,
      { op: 'select', type: F, cond, ifTrue: num(0), ifFalse: call(killer) },
    ],
    [
      'match that discards',
      killer,
      {
        op: 'matchExpr',
        type: F,
        scrutinee: num(1, I),
        cases: [[1, call(killer)]],
        default: num(0),
      },
    ],
  ];

  it.each(arms)('is a branch: %s', (_name, helper, e) => {
    const m = withState(moduleOf([ret(add(e, host('hostA')))], ['hostA'], [helper]));
    both(m, (t) => {
      const body = t.slice(t.indexOf('hostA()') - 200);
      expect(body).toMatch(new RegExp(`(\\{|case 1[^\\n]*)\\n\\s*_hs\\d = ${helper.name}\\(`));
      expect(t.indexOf(`${helper.name}(q)`)).toBeLessThan(t.indexOf('hostA()'));
    });
  });

  it('is a branch: the right side of &&', () => {
    const b: Expr = {
      op: 'logical',
      type: B,
      lop: '&&',
      a: cond,
      b: less(call(writer), num(2)),
    };
    const m = withState(
      moduleOf([{ s: 'let', name: 'z', expr: b }, ret(host('hostA'))], ['hostA'], [writer]),
    );
    both(withState(moduleOf([ret(add(host('hostA'), num(0)))], ['hostA'])), (t) =>
      expect(t).toContain('hostA()'),
    );
    both(m, (t) => expect(t.indexOf('bump(q)')).toBeLessThan(t.indexOf('hostA()')));
    const inOne = withState(
      moduleOf(
        [
          ret({
            op: 'select',
            type: F,
            cond: b,
            ifTrue: num(1),
            ifFalse: host('hostA'),
          }),
        ],
        ['hostA'],
        [writer],
      ),
    );
    both(inOne, (t) => expect(t).toMatch(/if \([^\n]*\{\n\s*_hs\d = \(?bump\(q\)/));
  });
});

describe('a log beside a host call', () => {
  const HOSTS = `function hostA(v: f32): f32 { return v; }
function hostB(v: f32): f32 { return v; }
function hostLog(v: f32): f32 { console.log(v); return v; }`;

  it.each([
    ['before two host calls', 'hostLog(q) + hostA(q) * hostB(q)', ['hostLog', 'hostA', 'hostB']],
    ['between two host calls', 'hostA(q) + hostLog(q) * hostB(q)', ['hostA', 'hostLog', 'hostB']],
    [
      'in an arm, before a host call of that arm',
      'q > 1. ? hostLog(q) + hostA(q) * hostB(q) : 1.',
      ['hostLog', 'hostA', 'hostB'],
    ],
  ])('stays where it is written: %s', (_form, value, written) => {
    const m = hosted(
      `${HOSTS}
@fragment export function fs(q: location<0, f32>): location<0, f32> { return ${value}; }`,
      'hostA',
      'hostB',
    );
    const text = emitModule(m);
    expect(order(text.slice(text.indexOf('@fragment')))).toEqual(written);
  });
});

describe('a compound assignment to shared state', () => {
  const helper = bumps('bumpH', [
    { s: 'assignOp', bop: '+', target: ref('g'), expr: host('hostA') },
  ]);

  it('reads the old value before the call that writes it', () => {
    const m = withState(
      moduleOf(
        [{ s: 'assignOp', bop: '+', target: ref('g'), expr: call(helper) }, ret(ref('g'))],
        ['hostA'],
        [helper],
      ),
    );
    both(m, (t) => expect(t).toMatch(/(_hs\d) = g;\n\s*g = \(\1 \+ bumpH\(q\)\);/));
  });
});

describe('a later else-if condition that reads what a host call can write', () => {
  const gain: Expr = { op: 'externref', type: F, name: 'u_gain' };
  const reader: FuncDecl = {
    name: 'peek',
    params: [{ name: 'x', type: F }],
    ret: F,
    body: [ret(gain)],
  };
  const reads: [string, Expr, FuncDecl[]][] = [
    [
      'a match',
      {
        op: 'matchExpr',
        type: F,
        scrutinee: num(0, I),
        cases: [[0, gain]],
        default: num(2),
      },
      [],
    ],
    [
      'a helper in a match',
      {
        op: 'matchExpr',
        type: F,
        scrutinee: num(0, I),
        cases: [[0, call(reader)]],
        default: num(2),
      },
      [reader],
    ],
  ];

  it.each(reads)('is evaluated after the earlier condition: %s', (_name, e, helpers) => {
    const chain: Stmt = {
      s: 'if',
      arms: [
        { cond: host('hostB', [], B), body: [ret(num(1))] },
        { cond: less(e, ref('q')), body: [ret(num(2))] },
      ],
    };
    const m = moduleOf([chain, ret(num(3))], ['hostB'], helpers, { hostB: B });
    both(m, (t) => expect(t.indexOf('switch')).toBeGreaterThan(t.indexOf('hostB()')));
  });
});

describe('a raw statement in a function that reaches a host function', () => {
  it('is refused', () => {
    const m = moduleOf([{ s: 'raw', wgsl: '//', glsl: '//' }, ret(host('hostA'))], ['hostA']);
    for (const emit of [emitModule, (x: ModuleDecl) => emitGlslFragment(x, 'fragment')])
      expect(() => emit(m)).toThrow(/raw statement.*not supported yet/);
  });
});

describe('a host call that is the only effect of its statement', () => {
  const gain: Expr = { op: 'externref', type: F, name: 'u_gain' };
  const scaled: Expr = { op: 'binop', type: F, bop: '*', a: ref('q'), b: gain };
  const project = (e: Expr): ModuleDecl => moduleOf([ret(e)], ['hostA', 'hostP']);

  it('stays in place, with the reads of its arguments', () => {
    both(project(add(ref('q'), host('hostP', [scaled]))), (t) => {
      expect(t).toContain('(q + hostP((q * u_gain)))');
      expect(t).not.toContain('_hs');
    });
  });

  it('is bound when a sibling after it reads state', () => {
    both(project(add(host('hostP', [scaled]), gain)), (t) => expect(t).toMatch(/_hs\d = hostP\(/));
  });

  it('is not moved by the check of a constant expression', () => {
    const one = num(1);
    const m = moduleOf(
      [
        { s: 'call', expr: host('hostA') },
        { s: 'let', name: 'x', expr: add(host('hostP', [num(2)]), one) },
        ret(ref('x')),
      ],
      ['hostA', 'hostP'],
    );
    both(m, (t) => expect(order(t)).toEqual(['hostA', 'hostP']));
  });

  it('keeps its order where an override makes the value a pipeline value', () => {
    const gainOverride: Expr = { op: 'overrideref', type: F, name: 'gain' };
    const scaledByHost = host('hostP', [gainOverride]);
    const m = moduleOf(
      [
        { s: 'call', expr: host('hostA') },
        ret({ op: 'binop', type: F, bop: '/', a: num(2), b: scaledByHost }),
      ],
      ['hostA', 'hostP'],
    );
    both({ ...m, overrides: [{ name: 'gain', type: F, default: 2 }] }, (t) =>
      expect(order(t)).toEqual(['hostA', 'hostP']),
    );
  });

  it('is bound before the constructor of a struct in a fragment entry', () => {
    const pair: ShaderType = { kind: 'struct', name: 'Pair' };
    const made: Expr = {
      op: 'construct',
      type: pair,
      args: [host('hostP', [ref('q')]), num(1)],
    };
    const m = moduleOf(
      [
        { s: 'let', name: 'x', expr: made },
        ret({ op: 'member', type: F, base: ref('x', pair), field: 'a' }),
      ],
      ['hostP'],
    );
    const fields = [
      { name: 'a', type: F },
      { name: 'b', type: F },
    ];
    both({ ...m, structs: [{ name: 'Pair', fields }] }, (t) => {
      expect(t).toMatch(/_hs\d = hostP\(/);
      expect(t).not.toMatch(/Pair\(hostP/);
    });
  });
});
