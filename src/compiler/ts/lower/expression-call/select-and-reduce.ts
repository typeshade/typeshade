import { peekingReads } from '../../abstract-const.js';
import type { CallExpression, SourceFile } from 'typescript/ast';
import { logicalTypeKey as typeKey } from '../../optional.js';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { boolT } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import { REMOVED_FOLDS } from '../../removed-names.js';
import { retargetArmsTogether } from '../beside-peer.js';
import { TS_CODES } from '../../codes.js';
import { markOrderedSelect } from '../../sequence/ordered-select.js';
import { pushDiag } from '../push-diag.js';
import { selectArmRefusal } from './select-arm-refusal.js';

export function lowerStructuredClone(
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
      `structuredClone expects 1 argument(s), got ${node.arguments.length}.`,
      TS_CODES.ARITY_MISMATCH,
    );
    return undefined;
  }
  const value = scope.lower.expression(node.arguments[0]!, sourceFile, scope, diagnostics);
  if (value === undefined) return undefined;
  const classes = new Set(
    scope
      .classOrigins()
      .filter((c) => c.spelling === 'class')
      .map((c) => c.decl.name),
  );
  const seen = new Set<string>();
  const classIn = (t: ShaderType): string | undefined => {
    if (t.kind === 'array') return classIn(t.elem);
    if (t.kind !== 'struct' || seen.has(t.name)) return undefined;
    seen.add(t.name);
    if (classes.has(t.name)) return t.name;
    for (const f of scope.structByName(t.name)?.fields ?? []) {
      const inner = classIn(f.type);
      if (inner !== undefined) return inner;
    }
    return undefined;
  };
  const cls = classIn(value.type);
  if (cls !== undefined) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `structuredClone gives back a plain object with no methods for an instance of the class ` +
        `"${cls}", which is not supported yet (change 0142, stage 3). To copy an instance, build ` +
        `one: new ${cls}(...), or a method of the class that returns a new one.`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  if (value.type.kind === 'array' && value.type.size === undefined) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `structuredClone of an array with no size needs storage for a copy of a length known only ` +
        `when the program runs, which is not supported yet (change 0142, stage 3).`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  return value;
}

export function lowerSelectCall(
  node: CallExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (node.arguments.length !== 3) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `select expects 3 argument(s), got ${node.arguments.length}. ` +
        "The order is WGSL's: select(falseValue, trueValue, cond).",
      TS_CODES.ARITY_MISMATCH,
    );
    return undefined;
  }
  const lowered: Expr[] = [];
  for (const arg of node.arguments) {
    const one = scope.lower.expression(arg, sourceFile, scope, diagnostics);
    if (!one) return undefined;
    lowered.push(one);
  }
  let [ifFalse, ifTrue] = lowered as [Expr, Expr];
  const cond = lowered[2]!;
  const perComponent = cond.type.kind === 'vec' && cond.type.elem === 'bool';
  if (typeKey(cond.type) !== 'bool' && !perComponent) {
    pushDiag(
      diagnostics,
      sourceFile,
      node.arguments[2]!,
      `select condition must be bool or a vector of bools, got ${authorTypeText(cond.type)}. ` +
        "The order is WGSL's: select(falseValue, trueValue, cond).",
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const nodes = { whenTrue: node.arguments[1]!, whenFalse: node.arguments[0]! };
  [ifTrue, ifFalse] = retargetArmsTogether(ifTrue, ifFalse, nodes, 'whenFalse');
  if (typeKey(ifTrue.type) !== typeKey(ifFalse.type)) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `select arm type mismatch: ${authorTypeText(ifFalse.type)} vs ${authorTypeText(ifTrue.type)}.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const refusal = selectArmRefusal(ifTrue.type, scope);
  if (refusal !== undefined) {
    pushDiag(diagnostics, sourceFile, node, refusal, TS_CODES.TYPE_MISMATCH);
    return undefined;
  }
  if (perComponent && cond.type.kind === 'vec') {
    if (ifTrue.type.kind === 'vec64' && ifTrue.type.n === cond.type.n) {
      const n = cond.type.n;
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `select with a ${authorTypeText(cond.type)} condition has no emulated-double form; got ` +
          `${authorTypeText(ifTrue.type)} arms. The fp64 pass picks a vector of doubles whole, by one ` +
          `bool — narrow the arms, select(vec${n}(a), vec${n}(b), m), or keep the doubles with ` +
          `min(a, b) or max(a, b) where the pick is a componentwise minimum or maximum.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    if (ifTrue.type.kind !== 'vec' || ifTrue.type.n !== cond.type.n) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `select with a ${authorTypeText(cond.type)} condition picks per component and needs ` +
          `${cond.type.n}-component arms; got ${authorTypeText(ifTrue.type)}.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
  }
  return markOrderedSelect({ op: 'select', type: ifTrue.type, cond, ifTrue, ifFalse });
}

export function lowerBoolReduce(
  name: 'any' | 'all',
  node: CallExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const operand = node.arguments[0]!;
  const peek = peekingReads(() => scope.lower.expression(operand, sourceFile, scope, []));
  if (!peek) return scope.lower.expression(operand, sourceFile, scope, diagnostics);
  if (peek.type.kind === 'scalar' && peek.type.scalar === 'bool') {
    return scope.lower.expression(operand, sourceFile, scope, diagnostics);
  }
  if (peek.type.kind !== 'vec' || peek.type.elem !== 'bool') {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `${name}(v) takes a bool or a vector of bools, which a comparison of two vectors gives ` +
        `(§27); got ${authorTypeText(peek.type)}.` +
        (peek.type.kind === 'array'
          ? ` For an array, ${name}(xs, p) was removed: write ${REMOVED_FOLDS[name]}.`
          : ''),
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const arg = scope.lower.expression(operand, sourceFile, scope, diagnostics);
  if (!arg) return undefined;
  return { op: 'call', type: boolT, fn: name, args: [arg] };
}
