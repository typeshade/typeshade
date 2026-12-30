import type { Node, SourceFile } from 'typescript/ast';
import { SyntaxKind } from 'typescript/ast';
import {
  isBinaryExpression,
  isConditionalExpression,
  isFunctionLike,
  isIfStatement,
  isSwitchStatement,
} from 'typescript/ast/is';
import { parseSourceFile } from '../compiler/ts/program/source-file.js';
import type { SourceSpan } from '../core/ir/index.js';

const isBranch = (n: Node, continues: boolean): boolean =>
  (isIfStatement(n) && !continues) ||
  isSwitchStatement(n) ||
  isConditionalExpression(n) ||
  (isBinaryExpression(n) &&
    (n.operatorToken.kind === SyntaxKind.QuestionQuestionToken ||
      n.operatorToken.kind === SyntaxKind.QuestionQuestionEqualsToken));

export function branchesWrittenIn(text: string, functions: readonly SourceSpan[]): string[] {
  const sourceFile: SourceFile = parseSourceFile('a.shade.ts', text);
  const starts = new Set(functions.map((f) => `${String(f.start)}+${String(f.length)}`));
  const found: string[] = [];
  const walk = (n: Node, isIn: boolean, continues: boolean): void => {
    const start = n.getStart(sourceFile);
    const at = `${String(start)}+${String(n.end - start)}`;
    const now = starts.has(at) || (isIn && !isFunctionLike(n));
    if (now && isBranch(n, continues)) found.push(at);
    n.forEachChild((c) => {
      walk(c, now, isIfStatement(n) && isIfStatement(c) && n.elseStatement === c);
    });
  };
  walk(sourceFile, false, false);
  return found;
}
