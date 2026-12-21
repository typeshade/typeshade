import { SyntaxKind } from 'typescript/ast';
import type {
  BinaryExpression,
  ConditionalExpression,
  Expression,
  Node,
  SourceFile,
} from 'typescript/ast';
import {
  isBinaryExpression,
  isConditionalExpression,
  isIdentifier,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { TypeFlags, isUnionType } from 'typescript/sync';
import type { Checker } from 'typescript/sync';
import type { Finding, ShapeContext } from '../types.js';
import { declaredTypeOf, lineOf } from './declared-type.js';

interface Member {
  objectText: string;
  object: Expression;
  name: string;
}

type Choice = [Member, Member];

export interface ChoicePair {
  typeName: string;
  declaredAt: string | undefined;
  first: string;
  second: string;
  sites: string[];
  files: Set<string>;
}

function chainText(expression: Expression): string | undefined {
  if (isIdentifier(expression)) return expression.text;
  if (expression.kind === SyntaxKind.ThisKeyword) return 'this';
  if (!isPropertyAccessExpression(expression)) return undefined;
  const inner = chainText(expression.expression);
  return inner === undefined ? undefined : `${inner}.${expression.name.text}`;
}

function memberOf(expression: Expression): Member | undefined {
  if (!isPropertyAccessExpression(expression)) return undefined;
  const objectText = chainText(expression.expression);
  if (objectText === undefined) return undefined;
  return { objectText, object: expression.expression, name: expression.name.text };
}

const isAbsent = (expression: Expression): boolean =>
  (isIdentifier(expression) && expression.text === 'undefined') ||
  expression.kind === SyntaxKind.NullKeyword;

function isBooleanLike(checker: Checker, expression: Expression): boolean {
  const type = checker.getNonNullableType(checker.getTypeAtLocation(expression));
  const parts = isUnionType(type) ? type.getTypes() : [type];
  return parts.some((part) => (part.flags & TypeFlags.BooleanLike) !== 0);
}

function fromBinary(checker: Checker, node: BinaryExpression): Choice | undefined {
  const kind = node.operatorToken.kind;
  const nullish = kind === SyntaxKind.QuestionQuestionToken;
  if (!nullish && kind !== SyntaxKind.BarBarToken) return undefined;
  const first = memberOf(node.left);
  const second = memberOf(node.right);
  if (first === undefined || second === undefined) return undefined;
  const boolean = isBooleanLike(checker, node.left) || isBooleanLike(checker, node.right);
  return !nullish && boolean ? undefined : [first, second];
}

function fromConditional(node: ConditionalExpression): Choice | undefined {
  const test = node.condition;
  if (!isBinaryExpression(test) || !isAbsent(test.right)) return undefined;
  const operator = test.operatorToken.kind;
  const present =
    operator === SyntaxKind.ExclamationEqualsEqualsToken ||
    operator === SyntaxKind.ExclamationEqualsToken;
  const absent =
    operator === SyntaxKind.EqualsEqualsEqualsToken || operator === SyntaxKind.EqualsEqualsToken;
  if (!present && !absent) return undefined;
  const kept = present ? node.whenTrue : node.whenFalse;
  const keptMember = memberOf(kept);
  const other = memberOf(present ? node.whenFalse : node.whenTrue);
  if (other === undefined || keptMember === undefined) return undefined;
  return kept.getText() === test.left.getText() ? [keptMember, other] : undefined;
}

function choiceOf(checker: Checker, node: Node): Choice | undefined {
  if (isBinaryExpression(node)) return fromBinary(checker, node);
  if (isConditionalExpression(node)) return fromConditional(node);
  return undefined;
}

function record(
  ctx: ShapeContext,
  pairs: Map<string, ChoicePair>,
  source: SourceFile,
  node: Node,
  [first, second]: Choice,
): void {
  const type = ctx.checker.getNonNullableType(ctx.checker.getTypeAtLocation(first.object));
  const declared = declaredTypeOf(ctx, type);
  const named = declared !== undefined && !declared.anonymous;
  const key = `${named ? declared.at : '(anonymous)'}|${first.name}|${second.name}`;
  const pair = pairs.get(key) ?? {
    typeName: named ? declared.name : '(anonymous)',
    declaredAt: named ? declared.at : undefined,
    first: first.name,
    second: second.name,
    sites: [],
    files: new Set<string>(),
  };
  pair.sites.push(`${ctx.rel(source)}:${lineOf(node)}`);
  pair.files.add(ctx.rel(source));
  pairs.set(key, pair);
}

export function choicePairs(ctx: ShapeContext): Map<string, ChoicePair> {
  const pairs = new Map<string, ChoicePair>();
  for (const source of ctx.product) {
    const visit = (node: Node): void => {
      const choice = choiceOf(ctx.checker, node);
      if (
        choice !== undefined &&
        choice[0].objectText === choice[1].objectText &&
        choice[0].name !== choice[1].name
      ) {
        record(ctx, pairs, source, node, choice);
      }
      node.forEachChild(visit);
    };
    visit(source);
  }
  if (ctx.wanted === undefined) return pairs;
  const wanted = ctx.wanted;
  return new Map([...pairs].filter(([, pair]) => [...pair.files].some((file) => wanted.has(file))));
}

export function repeatedChoices(ctx: ShapeContext): Finding[] {
  const findings: Finding[] = [];
  for (const pair of choicePairs(ctx).values()) {
    if (pair.sites.length < 2) continue;
    const [file, line] = pair.sites[0]!.split(/:(?=\d+$)/);
    const anonymous = pair.declaredAt === undefined;
    findings.push({
      signal: 'ownership',
      file: file!,
      line: Number(line),
      kind: anonymous ? 'repeated-choice-anonymous' : 'repeated-choice',
      evidence: {
        type: pair.typeName,
        declaredAt: pair.declaredAt ?? 'anonymous type: member names only',
        first: pair.first,
        second: pair.second,
        siteCount: pair.sites.length,
        files: pair.files.size,
        sites: pair.sites,
      },
      remedy: anonymous ? 'none (report)' : 'give the rule to its owner',
    });
  }
  return findings;
}
