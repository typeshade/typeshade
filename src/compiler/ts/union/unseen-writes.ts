// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isBinaryExpression,
  isCallExpression,
  isConstructorDeclaration,
  isForOfStatement,
  isFunctionLike,
  isGetAccessorDeclaration,
  isIdentifier,
  isImportDeclaration,
  isNewExpression,
  isObjectLiteralExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isSetAccessorDeclaration,
  isStringLiteral,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import { nodeRunTable } from '../source-file/run-state.js';
import { skip } from './condition.js';

interface Written {
  readonly at: Node;
  readonly name: string;
  readonly isField: boolean;
}

interface FileWrites {
  readonly written: readonly Written[];
  readonly accessors: ReadonlySet<string>;
  readonly importsAuthorCode: boolean;
}

const WRITES = nodeRunTable<SourceFile, FileWrites>();

function targetsOf(n: Node): readonly Expression[] {
  if (
    isBinaryExpression(n) &&
    n.operatorToken.kind >= SyntaxKind.FirstAssignment &&
    n.operatorToken.kind <= SyntaxKind.LastAssignment
  )
    return [n.left];
  if (
    (isPrefixUnaryExpression(n) || isPostfixUnaryExpression(n)) &&
    (n.operator === SyntaxKind.PlusPlusToken || n.operator === SyntaxKind.MinusMinusToken)
  )
    return [n.operand];
  if (isForOfStatement(n) && !isVariableDeclarationList(n.initializer)) return [n.initializer];
  return [];
}

function ownerOf(n: Node): Node | undefined {
  let at: Node | undefined = n.parent;
  while (at !== undefined && !isFunctionLike(at)) at = at.parent;
  return at;
}

function namesWritten(target: Expression, at: Node): Written[] {
  const x = skip(target);
  if (isIdentifier(x)) return [{ at, name: x.text, isField: false }];
  if (isPropertyAccessExpression(x)) {
    const owner = ownerOf(at);
    const isNewObject =
      x.expression.kind === SyntaxKind.ThisKeyword &&
      owner !== undefined &&
      isConstructorDeclaration(owner);
    return isNewObject ? [] : [{ at, name: x.name.text, isField: true }];
  }
  if (!isArrayLiteralExpression(x) && !isObjectLiteralExpression(x)) return [];
  const out: Written[] = [];
  const visit = (n: Node): void => {
    if (isIdentifier(n)) out.push({ at, name: n.text, isField: false });
    if (isPropertyAccessExpression(n)) out.push({ at, name: n.name.text, isField: true });
    n.forEachChild(visit);
  };
  visit(x);
  return out;
}

function writesOf(file: SourceFile): FileWrites {
  const known = WRITES.get(file);
  if (known !== undefined) return known;
  const written: Written[] = [];
  const accessors = new Set<string>();
  let importsAuthorCode = false;
  const visit = (n: Node): void => {
    for (const target of targetsOf(n)) written.push(...namesWritten(target, n));
    if (isGetAccessorDeclaration(n) || isSetAccessorDeclaration(n)) accessors.add(n.name.getText());
    if (isImportDeclaration(n) && isStringLiteral(n.moduleSpecifier))
      importsAuthorCode ||= n.moduleSpecifier.text.startsWith('.');
    n.forEachChild(visit);
  };
  visit(file);
  const out = { written, accessors, importsAuthorCode };
  WRITES.set(file, out);
  return out;
}

const isWithin = (n: Node, region: Node): boolean => n.pos >= region.pos && n.end <= region.end;

export function mayWriteUnseen(node: Expression, key: string, regions: readonly Node[]): boolean {
  const [root, ...fields] = key.split('.');
  const { written, accessors, importsAuthorCode } = writesOf(node.getSourceFile());
  const isOfKey = (w: Written): boolean => (w.isField ? fields.includes(w.name) : w.name === root);
  if (written.some((w) => isOfKey(w) && regions.some((r) => isWithin(w.at, r)))) return true;
  let runsCode = false;
  const visit = (n: Node): void => {
    runsCode ||=
      isCallExpression(n) ||
      isNewExpression(n) ||
      (isPropertyAccessExpression(n) && accessors.has(n.name.text));
    if (!runsCode) n.forEachChild(visit);
  };
  regions.forEach(visit);
  if (!runsCode) return false;
  if (fields.length > 0 && importsAuthorCode) return true;
  const owner = ownerOf(node);
  return written.some((w) => isOfKey(w) && (w.isField || ownerOf(w.at) !== owner));
}
