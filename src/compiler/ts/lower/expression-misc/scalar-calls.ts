import type { CallExpression, SourceFile } from 'typescript/ast';
import { logicalTypeKey as typeKey } from '../../optional.js';
import type { Expr } from '../../../../core/ir/nodes.js';
import { boolT, f32T, f64T, i32T, u32T } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import { resolveMathExpand } from '../../math-alias.js';
import { expandMath } from '../../math-expand.js';
import { argumentsBesideDouble } from '../../widen-to-double.js';
import { lowerRandomHash } from '../../random-hash.js';
import { lowerScalarCast } from '../../numeric.js';
import {
  abstractLiteralOf,
  noteCastRead,
  noteIntegerRead,
  readingsFrom,
  refuseTwoReadings,
  twoReadingsOf,
} from '../../abstract-const.js';
import { foldConstNumber } from '../../loop-bound/fold-const.js';
import { foldF64ModuleConst } from '../../module-const-f64.js';
import { pendingKindlessRefusal, readingsOf } from '../../lit-coerce.js';
import { settledWritten } from '../../settled-written.js';
import { convertedQuotientArg } from '../integer-quotient.js';
import { incongruentReadings } from '../../abstract-const/exact-product.js';
import { isFloatScalar, lowerBeside } from '../counter-reading.js';
import { pushDiag } from '../push-diag.js';
import { TS_CODES } from '../../codes.js';
import { eachExpr } from '../../../../core/ir/visit.js';
import { isKnownIntrinsic } from '../../../../core/intrinsics.js';
import { EFFECTFUL_INTRINSICS } from '../../../../core/passes/effects.js';

const NUMBER_KEYS: ReadonlySet<string> = new Set(['f32', 'f64', 'i32', 'u32']);

const SCALAR_ZERO: Readonly<Record<string, Expr | undefined>> = {
  f32: { op: 'lit', type: f32T, value: 0 },
  i32: { op: 'lit', type: i32T, value: 0 },
  u32: { op: 'lit', type: u32T, value: 0 },
  bool: { op: 'lit', type: boolT, value: false },
  f64: { op: 'lit', type: f64T, value: 0 },
};

const pastFloatRange = (literal: Expr): boolean =>
  literal.op === 'lit' && !Number.isFinite(Math.fround(Number(literal.value)));

export function lowerScalarCastCall(
  name: string,
  node: CallExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  refuses: (arg: Expr) => boolean = () => false,
  shown = `${name}()`,
): Expr | undefined {
  if (node.arguments.length === 0) {
    const zero = SCALAR_ZERO[name];
    if (zero) return zero;
  }
  if (node.arguments.length !== 1) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      SCALAR_ZERO[name]
        ? `${name}() expects 1 argument, or none for the zero value.`
        : `${name}() expects 1 argument.`,
      TS_CODES.ARITY_MISMATCH,
    );
    return undefined;
  }
  const wants = name === 'f64' ? f64T : undefined;
  let lowered = lowerBeside(node.arguments[0]!, wants, sourceFile, scope, diagnostics);
  if (!lowered || refuses(lowered)) return undefined;
  if (name === 'f32' || (name === 'f64' && !isFloatScalar(lowered.type))) {
    const arg = node.arguments[0]!;
    const readings = readingsOf(lowered, (n) => scope.resolveIr(n)) ?? twoReadingsOf(arg);
    if (readings !== undefined && pendingKindlessRefusal(lowered) === undefined) {
      refuseTwoReadings(sourceFile, diagnostics, {
        node: arg,
        operation: node,
        operator: shown,
        readings,
        target: false,
      });
      return undefined;
    }
  }
  if (name === 'i32' || name === 'u32') {
    const readings = incongruentReadings(readingsFrom(node.arguments[0]!));
    if (readings !== undefined) {
      refuseTwoReadings(sourceFile, diagnostics, {
        node: node.arguments[0]!,
        operation: node,
        operator: `${name}()`,
        readings: { ...readings, noEdit: true },
        target: false,
      });
      return undefined;
    }
    const read = convertedQuotientArg(lowered, node.arguments[0]!, sourceFile, name, scope);
    if (read.wrapped !== undefined) return read.wrapped;
    lowered = read.arg;
  }
  const written = abstractLiteralOf(lowered);
  const keeps =
    name === 'f32' || name === 'bool' || (name === 'f64' && written && pastFloatRange(written));
  const arg = keeps ? lowered : (written ?? lowered);
  if ((name === 'i32' || name === 'u32') && arg !== lowered) {
    noteIntegerRead(node.arguments[0]!, name);
  }
  if (arg !== lowered) noteCastRead(node.arguments[0]!, name);
  const out = lowerScalarCast(
    name,
    arg,
    (e) => (scope.f64ConstantType() ? foldF64ModuleConst(e, scope) : foldConstNumber(e, scope)),
    node.arguments[0]!,
    scope.f64ConstantType() !== undefined,
  );
  if (typeof out === 'string') {
    pushDiag(diagnostics, sourceFile, node, out, TS_CODES.TYPE_MISMATCH);
    return undefined;
  }
  return out;
}

function mayHaveEffect(e: Expr): boolean {
  let effect = false;
  eachExpr(e, (x) => {
    if (
      x.op === 'call' &&
      (x.declRef !== undefined || !isKnownIntrinsic(x.fn) || EFFECTFUL_INTRINSICS.has(x.fn))
    )
      effect = true;
  });
  return effect;
}

export function lowerExpandCall(
  name: string,
  node: CallExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  refuse: (args: readonly Expr[]) => boolean = () => false,
): Expr | undefined {
  if (name === 'fround') return lowerFroundCall(node, sourceFile, scope, diagnostics, refuse);
  const id = resolveMathExpand(name);
  if (!id) return undefined;
  const args: Expr[] = [];
  for (const arg of node.arguments) {
    const lowered = lowerBeside(arg, f32T, sourceFile, scope, diagnostics);
    if (!lowered) return undefined;
    args.push(lowered);
  }
  if (refuse(args)) return undefined;
  const doubles = argumentsBesideDouble(args, node.arguments);
  if (doubles !== undefined) args.splice(0, args.length, ...doubles);
  if (id === 'cbrt' && args.length === 1 && typeKey(args[0]!.type) === 'f32') {
    const x = settledWritten(args[0]!) ?? args[0]!;
    args[0] = x;
    if (mayHaveEffect(x)) {
      const param: Expr = { op: 'param', type: f32T, name: 'x' };
      const body = expandMath('cbrt', [param]) as Expr;
      const built = scope.buildFunction('math|cbrt', 'cbrt', 'Math.cbrt', [], (name) => ({
        name,
        params: [{ name: 'x', type: f32T }],
        ret: f32T,
        body: [{ s: 'return', expr: body }],
      }));
      if (built !== undefined) {
        return { op: 'call', type: f32T, fn: built.name, args: [x], declRef: built };
      }
    }
  }
  const out = expandMath(id, args);
  if (typeof out === 'string') {
    pushDiag(diagnostics, sourceFile, node, out, TS_CODES.TYPE_MISMATCH);
    return undefined;
  }
  return out;
}

function lowerFroundCall(
  node: CallExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  refuse: (args: readonly Expr[]) => boolean,
): Expr | undefined {
  if (node.arguments.length !== 1) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `Math.fround expects 1 argument(s), got ${node.arguments.length}.`,
      TS_CODES.ARITY_MISMATCH,
    );
    return undefined;
  }
  const cast = lowerScalarCastCall(
    'f32',
    node,
    sourceFile,
    scope,
    diagnostics,
    (arg) => {
      if (refuse([arg])) return true;
      if (NUMBER_KEYS.has(typeKey(arg.type))) return false;
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        'Math.fround takes a number.',
        TS_CODES.TYPE_MISMATCH,
      );
      return true;
    },
    'Math.fround()',
  );
  return cast?.op === 'lit' ? { op: 'call', type: f32T, fn: 'f32', args: [cast] } : cast;
}

export function lowerRandomCall(
  node: CallExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (node.arguments.length !== 1) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      'random(seed) needs one seed (f32 | vec2 | vec3).',
      TS_CODES.ARITY_MISMATCH,
    );
    return undefined;
  }
  const seed = lowerBeside(node.arguments[0]!, f32T, sourceFile, scope, diagnostics);
  if (!seed) return undefined;
  const hashed = lowerRandomHash(seed);
  if (!hashed) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `random(seed) seed must be f32, vec2, or vec3; got ${authorTypeText(seed.type)}.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  return hashed;
}
