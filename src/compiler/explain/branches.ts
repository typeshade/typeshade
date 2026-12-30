import type { IfStatement, Node, SourceFile, SwitchStatement } from 'typescript/ast';
import { SyntaxKind } from 'typescript/ast';
import {
  isBinaryExpression,
  isConditionalExpression,
  isDefaultClause,
  isIfStatement,
  isSwitchStatement,
} from 'typescript/ast/is';
import type { SourceSpan } from '../../core/ir/index.js';

export type BranchKind = 'if' | 'switch' | '?:' | '??';

export type ArmKind =
  | 'if'
  | 'else if'
  | 'else'
  | 'if not taken'
  | 'case'
  | 'default'
  | 'no case taken'
  | '?'
  | ':'
  | 'present'
  | 'absent';

export interface WordPlace {
  readonly line: number;
  readonly column: number;
}

export interface WrittenArm extends WordPlace {
  readonly kind: ArmKind;
}

export interface WrittenBranch extends WordPlace {
  readonly kind: BranchKind;
  readonly arms: readonly WrittenArm[];
}

type Words = readonly (readonly [kind: ArmKind, start: number])[];

const TRIVIA = /(?:\s|\/\/[^\n]*|\/\*[\s\S]*?\*\/)*/y;

function afterTrivia(text: string, from: number): number {
  TRIVIA.lastIndex = from;
  return from + TRIVIA.exec(text)![0].length;
}

function armsOfIf(node: IfStatement, sourceFile: SourceFile): Words {
  const ahead = node.getStart(sourceFile);
  const arms: [ArmKind, number][] = [['if', ahead]];
  let at = node;
  while (at.elseStatement !== undefined) {
    const word = afterTrivia(sourceFile.text, at.thenStatement.end);
    if (!isIfStatement(at.elseStatement)) return [...arms, ['else', word]];
    arms.push(['else if', word]);
    at = at.elseStatement;
  }
  return [...arms, ['if not taken', ahead]];
}

function armsOfSwitch(node: SwitchStatement, sourceFile: SourceFile): Words {
  const { clauses } = node.caseBlock;
  const cases: [ArmKind, number][] = [];
  const known = new Set<string>();
  let labels: { readonly start: number; readonly text: string }[] = [];
  let otherwise: [ArmKind, number] = ['no case taken', node.getStart(sourceFile)];
  for (const [i, clause] of clauses.entries()) {
    const start = clause.getStart(sourceFile);
    if (isDefaultClause(clause)) {
      otherwise = ['default', start];
      continue;
    }
    labels.push({ start, text: clause.expression.getText(sourceFile) });
    if (clause.statements.length === 0 && i < clauses.length - 1) continue;
    if (labels.some((l) => !known.has(l.text))) cases.push(['case', labels[0]!.start]);
    for (const l of labels) known.add(l.text);
    labels = [];
  }
  return [...cases, otherwise];
}

interface Found {
  readonly kind: BranchKind;
  readonly start: number;
  readonly arms: Words;
}

function branchIn(node: Node, sourceFile: SourceFile): Found | undefined {
  const start = node.getStart(sourceFile);
  if (isIfStatement(node)) return { kind: 'if', start, arms: armsOfIf(node, sourceFile) };
  if (isSwitchStatement(node))
    return { kind: 'switch', start, arms: armsOfSwitch(node, sourceFile) };
  if (isConditionalExpression(node)) {
    const [taken, other] = [node.questionToken, node.colonToken].map((t) => t.getStart(sourceFile));
    return {
      kind: '?:',
      start: taken!,
      arms: [
        ['?', taken!],
        [':', other!],
      ],
    };
  }
  if (!isBinaryExpression(node)) return undefined;
  const operator = node.operatorToken;
  const word = operator.getStart(sourceFile);
  const present = ['present', word] as const;
  const absent = ['absent', word] as const;
  if (operator.kind === SyntaxKind.QuestionQuestionToken)
    return { kind: '??', start: word, arms: [present, absent] };
  if (operator.kind === SyntaxKind.QuestionQuestionEqualsToken)
    return { kind: '??', start: word, arms: [absent, present] };
  return undefined;
}

export function branchAt(sourceFile: SourceFile, span: SourceSpan): WrittenBranch | undefined {
  const end = span.start + span.length;
  const find = (n: Node): Found | undefined => {
    if (n.end < end || n.pos > span.start) return undefined;
    const isIt = n.end === end && n.getStart(sourceFile) === span.start;
    return (isIt ? branchIn(n, sourceFile) : undefined) ?? n.forEachChild(find);
  };
  const found = find(sourceFile);
  if (found === undefined) return undefined;
  const placeOf = (start: number): WordPlace => {
    const { line, character } = sourceFile.getLineAndCharacterOfPosition(start);
    return { line: line + 1, column: character + 1 };
  };
  return {
    kind: found.kind,
    ...placeOf(found.start),
    arms: found.arms.map(([kind, start]) => ({ kind, ...placeOf(start) })),
  };
}
