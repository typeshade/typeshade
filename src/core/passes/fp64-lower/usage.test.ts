import { describe, expect, it } from 'bun:test';
import { f32T, f64T, vec2f64T, mat2f64T } from '../../ir/index.js';
import type { Expr, FuncDecl, ModuleDecl, ShaderType, Stmt } from '../../ir/index.js';
import { emitGlslModule } from '../../backends/glsl.js';
import { emitModule } from '../../backends/wgsl.js';
import { fp64Lower } from '../fp64-lower.js';
import { moduleUsesF64 } from './usage.js';

const double = (value: number): Expr => ({ op: 'lit', type: f64T, value });
const PRODUCT: Expr = {
  op: 'call',
  type: f32T,
  fn: 'f32',
  args: [{ op: 'binop', type: f64T, bop: '*', a: double(0.1), b: double(3) }],
};
const read = (op: 'constref' | 'varref', type: ShaderType = f32T): Expr => ({
  op,
  type,
  name: 'x',
});
const returns = (expr: Expr): Stmt[] => [{ s: 'return', expr }];
const fn = (extra: Partial<FuncDecl>): FuncDecl => ({
  name: 'k',
  params: [],
  ret: f32T,
  body: returns({ op: 'lit', type: f32T, value: 1 }),
  ...extra,
});
const moduleOf = (extra: Partial<ModuleDecl>): ModuleDecl => ({
  consts: [],
  structs: [],
  bindings: [],
  funcs: [fn({})],
  ...extra,
});
const constant = (type: ShaderType, valueExpr?: Expr): Partial<ModuleDecl> => ({
  consts: [
    { name: 'x', type, wgslValue: 0, cpuValue: 0, ...(valueExpr !== undefined && { valueExpr }) },
  ],
  funcs: [fn({ ret: type, body: returns(read('constref', type)) })],
});
const variable = (type: ShaderType, init?: Expr): Partial<ModuleDecl> => ({
  vars: [{ name: 'x', type, space: 'private', ...(init !== undefined && { init }) }],
  funcs: [fn({ ret: type, body: returns(read('varref', type)) })],
});

const PLACES: readonly (readonly [string, Partial<ModuleDecl>])[] = [
  ['the type of a constant', constant(f64T)],
  ['the value of an f32 constant', constant(f32T, PRODUCT)],
  ['the type of a variable', variable(f64T)],
  ['the value of an f32 variable', variable(f32T, PRODUCT)],
  ['a field', { structs: [{ name: 'S', fields: [{ name: 'a', type: vec2f64T }] }] }],
  [
    'a binding',
    { bindings: [{ group: 0, binding: 0, name: 'u', space: 'uniform', type: mat2f64T }] },
  ],
  ['a parameter', { funcs: [fn({ params: [{ name: 'p', type: f64T }] })] }],
  ['a result', { funcs: [fn({ ret: f64T, body: returns(double(1)) })] }],
  ['a statement', { funcs: [fn({ body: returns(PRODUCT) })] }],
];

describe('a module uses doubles wherever one is held', () => {
  it.each(PLACES)('%s', (_, extra) => {
    const m = moduleOf(extra);
    expect(moduleUsesF64(m)).toBe(true);
    for (const flavor of ['float', 'integer'] as const)
      expect(moduleUsesF64(fp64Lower(m, { flavor }))).toBe(false);
  });

  it('after it reads a node that many places share once', () => {
    let value: Expr = { op: 'lit', type: f32T, value: 1 };
    for (let i = 0; i < 40; i++) value = { op: 'binop', type: f32T, bop: '+', a: value, b: value };
    expect(moduleUsesF64(moduleOf(constant(f32T, value)))).toBe(false);
  });

  it('and nowhere else', () => {
    const m = moduleOf(constant(f32T, { op: 'lit', type: f32T, value: 1 }));
    expect(moduleUsesF64(m)).toBe(false);
    expect(fp64Lower(m)).toBe(m);
  });
});

describe('a value at module scope that computes with doubles', () => {
  it.each([
    ['constant', constant(f32T, PRODUCT)],
    ['variable', variable(f32T, PRODUCT)],
  ] as const)('is computed where a function reads it: a %s', (_, extra) => {
    const m = moduleOf({
      ...extra,
      funcs: extra.funcs!.map((f) => ({
        ...f,
        stage: 'fragment' as const,
        retAttr: '@location(0)',
      })),
    });
    for (const fp64Flavor of ['float', 'integer'] as const)
      for (const text of [
        emitModule(m, { fp64Flavor }),
        emitGlslModule(m, undefined, { fp64Flavor }),
      ]) {
        const initializers = text
          .split('\n')
          .filter((line) => /^(const|var|float)\b.* = /.test(line));
        expect(initializers.join('\n')).not.toContain('df64_');
        expect(text).toMatch(/df64_narrow\(df64_mul\(/);
      }
  });
});
