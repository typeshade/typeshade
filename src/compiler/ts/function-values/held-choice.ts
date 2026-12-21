// Implements: Rule 7.9, Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type {
  ArrowFunction,
  ConditionalExpression,
  Expression,
  FunctionExpression,
  Identifier,
  Node,
  SourceFile,
} from 'typescript/ast';
import { isConditionalExpression, isIdentifier } from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import { typeKey, u32T, type ShaderType } from '../../../core/ir/types.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { containsCall } from '../expression-calls.js';
import { zeroOfInner } from '../optional/values.js';
import { optionalConditionSentence } from '../lower/optional-values.js';
import { lowerUserCall } from '../lower/expression-misc.js';
import { liftWritten } from '../lower/function-args.js';
import { captureArguments } from '../lower/local-functions/captures.js';
import { mapTsTypeToShaderType } from '../type-map.js';
import { functionValueSignature } from './registry.js';
import { slotLayoutOf } from './state.js';
import { lowerHeldCall } from './value.js';
import { argumentNames, isWritten, unparenthesized, type MadeBody } from './made-function.js';
import type { HeldCallback } from './held-callback.js';
import { retargetIntLit } from '../lit-coerce.js';
import { logicalTypeKey } from '../optional.js';
import { refuseLiteralPastPeer } from '../lower/refuse-numeric-mismatch.js';
import { selectArmRefusal } from '../lower/expression-call/select-arm-refusal.js';

export function choosesAWrittenFunction(callback: Expression): boolean {
  const x = unparenthesized(callback);
  return (
    isConditionalExpression(x) &&
    [x.whenTrue, x.whenFalse].some((arm) => {
      const a = unparenthesized(arm);
      return isWritten(a) || choosesAWrittenFunction(a);
    })
  );
}

interface Leaf {
  readonly node: Expression;
  readonly arity: number;
  readonly held?: string;
}

interface Fork {
  readonly node: ConditionalExpression;
  readonly name: string;
  readonly whenTrue: Tree;
  readonly whenFalse: Tree;
}

type Tree = number | Fork;

type Path = readonly { readonly condition: Expr; readonly arm: boolean }[];

interface Reading {
  readonly leaves: Leaf[];
  readonly bound: Expr[];
  readonly boundNames: string[];
  readonly sourceFile: SourceFile;
  readonly scope: LoweringScope;
  readonly diagnostics: TsCompilerDiagnostic[];
}

function zeroOf(type: Expr['type'], r: Reading): Expr {
  if (typeKey(type) === 'bool') return { op: 'lit', type, value: false };
  const slots = slotLayoutOf(r.sourceFile, (type as { name: string }).name).slots;
  return {
    op: 'construct',
    type,
    args: [
      { op: 'lit', type: u32T, value: 0 },
      ...slots.map((slot) => zeroOfInner(slot, (n) => r.scope.structByName(n))),
    ],
  };
}

function bind(prefix: string, value: Expr, path: Path, r: Reading): string {
  const zero = containsCall(value) ? zeroOf(value.type, r) : undefined;
  r.bound.push(
    zero === undefined
      ? value
      : path.reduceRight<Expr>(
          (inner, { condition, arm }) => ({
            op: 'select',
            type: value.type,
            cond: condition,
            ifTrue: arm ? inner : zero,
            ifFalse: arm ? zero : inner,
          }),
          value,
        ),
  );
  const name = `${prefix}_${String(r.bound.length - 1)}`;
  r.boundNames.push(name);
  return name;
}

function leafOf(x: Expression, path: Path, r: Reading): Leaf | undefined {
  if (isWritten(x)) return { node: x, arity: x.parameters.length };
  const callee = isIdentifier(x) ? r.scope.resolveCallee(x.text) : undefined;
  if (callee !== undefined) {
    return { node: x, arity: callee.params.length - r.scope.capturesOf(callee.name).length };
  }
  const value = r.scope.lower.expression(x, r.sourceFile, r.scope, r.diagnostics);
  const signature = functionValueSignature(value?.type);
  if (value === undefined || signature === undefined) return undefined;
  return { node: x, arity: signature.params.length, held: bind('callback_held', value, path, r) };
}

function conditionOf(x: ConditionalExpression, r: Reading): Expr | undefined {
  const optional = optionalConditionSentence(x.condition, r.scope, r.sourceFile);
  const condition =
    optional === undefined
      ? r.scope.lower.expression(x.condition, r.sourceFile, r.scope, r.diagnostics)
      : undefined;
  if (condition !== undefined && typeKey(condition.type) === 'bool') return condition;
  if (optional !== undefined || condition !== undefined) {
    r.diagnostics.push(
      makeDiagnostic(
        r.sourceFile,
        x.condition,
        optional ?? 'Ternary condition must be bool.',
        TS_CODES.TYPE_MISMATCH,
      ),
    );
  }
  return undefined;
}

function treeOf(x: Expression, path: Path, r: Reading): Tree | undefined {
  const u = unparenthesized(x);
  if (isConditionalExpression(u) && choosesAWrittenFunction(u)) {
    const condition = conditionOf(u, r);
    if (condition === undefined) return undefined;
    const name = bind('callback_choice', condition, path, r);
    const whenTrue = treeOf(u.whenTrue, [...path, { condition, arm: true }], r);
    if (whenTrue === undefined) return undefined;
    const whenFalse = treeOf(u.whenFalse, [...path, { condition, arm: false }], r);
    return whenFalse === undefined ? undefined : { node: u, name, whenTrue, whenFalse };
  }
  const leaf = leafOf(u, path, r);
  return leaf === undefined ? undefined : r.leaves.push(leaf) - 1;
}

function writtenLeafValue(
  written: ArrowFunction | FunctionExpression,
  args: readonly Expr[],
  body: MadeBody,
): Expr | undefined {
  const { scope, sourceFile, diagnostics } = body;
  const params: ShaderType[] = [];
  for (const [i, p] of written.parameters.entries()) {
    const type =
      p.type !== undefined ? mapTsTypeToShaderType(p.type, sourceFile, diagnostics) : args[i]?.type;
    if (type === undefined) return undefined;
    params.push(type);
  }
  const text = `(${params.map(authorTypeText).join(', ')}) => …`;
  const shape = { params, ret: undefined, text };
  const decl = liftWritten(written, shape, 'function', scope, sourceFile, diagnostics);
  if (decl === undefined || !scope.calleeReady(decl, written, sourceFile, diagnostics)) {
    return undefined;
  }
  const shown = 'the function called where it is written';
  const leading = captureArguments(decl, shown, written, sourceFile, scope, diagnostics);
  if (leading === undefined) return undefined;
  return lowerUserCall(written, decl, sourceFile, scope, diagnostics, {
    shown,
    ...(leading.length > 0 ? { leading } : {}),
    lowered: args,
    written: args.map(() => written),
  });
}

function leafValue(leaf: Leaf, names: readonly string[], body: MadeBody): Expr | undefined {
  const { scope, sourceFile, diagnostics } = body;
  const args = names.slice(0, leaf.arity).map(body.param);
  if (leaf.held !== undefined) {
    return lowerHeldCall(leaf.node, body.param(leaf.held), sourceFile, scope, diagnostics, args);
  }
  if (isWritten(leaf.node)) return writtenLeafValue(leaf.node, args, body);
  const name = (leaf.node as Identifier).text;
  const decl = scope.resolveCallee(name);
  if (decl === undefined) return undefined;
  const leading = captureArguments(decl, name, leaf.node, sourceFile, scope, diagnostics);
  if (leading === undefined) return undefined;
  return lowerUserCall(leaf.node, decl, sourceFile, scope, diagnostics, {
    leading,
    shown: name,
    lowered: args,
    written: args.map(() => leaf.node),
  });
}

function valueOf(
  tree: Tree,
  leaves: readonly Leaf[],
  names: readonly string[],
  body: MadeBody,
): Expr | undefined {
  if (typeof tree === 'number') return leafValue(leaves[tree]!, names, body);
  const { scope, sourceFile, diagnostics } = body;
  const { node } = tree;
  const trueValue = valueOf(tree.whenTrue, leaves, names, body);
  const falseValue = valueOf(tree.whenFalse, leaves, names, body);
  if (trueValue === undefined || falseValue === undefined) return undefined;
  const ifTrue = retargetIntLit(trueValue, node.whenTrue, falseValue.type);
  const ifFalse = retargetIntLit(falseValue, node.whenFalse, ifTrue.type);
  const agree = logicalTypeKey(ifTrue.type) === logicalTypeKey(ifFalse.type);
  if (
    !agree &&
    refuseLiteralPastPeer(ifTrue, node.whenTrue, ifFalse, node.whenFalse, sourceFile, diagnostics)
  )
    return undefined;
  const refusal = agree
    ? selectArmRefusal(ifTrue.type, scope, 'A ternary')
    : `Ternary arm type mismatch: ${authorTypeText(ifTrue.type)} vs ${authorTypeText(ifFalse.type)}.`;
  if (refusal !== undefined) {
    diagnostics.push(makeDiagnostic(sourceFile, node, refusal, TS_CODES.TYPE_MISMATCH));
    return undefined;
  }
  return { op: 'select', type: ifTrue.type, cond: body.param(tree.name), ifTrue, ifFalse };
}

export function tooManyParameters(
  at: Node,
  takes: number,
  most: number,
  label: string,
  sourceFile: SourceFile,
): HeldCallback {
  return {
    refused: [
      makeDiagnostic(
        sourceFile,
        at,
        `${label} hands its function at most ${String(most)} arguments, and this function ` +
          `takes ${String(takes)}.`,
        TS_CODES.ARITY_MISMATCH,
      ),
    ],
  };
}

export function choiceCallback(
  callback: Expression,
  most: number,
  label: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
): HeldCallback | undefined {
  const r: Reading = { leaves: [], bound: [], boundNames: [], sourceFile, scope, diagnostics: [] };
  const tree = treeOf(callback, [], r);
  if (tree === undefined) {
    return r.diagnostics.length > 0 ? { refused: r.diagnostics } : undefined;
  }
  const count = Math.max(...r.leaves.map((l) => l.arity));
  const over = r.leaves.find((l) => l.arity > most);
  if (over !== undefined) return tooManyParameters(over.node, over.arity, most, label, sourceFile);
  const names = argumentNames(count);
  const leaves = r.leaves;
  return {
    made: {
      kind: 'made-function',
      site: callback,
      parameters: [...names, ...r.boundNames],
      reads: leaves.filter((l) => l.held === undefined).map((l) => l.node),
      value: (body) => valueOf(tree, leaves, names, body),
    },
    parameterCount: count,
    bound: r.bound,
    diagnostics: r.diagnostics,
  };
}
