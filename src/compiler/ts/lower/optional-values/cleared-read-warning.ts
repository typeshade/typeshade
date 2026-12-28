import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isAsExpression,
  isBinaryExpression,
  isCallExpression,
  isElementAccessExpression,
  isIdentifier,
  isNewExpression,
  isNonNullExpression,
  isParenthesizedExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isSatisfiesExpression,
  isShorthandPropertyAssignment,
} from 'typescript/ast/is';
import type { Expr, FuncDecl } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { TS_CODES } from '../../codes.js';
import { authorTypeText } from '../../context.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../../diagnostic.js';
import { isOwn } from '../../lost-writes/taken-names.js';
import { clearingOf, narrowingAt, type Clearing } from '../../narrowing.js';
import { isListTarget } from '../../narrowing/list-targets.js';
import { absentRemedyValue, isOptional, optionalInner, presenceTest } from '../../optional.js';
import { spanOf } from '../../span.js';
import { writtenLine, writtenText } from '../../written-context.js';
import { asksOf } from './asks.js';
import { anOf } from './sentences.js';
import { readsWithNoFlag, type OptionalPlace } from './taken-alone.js';

const LONGEST_QUOTE = 40;

function clearingPlace(by: Node, sourceFile: SourceFile): string {
  const named = (kind: string, node: Node, of = ''): string => {
    const text = writtenText(node);
    if (text.length <= LONGEST_QUOTE && !text.includes('\n')) return `${kind}${of} "${text}"`;
    return `${kind} on line ${String(writtenLine(spanOf(sourceFile, by)) + 1)}`;
  };
  if (isCallExpression(by)) return named('the call', by.expression, ' of');
  if (isNewExpression(by)) return named('the constructor', by.expression, ' of');
  return named(isIdentifier(by) ? 'the accessor' : 'the write', by);
}

const capital = (s: string): string => s[0]!.toUpperCase() + s.slice(1);

const isStep = (n: Node): boolean =>
  (isPrefixUnaryExpression(n) || isPostfixUnaryExpression(n)) &&
  (n.operator === SyntaxKind.PlusPlusToken || n.operator === SyntaxKind.MinusMinusToken);

function isWrittenOrCalledInto(place: Node): boolean {
  let at = place;
  let isInside = false;
  while (
    isParenthesizedExpression(at.parent) ||
    ((isPropertyAccessExpression(at.parent) || isElementAccessExpression(at.parent)) &&
      at.parent.expression === at)
  ) {
    at = at.parent;
    isInside ||= !isParenthesizedExpression(at);
  }
  const up = at.parent;
  if (!isInside) return false;
  if (isCallExpression(up)) return up.expression === at;
  if (!isBinaryExpression(up)) return isStep(up);
  const op = up.operatorToken.kind;
  return up.left === at && op >= SyntaxKind.FirstAssignment && op <= SyntaxKind.LastAssignment;
}

const isTransparent = (n: Node): n is Expression =>
  isParenthesizedExpression(n) ||
  isNonNullExpression(n) ||
  isAsExpression(n) ||
  isSatisfiesExpression(n);

function chainFrom(place: OptionalPlace): Expression | undefined {
  let at: Expression = place;
  let chain: Expression | undefined;
  for (;;) {
    const up = at.parent;
    if (isTransparent(up)) at = up;
    else if (
      (isPropertyAccessExpression(up) || isElementAccessExpression(up)) &&
      up.expression === at &&
      (chain !== undefined || up.questionDotToken !== undefined)
    )
      chain = at = up;
    else return chain;
  }
}

function takesAValueInstead(place: OptionalPlace, type: ShaderType, isCopied: boolean): boolean {
  if (type.kind === 'struct' || isWrittenOrCalledInto(place)) return false;
  if (isShorthandPropertyAssignment(place.parent)) return false;
  const asks = asksOf(place);
  if (asks === 'asked') return false;
  return asks === 'no' || !(isCopied || isArrayLiteralExpression(place.parent));
}

function sentence(
  place: OptionalPlace,
  read: Expr,
  { by, isCopied }: Clearing,
  sourceFile: SourceFile,
): string | undefined {
  const holder = read.op === 'member' && !isOptional(read.type) ? read.base : read;
  const type = optionalInner(holder.type);
  if (type === undefined) return undefined;
  const name = writtenText(place);
  const cause = clearingPlace(by, sourceFile);
  const chain = chainFrom(place);
  const test = chain === undefined ? presenceTest(name, holder.type) : `${name} != null`;
  const value =
    chain === undefined && takesAValueInstead(place, type, isCopied)
      ? `, or give the absent case a value, "(${name} ?? ${absentRemedyValue(type, authorTypeText)})"`
      : '';
  return (
    (isCopied
      ? `"${name}" copies a value that ${cause} may have cleared`
      : `${capital(cause)} may have cleared the value that "${name}" holds`) +
    `, and this read takes ${chain === undefined ? 'it' : `"${writtenText(chain)}"`} as ${anOf(authorTypeText(type))} with no test. ` +
    `Test it before this read, "if (${test})"${value}.`
  );
}

export function warnClearedReads(
  funcs: readonly FuncDecl[],
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  if (diagnostics.some((d) => d.category === 'error')) return;
  const warned = new Map<Clearing['of'], Set<Node>>();
  const reads = [...readsWithNoFlag(funcs)]
    .filter(([place]) => place.getSourceFile() === sourceFile && isOwn(place))
    .sort(([a], [b]) => a.pos - b.pos);
  for (const [place, read] of reads) {
    if (isListTarget(place, sourceFile)) continue;
    const clearing = clearingOf(narrowingAt(sourceFile, place));
    if (clearing === undefined || warned.get(clearing.of)?.has(clearing.by)) continue;
    const said = sentence(place, read, clearing, sourceFile);
    if (said === undefined) continue;
    warned.set(clearing.of, (warned.get(clearing.of) ?? new Set()).add(clearing.by));
    diagnostics.push(
      makeDiagnostic(sourceFile, place, said, TS_CODES.CLEARED_VALUE_READ, 'warning'),
    );
  }
}
