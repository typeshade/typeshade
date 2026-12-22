import { describe, it, expect } from 'bun:test';
import {
  module,
  f64T,
  f32T,
  i32T,
  u32T,
  vec3fT,
  vec3f64T,
  mat2f64T,
  type Expr,
  type ModuleDecl,
  type ShaderType,
  type Stmt,
} from '../ir/index.js';
import { compileModule } from '../oracle.js';
import type { Value } from '../testing/f64-forms/form.js';
import { emulatedRun } from '../testing/f64-forms/parity.js';
import { fp64Lower } from './fp64-lower.js';

const param = (name: string, type: ShaderType): Expr => ({ op: 'param', type, name });
const varref = (name: string, type: ShaderType): Expr => ({ op: 'varref', type, name });
const lit = (type: ShaderType, value: number): Expr => ({ op: 'lit', type, value });

const single = (
  params: readonly [string, ShaderType][],
  ret: ShaderType,
  body: readonly Stmt[],
): ModuleDecl =>
  module({
    funcs: [{ name: 'k', params: params.map(([name, type]) => ({ name, type })), ret, body }],
  });

const returning = (params: readonly [string, ShaderType][], expr: Expr): ModuleDecl =>
  single(params, expr.type, [{ s: 'return', expr }]);

const refuses = (m: ModuleDecl, text: RegExp): void => {
  expect(() => fp64Lower(m)).toThrow(text);
  expect(() => fp64Lower(m)).toThrow(/SD0041/);
};

describe('SD0041 refusals of an expression', () => {
  const M = mat2f64T;

  it('refuses any builtin over a matrix other than transpose and determinant', () => {
    refuses(
      returning([['a', M]], { op: 'call', type: M, fn: 'abs', args: [param('a', M)] }),
      /f64 op with an operand of mat2x2<f64>/,
    );
  });

  it('refuses an f64 operand next to an operand that is neither f64 nor f32', () => {
    refuses(
      returning(
        [
          ['a', f64T],
          ['i', i32T],
        ],
        { op: 'binop', type: f64T, bop: '+', a: param('a', f64T), b: param('i', i32T) },
      ),
      /f64 op with an operand of i32/,
    );
  });

  it('refuses a scalar conversion of a vec64', () => {
    for (const [fn, type] of [
      ['i32', i32T],
      ['u32', u32T],
      ['f32', f32T],
    ] as const)
      refuses(
        returning([['a', vec3f64T]], { op: 'call', type, fn, args: [param('a', vec3f64T)] }),
        new RegExp(`${fn}\\(\\) on vec3<f64> operands`),
      );
  });

  it('refuses a vector constructor with an f64 component', () => {
    refuses(
      returning([['a', f64T]], {
        op: 'construct',
        type: vec3fT,
        args: [param('a', f64T), lit(f32T, 1), lit(f32T, 2)],
      }),
      /vec3<f32> constructor with an f64 component/,
    );
  });

  it('refuses an f64 match scrutinee', () => {
    refuses(
      returning([['a', f64T]], {
        op: 'matchExpr',
        type: f32T,
        scrutinee: param('a', f64T),
        cases: [[0, lit(f32T, 1)]],
        default: lit(f32T, 2),
      }),
      /matchExpr scrutinee must be an integer scalar, got f64/,
    );
  });
});

describe('SD0041 refusals of a statement', () => {
  const declared = (type: ShaderType, rest: readonly Stmt[]): ModuleDecl =>
    single([['p', f64T]], f64T, [
      { s: 'var', name: 'v', type },
      ...rest,
      { s: 'return', expr: param('p', f64T) },
    ]);

  it('refuses to assign a scalar to a vec64', () => {
    refuses(
      declared(vec3f64T, [{ s: 'assign', target: varref('v', vec3f64T), expr: param('p', f64T) }]),
      /assign of f64 to a target of vec3<f64>/,
    );
  });

  it('refuses to assign a value that is neither f64 nor f32 to an f64', () => {
    refuses(
      declared(f64T, [{ s: 'assign', target: varref('v', f64T), expr: lit(i32T, 1) }]),
      /assign of i32 to a target of f64/,
    );
  });

  it('refuses a compound assignment of an integer to an f64', () => {
    refuses(
      declared(f64T, [{ s: 'assignOp', target: varref('v', f64T), bop: '+', expr: lit(i32T, 1) }]),
      /f64 op with an operand of i32/,
    );
  });
});

describe('a vector interpolant of f32 beside a vec64 mix', () => {
  it('does not compile', () => {
    const m = returning(
      [
        ['a', vec3f64T],
        ['t', vec3fT],
      ],
      {
        op: 'call',
        type: vec3f64T,
        fn: 'mix',
        args: [param('a', vec3f64T), param('a', vec3f64T), param('t', vec3fT)],
      },
    );
    expect(() => compileModule(fp64Lower(m))).toThrow(/SD00(20|41)/);
  });
});

const written = (name: string, type: ShaderType, second: ShaderType, bop: '%' | '+'): ModuleDecl =>
  module({
    funcs: [
      {
        name,
        params: [
          { name: 'a', type },
          { name: 'b', type: second },
        ],
        ret: type,
        body: [
          { s: 'var', name: 'v', type, init: param('a', type) },
          { s: 'assignOp', target: varref('v', type), bop, expr: param('b', second) },
          { s: 'return', expr: varref('v', type) },
        ],
      },
    ],
  });

describe.each(['float', 'integer'] as const)(
  'a compound assignment the %s flavour takes',
  (flavor) => {
    const run = (m: ModuleDecl, a: Value, b: Value): readonly number[] =>
      emulatedRun(m, flavor)(m.funcs[0]!.name, a, b);

    it('gives the remainder of each lane, and of a scalar, for %=', () => {
      expect(run(written('k', vec3f64T, vec3f64T, '%'), [17, -23, 1e10 + 3], [5, 7, 11])).toEqual([
        2,
        -2,
        (1e10 + 3) % 11,
      ]);
      expect(run(written('k', f64T, f64T, '%'), 1e10 + 3, 11)).toEqual([(1e10 + 3) % 11]);
    });

    it('adds a scalar to each lane of a vector for +=', () => {
      const m = written('k', vec3f64T, f64T, '+');
      expect(run(m, [1, 2, 1e8], 0.5 + 2 ** -30)).toEqual(
        [1, 2, 1e8].map((x) => x + (0.5 + 2 ** -30)),
      );
    });
  },
);
