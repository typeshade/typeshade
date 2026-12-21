// Implements: Rule 7.9, Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type {
  ConditionalExpression,
  Expression,
  Identifier,
  Node,
  SourceFile,
} from 'typescript/ast';
import { isConditionalExpression, isIdentifier } from 'typescript/ast/is';
import {
  createConditionalExpression,
  createIdentifier,
  createParenthesizedExpression,
} from 'typescript/ast/factory';
import type { Expr } from '../../../core/ir/nodes.js';
import { typeKey, u32T } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { containsCall } from '../expression-calls.js';
import { zeroOfInner } from '../optional/values.js';
import { optionalConditionSentence } from '../lower/optional-values.js';
import { functionValueSignature } from './registry.js';
import { slotLayoutOf } from './state.js';
import {
  argumentNames,
  at,
  callMade,
  isWritten,
  madeArrow,
  named,
  setBody,
  unparenthesized,
} from './made-arrow.js';
import type { HeldCallback } from './held-callback.js';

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
    return whenFalse === undefined ? undefined : { name, whenTrue, whenFalse };
  }
  const leaf = leafOf(u, path, r);
  return leaf === undefined ? undefined : r.leaves.push(leaf) - 1;
}

function leafCall(leaf: Leaf, names: readonly string[], parent: Node): Expression | undefined {
  return callMade(
    (made) => {
      if (leaf.held !== undefined) return named(leaf.held, leaf.node, made);
      if (!isWritten(leaf.node)) return named((leaf.node as Identifier).text, leaf.node, made);
      return at(createParenthesizedExpression(leaf.node), leaf.node, made);
    },
    names.slice(0, leaf.arity),
    leaf.node,
    parent,
  );
}

function bodyOf(
  tree: Tree,
  r: Reading,
  names: readonly string[],
  from: Node,
  parent: Node,
): Expression | undefined {
  if (typeof tree === 'number') return leafCall(r.leaves[tree]!, names, parent);
  const blank = (): Identifier => createIdentifier('_');
  const made = at(
    createConditionalExpression(blank(), undefined, blank(), undefined, blank()),
    from,
    parent,
  );
  const whenTrue = bodyOf(tree.whenTrue, r, names, from, made);
  const whenFalse = bodyOf(tree.whenFalse, r, names, from, made);
  if (whenTrue === undefined || whenFalse === undefined) return undefined;
  (made as { condition: Expression }).condition = named(tree.name, from, made);
  (made as { whenTrue: Expression }).whenTrue = whenTrue;
  (made as { whenFalse: Expression }).whenFalse = whenFalse;
  return made;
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
  const arrow = madeArrow(callback, [...names, ...r.boundNames]);
  const body = bodyOf(tree, r, names, callback, arrow);
  return body === undefined
    ? undefined
    : {
        arrow: setBody(arrow, body),
        parameterCount: count,
        bound: r.bound,
        diagnostics: r.diagnostics,
      };
}
