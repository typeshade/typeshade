// Implements: Rule 8.8, Rule 8.25 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import { returnsThis } from '../class-names/method-shape.js';
import { returnsItsParameter } from '../new-object.js';
import { Reader } from '../source-types.js';
import { presenceOf } from './absent.js';
import { fileFunction } from './functions.js';
import { membersRead } from './members.js';
import { bare } from './places.js';

export type OriginRoot = ts.Identifier | ts.ThisExpression | ts.SuperExpression;

export interface Origin {
  readonly root: OriginRoot;
  readonly place: ts.Expression;
  readonly whole: boolean;
}

const CHOICES = new Set([
  ts.SyntaxKind.QuestionQuestionToken,
  ts.SyntaxKind.BarBarToken,
  ts.SyntaxKind.AmpersandAmpersandToken,
]);

export function originsOf(e: ts.Expression, sourceFile: ts.SourceFile): readonly Origin[] {
  const x = bare(e);
  if (
    ts.isIdentifier(x) ||
    x.kind === ts.SyntaxKind.ThisKeyword ||
    x.kind === ts.SyntaxKind.SuperKeyword
  )
    return [{ root: x as OriginRoot, place: x, whole: true }];
  if (ts.isPropertyAccessExpression(x) || ts.isElementAccessExpression(x))
    return originsOf(x.expression, sourceFile).map(({ root }) => ({
      root,
      place: x,
      whole: false,
    }));
  if (ts.isConditionalExpression(x))
    return [...originsOf(x.whenTrue, sourceFile), ...originsOf(x.whenFalse, sourceFile)];
  if (ts.isBinaryExpression(x)) {
    if (CHOICES.has(x.operatorToken.kind)) {
      const left = presenceOf(x.left) === 'maybe' ? [] : originsOf(x.left, sourceFile);
      return [...left, ...originsOf(x.right, sourceFile)];
    }
    return x.operatorToken.kind === ts.SyntaxKind.CommaToken ? originsOf(x.right, sourceFile) : [];
  }
  if (ts.isCallExpression(x)) {
    const same = sameObjectOf(x, sourceFile);
    return same === undefined ? [] : originsOf(same, sourceFile);
  }
  return [];
}

function sameObjectOf(
  call: ts.CallExpression,
  sourceFile: ts.SourceFile,
): ts.Expression | undefined {
  const callee = fileFunction(call);
  if (callee !== undefined) {
    const at = returnsItsParameter(callee);
    return at === undefined ? undefined : call.arguments[at];
  }
  if (!ts.isPropertyAccessExpression(call.expression)) return undefined;
  const chained = membersRead(call.expression, new Reader(sourceFile)).some(
    (m) => ts.isMethodDeclaration(m) && returnsThis(m.body),
  );
  return chained ? call.expression.expression : undefined;
}

export type Declared = ReturnType<Reader['declOf']>;

export function readsOf(
  use: ts.Identifier,
  name: string,
  declared: Declared,
  reader: Reader,
): readonly ts.Identifier[] {
  const seen = new Set<ts.Node>();
  const trace = (id: ts.Identifier): readonly ts.Identifier[] => {
    const d = reader.declOf(id.text, id);
    if (d === declared && id.text === name) return [id];
    if (d === undefined || seen.has(d) || !ts.isVariableDeclaration(d) || !ts.isIdentifier(d.name))
      return [];
    seen.add(d);
    const list = d.parent;
    const loop = ts.isVariableDeclarationList(list) && ts.isForOfStatement(list.parent);
    const from = loop ? (list.parent as ts.ForOfStatement).expression : d.initializer;
    if (from === undefined) return [];
    return originsOf(from, reader.sourceFile).flatMap(({ root, place, whole }) =>
      ts.isIdentifier(root) && (loop ? reader.isObject(id) : whole || reader.isObject(place))
        ? trace(root)
        : [],
    );
  };
  return trace(use);
}
