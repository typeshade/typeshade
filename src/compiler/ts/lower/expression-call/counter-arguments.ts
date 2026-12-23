import type { CallExpression, Expression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import { f32T, f64T, isF64, isVec, isVec64 } from '../../../../core/ir/types.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { literalPeerType } from '../../numeric.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import type { VecCtorElem } from '../constructors.js';
import { lowerBeside, readsCounter, readsCounterAs } from '../counter-reading.js';
import { mayBeInteger } from '../expression/beside-counter.js';
import { mathTakesElem, mathTakesScalarAt } from '../math-args.js';
import { refuseOptionalUse } from '../optional-values.js';
import { TYPE_ARG_ELEM } from './call-spellings.js';
import { FIXED_LITERAL_KINDS } from './intrinsic-literals.js';

type Lowered = readonly (Expr | undefined)[];

export type CounterPlace = (index: number, args: Lowered) => ShaderType | undefined;

export function componentPlace(
  ctor: { readonly elem: VecCtorElem },
  node: CallExpression,
  sourceFile: SourceFile,
): CounterPlace {
  const written = node.typeArguments?.[0]?.getText(sourceFile);
  const elem = (written === undefined ? undefined : TYPE_ARG_ELEM[written]) ?? ctor.elem;
  const place = elem === 'f32' ? f32T : elem === 'f64' ? f64T : undefined;
  return () => place;
}

const elementOf = (type: ShaderType): ShaderType => (isVec64(type) ? f64T : literalPeerType(type));

const widthOf = (type: ShaderType): number => (isVec(type) || isVec64(type) ? type.n : 1);

export function mathPlace(fn: string, node: CallExpression): CounterPlace {
  if (fn === 'quantizeToF16') return () => f32T;
  const fixed = FIXED_LITERAL_KINDS[fn] ?? {};
  return (index, args) => {
    if (fixed[index] !== undefined) return undefined;
    const typed = args.filter(
      (arg, i): arg is Expr =>
        arg !== undefined && fixed[i] === undefined && !mayBeInteger(arg, node.arguments[i]!),
    );
    const width = Math.max(1, ...typed.map((arg) => widthOf(arg.type)));
    if (!mathTakesScalarAt(fn, index, width)) return undefined;
    const elements = typed.map((arg) => elementOf(arg.type));
    if (elements.some((e) => !isF64(e) && typeKey(e) !== 'f32')) return undefined;
    if (elements.length === 0 && mathTakesElem(fn, 'i32')) return undefined;
    return elements.some(isF64) && !(fn === 'mix' && index === 2) ? f64T : f32T;
  };
}

export function readsCounterAsFloat(
  args: readonly Expr[],
  node: CallExpression,
  scope: LoweringScope,
): boolean {
  return node.arguments.some((arg, i) => readsCounterAs(args[i]?.type, arg, scope));
}

export function lowerArguments(
  node: CallExpression,
  place: CounterPlace | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr[] | undefined {
  const waits = (arg: Expression): boolean =>
    place !== undefined && readsCounter(arg, scope) !== undefined;
  const args: (Expr | undefined)[] = [];
  for (const arg of node.arguments) {
    const lowered = waits(arg)
      ? undefined
      : scope.lower.expression(arg, sourceFile, scope, diagnostics);
    if (!waits(arg)) {
      if (!lowered || refuseOptionalUse(lowered, arg, sourceFile, diagnostics)) return undefined;
    }
    args.push(lowered);
  }
  const all: Expr[] = [];
  for (const [i, arg] of node.arguments.entries()) {
    const lowered = args[i] ?? lowerBeside(arg, place?.(i, args), sourceFile, scope, diagnostics);
    if (!lowered) return undefined;
    all.push(lowered);
  }
  return all;
}
