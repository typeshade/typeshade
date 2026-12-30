// Implements: Rule 8.8, Rule 8.25 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type {
  CallExpression,
  Expression,
  ForOfStatement,
  Identifier,
  Node,
  SourceFile,
  SuperExpression,
  ThisExpression,
} from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isForOfStatement,
  isIdentifier,
  isMethodDeclaration,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isVariableDeclaration,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import { functionHeldBy, returnsThis } from '../class-names/method-shape.js';
import { returnsItsParameter } from '../new-object.js';
import { Reader } from '../source-types.js';
import { presenceOf } from './absent.js';
import { membersRead } from './members.js';
import { bare, fileFunction } from './places.js';

export type OriginRoot = Identifier | ThisExpression | SuperExpression;

export interface Origin {
  readonly root: OriginRoot;
  readonly place: Expression;
  readonly whole: boolean;
}

export const CHOICES: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.QuestionQuestionToken,
  SyntaxKind.BarBarToken,
  SyntaxKind.AmpersandAmpersandToken,
]);

export function originsOf(e: Expression, sourceFile: SourceFile): readonly Origin[] {
  const x = bare(e);
  if (isIdentifier(x) || x.kind === SyntaxKind.ThisKeyword || x.kind === SyntaxKind.SuperKeyword)
    return [{ root: x as OriginRoot, place: x, whole: true }];
  if (isPropertyAccessExpression(x) || isElementAccessExpression(x))
    return originsOf(x.expression, sourceFile).map(({ root }) => ({
      root,
      place: x,
      whole: false,
    }));
  if (isConditionalExpression(x))
    return [...originsOf(x.whenTrue, sourceFile), ...originsOf(x.whenFalse, sourceFile)];
  if (isBinaryExpression(x)) {
    if (CHOICES.has(x.operatorToken.kind)) {
      const left = presenceOf(x.left) === 'maybe' ? [] : originsOf(x.left, sourceFile);
      return [...left, ...originsOf(x.right, sourceFile)];
    }
    return x.operatorToken.kind === SyntaxKind.CommaToken ? originsOf(x.right, sourceFile) : [];
  }
  if (isCallExpression(x)) {
    const same = sameObjectOf(x, sourceFile);
    return same === undefined ? [] : originsOf(same, sourceFile);
  }
  return [];
}

export function sameObjectOf(call: CallExpression, sourceFile: SourceFile): Expression | undefined {
  const callee = fileFunction(call);
  if (callee !== undefined) {
    const at = returnsItsParameter(callee);
    return at === undefined ? undefined : call.arguments[at];
  }
  if (!isPropertyAccessExpression(call.expression)) return undefined;
  const chained = membersRead(call.expression, new Reader(sourceFile)).some(
    (m) =>
      (isMethodDeclaration(m) && returnsThis(m.body)) ||
      (isPropertyDeclaration(m) && returnsThis(functionHeldBy(m)?.body)),
  );
  return chained ? call.expression.expression : undefined;
}

export type Declared = ReturnType<Reader['declOf']>;

export function readsOf(
  use: Identifier,
  name: string,
  declared: Declared,
  reader: Reader,
): readonly Identifier[] {
  const seen = new Set<Node>();
  const trace = (id: Identifier): readonly Identifier[] => {
    const d = reader.declOf(id.text, id);
    if (d === declared && id.text === name) return [id];
    if (d === undefined || seen.has(d) || !isVariableDeclaration(d) || !isIdentifier(d.name))
      return [];
    seen.add(d);
    const list = d.parent;
    const loop = isVariableDeclarationList(list) && isForOfStatement(list.parent);
    const from = loop ? (list.parent as ForOfStatement).expression : d.initializer;
    if (from === undefined) return [];
    return originsOf(from, reader.sourceFile).flatMap(({ root, place, whole }) =>
      isIdentifier(root) && (loop ? reader.isObject(id) : whole || reader.isObject(place))
        ? trace(root)
        : [],
    );
  };
  return trace(use);
}
