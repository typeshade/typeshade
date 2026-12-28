// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { BinaryExpression, Node, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import { boolT, type ShaderType } from '../../../../core/ir/types.js';
import { TS_CODES, type TsCode } from '../../codes.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import { notOf } from '../../optional.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../../diagnostic.js';
import { madeByABody, madeSentence } from './made.js';
import {
  identityOf,
  mayHold,
  originNumbered,
  type Identity,
  type WrittenFunctions,
} from './members.js';
import { fixedNumbers, numberOfValue, tagOf, u32Literal } from './number-of.js';
import { comparedAs } from './origin.js';
import { unreadSide } from './unread.js';
import { thisClass } from './written-side.js';

const bool = (value: boolean): Expr => ({ op: 'lit', type: boolT, value });

const equals = (a: Expr, b: Expr): Expr => ({
  op: 'compare',
  type: boolT,
  cop: '==',
  a,
  b,
});

interface Side {
  readonly value: Expr;
  readonly one: Identity | undefined;
  readonly may: WrittenFunctions;
}

const structOf = (value: Expr): string => (value.type as { name: string }).name;

function sideOf(value: Expr, sourceFile: SourceFile): Side {
  const origin = comparedAs(value);
  if (origin === undefined)
    return { value, one: undefined, may: mayHold(sourceFile, structOf(value)) };
  const one = identityOf(sourceFile, origin);
  return { value, one, may: { ids: new Set([one]), unknown: false } };
}

function sharedMade(a: Side, b: Side, sourceFile: SourceFile): string | undefined {
  const unseen = (x: Side, y: Side): boolean =>
    x.may.unknown && (y.may.unknown || y.may.ids.size > 0);
  if (unseen(a, b) || unseen(b, a)) {
    return 'a function the compiler cannot tell apart, and it may be made by a body';
  }
  const id = [...a.may.ids]
    .filter((i) => b.may.ids.has(i))
    .sort((x, y) => x - y)
    .find((i) => madeByABody(originNumbered(sourceFile, i)));
  return id === undefined ? undefined : madeSentence(originNumbered(sourceFile, id));
}

const isInjective = (ids: readonly (Identity | undefined)[]): boolean =>
  !ids.includes(undefined) && new Set(ids).size === ids.length;

function sameOf(a: Side, b: Side, sourceFile: SourceFile, scope: LoweringScope): Expr | undefined {
  if (a.one !== undefined && b.one !== undefined) return bool(a.one === b.one);
  const disjoint =
    !a.may.unknown && !b.may.unknown && ![...a.may.ids].some((i) => b.may.ids.has(i));
  const values = [a, b].filter((s) => s.one === undefined);
  if (disjoint && values.every((s) => !scope.runsCode(s.value))) return bool(false);
  const [known, held] = a.one === undefined ? [b, a] : [a, b];
  if (known.one !== undefined) {
    const fixed = fixedNumbers(sourceFile, structOf(held.value));
    const tags = fixed.flatMap((id, tag) => (id === known.one ? [tag] : []));
    if (!fixed.includes(undefined) && tags.length === 1) {
      return equals(tagOf(held.value), u32Literal(tags[0]!));
    }
    const number = numberOfValue(held.value, sourceFile, scope);
    return number && equals(number, u32Literal(known.one));
  }
  if (
    structOf(a.value) === structOf(b.value) &&
    isInjective(fixedNumbers(sourceFile, structOf(a.value)))
  ) {
    return equals(tagOf(a.value), tagOf(b.value));
  }
  const left = numberOfValue(a.value, sourceFile, scope);
  const right = numberOfValue(b.value, sourceFile, scope);
  return left && right && equals(left, right);
}

const unsupported = (op: string, type: ShaderType, why: string, what = 'Comparing it'): string =>
  `Cannot ${op} ${authorTypeText(type)}: ${why}. ${what} is not supported yet (change 0221). ` +
  `Compare with a function declared at the top of the file.`;

export const differ = (same: Expr): Expr => (same.op === 'lit' ? bool(!same.value) : notOf(same));

export function sameFunction(
  node: BinaryExpression,
  left: Expr,
  right: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const op = node.operatorToken.getText(sourceFile);
  const refuse = (at: Node, text: string, code: TsCode): undefined => {
    diagnostics.push(makeDiagnostic(sourceFile, at, text, code));
    return undefined;
  };
  const constant = scope.moduleScopeKind() === 'constant';
  for (const [side, value] of [
    [node.left, left],
    [node.right, right],
  ] as const) {
    const unread = unreadSide(side, constant, thisClass(scope));
    if (unread === undefined) continue;
    if (unread.early !== undefined) {
      const text = `"${unread.early}" is read before its declaration. Declare it above this line.`;
      return refuse(unread.node, text, TS_CODES.UNKNOWN_NAME);
    }
    return refuse(node, unsupported(op, value.type, unread.why!), TS_CODES.UNKNOWN_TYPE);
  }
  const a = sideOf(left, sourceFile);
  const b = sideOf(right, sourceFile);
  const made =
    a.one !== undefined && b.one !== undefined && a.one !== b.one
      ? undefined
      : sharedMade(a, b, sourceFile);
  if (made !== undefined) {
    const type = a.one === undefined ? left.type : right.type;
    const why = `both sides may be ${made}`;
    const text = unsupported(op, type, why, 'Comparing two of those');
    return refuse(node, text, TS_CODES.UNKNOWN_TYPE);
  }
  return sameOf(a, b, sourceFile, scope);
}
