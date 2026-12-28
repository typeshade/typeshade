import { describe, expect, it } from 'bun:test';
import { emitModule } from '../../backends/wgsl.js';
import { compileModuleJs } from '../../cpu-codegen.js';
import { F64_DERIVATIVES } from '../../fp64/twins.js';
import { f64T, type Expr, type ModuleDecl, type ShaderType } from '../../ir/index.js';
import { mapChildren, mapStmtExpr } from '../../ir/visit.js';
import { fromWords, vec64 } from '../../testing/f64-forms/form.js';
import { determinismReport } from '../determinism.js';
import { fp64Lower } from '../fp64-lower.js';

const FLAVORS = ['float', 'integer'] as const;

const moduleOf = (type: ShaderType, value: (x: Expr) => Expr): ModuleDecl => ({
  consts: [],
  structs: [],
  bindings: [],
  vars: [{ name: 'gathered', type, space: 'workgroup' }],
  funcs: [
    {
      name: 'result',
      params: [{ name: 'x', type }],
      ret: type,
      body: [{ s: 'return', expr: value({ op: 'param', type, name: 'x' }) }],
    },
  ],
});

const givesItsArgument = (e: Expr): Expr => {
  const x = mapChildren(e, givesItsArgument);
  return x.op === 'call' && F64_DERIVATIVES.has(x.fn) ? x.args[0]! : x;
};
const onDeviceThatGivesItsArgument = (m: ModuleDecl): ModuleDecl => ({
  ...m,
  funcs: m.funcs.map((f) => ({ ...f, body: f.body.map((s) => mapStmtExpr(s, givesItsArgument)) })),
});

describe('a derivative of a double', () => {
  const difference = 1 + 2 ** -40;
  const lowWordFirst = [2 ** -40, 1];

  it.each([...F64_DERIVATIVES])('%s keeps both words of the difference', (name) => {
    const along = (x: Expr): Expr => ({ op: 'call', type: x.type, fn: name, args: [x] });
    const sum = name.startsWith('fwidth') ? 2 * difference : difference;
    for (const flavor of FLAVORS)
      for (const lanes of [1, 2, 3, 4] as const) {
        const type = lanes === 1 ? f64T : vec64(lanes);
        const lowered = fp64Lower(moduleOf(type, along), { flavor });
        const { fns } = compileModuleJs(onDeviceThatGivesItsArgument(lowered), {
          precision: 'f32',
        });
        const plane = (word: number): number[] => Array(lanes).fill(lowWordFirst[word]);
        const words = lanes === 1 ? lowWordFirst : { hi: plane(0), lo: plane(1) };
        expect(fromWords(type, fns['result']!(words as never))).toEqual(Array(lanes).fill(sum));
      }
  });

  it('is reported with no bound, as the derivative of an f32 is', () => {
    const report = determinismReport(
      moduleOf(f64T, (x) => ({ op: 'call', type: f64T, fn: 'dpdx', args: [x] })),
    );
    expect(report.map(({ op, elem, kind }) => [op, elem, kind])).toEqual([
      ['dpdx', 'f64', 'unbounded'],
    ]);
  });
});

describe('a load of workgroup memory', () => {
  it.each([
    [f64T, 'vec2<f32>'],
    [vec64(3), 'DF64Vec3'],
  ])('reads both words of a %o at once', (type, words) => {
    const load: Expr = {
      op: 'call',
      type,
      fn: 'workgroupUniformLoad',
      args: [{ op: 'varref', type, name: 'gathered' }],
    };
    const text = emitModule(fp64Lower(moduleOf(type, () => load)));
    expect(text).toContain(`var<workgroup> gathered: ${words};`);
    expect(text).toContain('return workgroupUniformLoad(&gathered);');
  });
});
