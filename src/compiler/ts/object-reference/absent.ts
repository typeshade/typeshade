// Implements: Rule 8.8 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import { memberOf, ownerOfType } from './members.js';
import { Reader } from '../source-types.js';

type Presence = 'always' | 'maybe' | 'unknown';

const ALWAYS = new Set([
  ts.SyntaxKind.ThisKeyword,
  ts.SyntaxKind.NewExpression,
  ts.SyntaxKind.ObjectLiteralExpression,
  ts.SyntaxKind.ArrayLiteralExpression,
]);

const READING = new Set<ts.Node>();

export function presenceOf(e: ts.Expression): Presence {
  if (READING.has(e)) return 'unknown';
  READING.add(e);
  try {
    return presenceNow(e, new Reader(e.getSourceFile()));
  } finally {
    READING.delete(e);
  }
}

function presenceNow(e: ts.Expression, reader: Reader): Presence {
  const sf = reader.sourceFile;
  if (ts.isParenthesizedExpression(e)) return presenceOf(e.expression);
  if (ts.isNonNullExpression(e) || ALWAYS.has(e.kind)) return 'always';
  if (ts.isAsExpression(e) || ts.isSatisfiesExpression(e)) return presenceOfType(e.type, sf);
  if (e.kind === ts.SyntaxKind.NullKeyword) return 'maybe';
  if (ts.isIdentifier(e)) {
    const d = reader.declOf(e.text, e);
    if (d === undefined) return e.text === 'undefined' ? 'maybe' : 'unknown';
    if (ts.isBindingElement(d)) return 'unknown';
    if (ts.isParameter(d) && d.questionToken !== undefined) return 'maybe';
    if (d.type === undefined && d.initializer !== undefined) return presenceOf(d.initializer);
    return presenceOfType(reader.typeOf(e), sf);
  }
  if (ts.isPropertyAccessExpression(e)) {
    if (e.questionDotToken !== undefined) return 'maybe';
    const owner = ownerOfType(reader.typeOf(e.expression), sf);
    const [field] = owner === undefined ? [] : memberOf(owner, e.name.text, sf);
    if (field !== undefined && (field as ts.PropertyDeclaration).questionToken !== undefined)
      return 'maybe';
  }
  if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)
    return presenceOf(e.left) === 'always' ? 'always' : presenceOf(e.right);
  return presenceOfType(reader.typeOf(e), sf);
}

function presenceOfType(type: ts.TypeNode | undefined, sourceFile: ts.SourceFile): Presence {
  let at = type;
  while (at !== undefined && ts.isParenthesizedTypeNode(at)) at = at.type;
  if (at === undefined) return 'unknown';
  if (at.kind === ts.SyntaxKind.UndefinedKeyword || at.kind === ts.SyntaxKind.NullKeyword)
    return 'maybe';
  if (ts.isLiteralTypeNode(at))
    return at.literal.kind === ts.SyntaxKind.NullKeyword ? 'maybe' : 'always';
  if (ts.isUnionTypeNode(at)) {
    const members = at.types.map((t) => presenceOfType(t, sourceFile));
    if (members.includes('maybe')) return 'maybe';
    return members.includes('unknown') ? 'unknown' : 'always';
  }
  if (!ts.isTypeReferenceNode(at) || !ts.isIdentifier(at.typeName)) return 'always';
  if (ownerOfType(at, sourceFile) !== undefined) return 'always';
  const name = at.typeName.text;
  const alias = sourceFile.statements.find(
    (st): st is ts.TypeAliasDeclaration => ts.isTypeAliasDeclaration(st) && st.name.text === name,
  );
  if (alias !== undefined && !READING.has(alias)) {
    READING.add(alias);
    try {
      return presenceOfType(alias.type, sourceFile);
    } finally {
      READING.delete(alias);
    }
  }
  return BUILT_IN.test(name) ? 'always' : 'unknown';
}

const BUILT_IN =
  /^(array|Array|ReadonlyArray|storage|uniform|workgroup|f16|f32|f64|i32|u32|vec[234]\w*|mat[234]\w*)$/;
