import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../cpu-codegen.js';
import type { CpuValue } from '../cpu-runtime.js';
import type { Expr, FuncDecl, ModuleDecl, ShaderType, Stmt } from '../ir/index.js';
import { compileModule } from '../oracle.js';

const U32: ShaderType = { kind: 'scalar', scalar: 'u32' };
const I32: ShaderType = { kind: 'scalar', scalar: 'i32' };
const F32: ShaderType = { kind: 'scalar', scalar: 'f32' };
const BOOL: ShaderType = { kind: 'scalar', scalar: 'bool' };
const LIST: ShaderType = { kind: 'array', elem: F32 };
const FOUR: ShaderType = { kind: 'array', elem: F32, size: 4 };
const VEC2: ShaderType = { kind: 'vec', n: 2, elem: 'f32' };

const lit = (value: number, type = F32): Expr => ({ op: 'lit', type, value });
const name = (n: string, type: ShaderType): Expr => ({ op: 'varref', type, name: n });
const at = (base: Expr, idx: Expr): Expr => ({ op: 'index', type: F32, base, idx });
const call = (fn: string, args: Expr[], type: ShaderType): Expr => ({ op: 'call', fn, args, type });
const built = (type: ShaderType, values: readonly number[]): Expr => ({
  op: 'construct',
  type,
  args: values.map((x) => lit(x)),
});
const set = (target: Expr, expr: Expr): Stmt => ({ s: 'assign', target, expr });
const compare = (cop: '<' | '>', a: Expr, b: Expr): Expr => ({
  op: 'compare',
  type: BOOL,
  cop,
  a,
  b,
});
const J = name('j', U32);
const loopTo = (bound: Expr, body: Stmt[]): Stmt => ({
  s: 'for',
  init: { s: 'var', name: 'j', type: U32, init: lit(0, U32) },
  cond: compare('<', J, bound),
  update: set(J, { op: 'binop', type: U32, bop: '+', a: J, b: lit(1, U32) }),
  body,
});
const moduleOf = (funcs: FuncDecl[], vars: ModuleDecl['vars'] = []): ModuleDecl => ({
  consts: [],
  structs: [],
  bindings: [],
  ...(vars === undefined ? {} : { vars }),
  funcs,
});

type Outcome = { readonly value: CpuValue; readonly args: readonly CpuValue[] };

function onBoth(m: ModuleDecl, args: () => CpuValue[]): Outcome {
  const [oracle, generated] = [compileModule, compileModuleJs].map((make): Outcome => {
    const given = args();
    return { value: make(m).fns['f']!(...given), args: given };
  });
  expect(generated!).toEqual(oracle!);
  return oracle!;
}

describe('the generated code tests an index that only looks in range', () => {
  it('reads a module variable, not a later local of its name, as the bound', () => {
    const xs = name('xs', LIST);
    const length = call('arrayLength', [xs], U32);
    const f: FuncDecl = {
      name: 'f',
      params: [{ name: 'xs', type: LIST }],
      ret: F32,
      body: [
        loopTo(name('n', U32), [set(at(xs, J), lit(9))]),
        {
          s: 'if',
          arms: [
            {
              cond: compare('>', length, lit(1, U32)),
              body: [{ s: 'let', name: 'n', expr: length }],
            },
          ],
        },
        { s: 'return', expr: lit(1) },
      ],
    };
    const m = moduleOf([f], [{ name: 'n', type: U32, space: 'private', init: lit(5, U32) }]);
    const args = (): CpuValue[] => [[1, 2]];
    onBoth(m, args);
    const list = [1, 2];
    compileModuleJs(m).fns['f']!(list);
    expect(list).toHaveLength(2);
  });

  it('takes a cast of -1 for the large bound that it is', () => {
    const a = name('a', FOUR);
    const past: Stmt = {
      s: 'if',
      arms: [{ cond: compare('>', J, lit(6, U32)), body: [{ s: 'break' }] }],
    };
    const f: FuncDecl = {
      name: 'f',
      params: [{ name: 'q', type: F32 }],
      ret: FOUR,
      body: [
        { s: 'var', name: 'a', type: FOUR, init: built(FOUR, [1, 2, 3, 4]) },
        loopTo(call('u32', [lit(-1, I32)], U32), [past, set(at(a, J), lit(9))]),
        { s: 'return', expr: a },
      ],
    };
    expect(onBoth(moduleOf([f]), () => [1]).value).toEqual([9, 9, 9, 9]);
  });

  it('reads the vector as it was before its index changed it', () => {
    const v = name('v', VEC2);
    const bump: FuncDecl = {
      name: 'bump',
      params: [{ name: 'q', type: VEC2, mode: 'inout' }],
      ret: I32,
      body: [set(name('q', VEC2), built(VEC2, [50, 60])), { s: 'return', expr: lit(1, I32) }],
    };
    const f: FuncDecl = {
      name: 'f',
      params: [{ name: 'k', type: I32 }],
      ret: F32,
      body: [
        { s: 'var', name: 'v', type: VEC2, init: built(VEC2, [1, 2]) },
        { s: 'return', expr: at(v, call('bump', [v], I32)) },
      ],
    };
    expect(onBoth(moduleOf([bump, f]), () => [1]).value).toBe(2);
  });

  it('keeps a short list that a callee puts in the place of a built one', () => {
    const a = name('a', FOUR);
    const swap: FuncDecl = {
      name: 'swap',
      params: [
        { name: 'q', type: FOUR, mode: 'inout' },
        { name: 'p', type: FOUR },
      ],
      ret: F32,
      body: [set(name('q', FOUR), name('p', FOUR)), { s: 'return', expr: lit(1) }],
    };
    const f: FuncDecl = {
      name: 'f',
      params: [{ name: 'p', type: FOUR }],
      ret: FOUR,
      body: [
        { s: 'var', name: 'a', type: FOUR, init: built(FOUR, [1, 2, 3, 4]) },
        { s: 'call', expr: call('swap', [a, name('p', FOUR)], F32) },
        loopTo(lit(4, U32), [set(at(a, J), lit(9))]),
        { s: 'return', expr: a },
      ],
    };
    expect(onBoth(moduleOf([swap, f]), () => [[5, 6]]).value).toEqual([9, 9]);
  });

  it.each([
    ['declared', [{ s: 'var', name: 'a', type: FOUR, init: name('p', FOUR) }]],
    [
      'assigned',
      [
        { s: 'var', name: 'a', type: FOUR, init: built(FOUR, [1, 2, 3, 4]) },
        set(name('a', FOUR), name('p', FOUR)),
      ],
    ],
  ] satisfies [string, Stmt[]][])('keeps a short list that a local is %s with', (_, setup) => {
    const a = name('a', FOUR);
    const f: FuncDecl = {
      name: 'f',
      params: [{ name: 'p', type: FOUR }],
      ret: FOUR,
      body: [...setup, loopTo(lit(4, U32), [set(at(a, J), lit(9))]), { s: 'return', expr: a }],
    };
    expect(onBoth(moduleOf([f]), () => [[5, 6]]).value).toEqual([9, 9]);
  });
});
