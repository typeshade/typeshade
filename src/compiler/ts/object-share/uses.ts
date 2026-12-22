import { SyntaxKind } from 'typescript/ast';
import type {
  Expression,
  FunctionLikeDeclaration,
  Identifier,
  Node,
  SourceFile,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isBinaryExpression,
  isCallExpression,
  isElementAccessExpression,
  isFunctionLike,
  isIdentifier,
  isIterationStatement,
  isNumericLiteral,
  isParenthesizedExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { methodWritesThis } from '../object-reference.js';
import { accessorMayWrite, takesThePlace } from '../object-reference/written.js';
import { Reader, isPropertyName, within } from '../source-types.js';
import { ARRAY_MUTATORS, bare, fileFunction, writeTargets } from '../object-reference/places.js';

export type Fn = FunctionLikeDeclaration;

export type Step = string | number | undefined;

export function stepsOf(place: Expression): (string | number | undefined)[] {
  const steps: (string | number | undefined)[] = [];
  let at = bare(place);
  while (isPropertyAccessExpression(at) || isElementAccessExpression(at)) {
    if (isPropertyAccessExpression(at)) steps.unshift(at.name.text);
    else {
      const index = bare(at.argumentExpression);
      steps.unshift(isNumericLiteral(index) ? Number(index.text) : undefined);
    }
    at = bare(at.expression);
  }
  return steps;
}

export function usesOfDeclared(
  decl: VariableDeclaration,
  region: Node,
  sourceFile: SourceFile,
): Identifier[] {
  const out: Identifier[] = [];
  const reader = new Reader(sourceFile);
  const name = (decl.name as Identifier).text;
  const walk = (n: Node): void => {
    if (isIdentifier(n) && n.text === name && !isPropertyName(n) && reader.declOf(name, n) === decl)
      out.push(n);
    n.forEachChild(walk);
  };
  walk(region);
  return out;
}

export function objectWrittenAround(decl: Node, sourceFile: SourceFile): boolean {
  let owner: Node = decl;
  while (owner.parent !== undefined && !isFunctionLike(owner)) owner = owner.parent;
  const reader = new Reader(sourceFile);
  const loops: Node[] = [];
  for (let at = decl.parent; at !== undefined && at !== owner; at = at.parent)
    if (isIterationStatement(at, false)) loops.push(at);
  const intoObject = (t: Expression): boolean => {
    for (let at = bare(t); isPropertyAccessExpression(at) || isElementAccessExpression(at);) {
      at = bare(at.expression);
      if (reader.isObject(at)) return true;
    }
    return false;
  };
  let found = false;
  const visit = (n: Node, inner: boolean): void => {
    const within1 = inner || (n !== owner && isFunctionLike(n));
    if (within1 || n.getStart(sourceFile) >= decl.end || loops.some((l) => within(n, l))) {
      if (writeTargets(n).some(intoObject)) found = true;
      if (accessorReceiver(n, sourceFile) !== undefined) found = true;
      if (isCallExpression(n)) {
        if (isPropertyAccessExpression(n.expression)) {
          const method = n.expression.name.text;
          if (ARRAY_MUTATORS.has(method) || methodWritesThis(method, sourceFile)) found = true;
        }
        const callee = fileFunction(n, sourceFile);
        n.arguments.forEach((a, i) => {
          const q = callee?.parameters[i];
          if (q !== undefined && takesThePlace(q, sourceFile) && reader.isObject(a)) found = true;
        });
      }
    }
    n.forEachChild((c) => visit(c, within1));
  };
  visit(owner, false);
  return found;
}

export function accessorReceiver(n: Node, sourceFile: SourceFile): Expression | undefined {
  if (!isPropertyAccessExpression(n)) return undefined;
  if (isCallExpression(n.parent) && n.parent.expression === n) return undefined;
  return accessorMayWrite(n.name.text, sourceFile) ? n.expression : undefined;
}

export function eachRunBy(
  call: Node,
  reader: Reader,
  visit: (n: Node) => void,
  seen: Set<Node> = new Set(),
): void {
  if (!isCallExpression(call)) return;
  const local = reader.localFunction(call);
  if (local === undefined || local.body === undefined || seen.has(local)) return;
  seen.add(local);
  const walk = (n: Node): void => {
    visit(n);
    eachRunBy(n, reader, visit, seen);
    n.forEachChild(walk);
  };
  walk(local.body);
}

export const ASSIGNS = new Set([
  SyntaxKind.EqualsToken,
  SyntaxKind.QuestionQuestionEqualsToken,
  SyntaxKind.BarBarEqualsToken,
  SyntaxKind.AmpersandAmpersandEqualsToken,
]);

export function wholeWrite(id: Identifier): 'assign' | 'compound' | undefined {
  let at: Node = id.parent;
  while (isParenthesizedExpression(at) || isArrayLiteralExpression(at)) at = at.parent;
  const targets = writeTargets(at);
  if (!targets.some((t) => bare(t) === id)) return undefined;
  return isBinaryExpression(at) && ASSIGNS.has(at.operatorToken.kind) ? 'assign' : 'compound';
}

export const ownerOf = (n: Node): Node | undefined => {
  let at = n.parent;
  while (at !== undefined && !isFunctionLike(at)) at = at.parent;
  return at;
};
