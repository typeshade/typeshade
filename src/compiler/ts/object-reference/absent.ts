// Implements: Rule 8.8 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type {
  Expression,
  Node,
  PropertyDeclaration,
  SourceFile,
  TypeAliasDeclaration,
} from 'typescript/ast';
import {
  isBinaryExpression,
  isBindingElement,
  isIdentifier,
  isLiteralTypeNode,
  isNonNullExpression,
  isParameterDeclaration,
  isParenthesizedExpression,
  isParenthesizedTypeNode,
  isPropertyAccessExpression,
  isSatisfiesExpression,
  isTypeAliasDeclaration,
  isTypeReferenceNode,
  isUnionTypeNode,
} from 'typescript/ast/is';
import { memberOf } from './class-lines.js';
import { ownerOfType } from './members.js';
import { Reader } from '../source-types.js';
import type { SourceType } from '../source-types/element-type.js';
import { optionalMarkOf } from '../structs/optional-mark.js';
import { isAssertion } from '../syntax/wrapper.js';

type Presence = 'always' | 'maybe' | 'unknown';

const ALWAYS = new Set([
  SyntaxKind.ThisKeyword,
  SyntaxKind.NewExpression,
  SyntaxKind.ObjectLiteralExpression,
  SyntaxKind.ArrayLiteralExpression,
]);

const READING = new Set<Node>();

export function presenceOf(e: Expression): Presence {
  if (READING.has(e)) return 'unknown';
  READING.add(e);
  try {
    return presenceNow(e, new Reader(e.getSourceFile()));
  } finally {
    READING.delete(e);
  }
}

function presenceNow(e: Expression, reader: Reader): Presence {
  const sf = reader.sourceFile;
  if (isParenthesizedExpression(e)) return presenceOf(e.expression);
  if (isNonNullExpression(e) || ALWAYS.has(e.kind)) return 'always';
  if (isAssertion(e) || isSatisfiesExpression(e)) return presenceOfType(e.type, sf);
  if (e.kind === SyntaxKind.NullKeyword) return 'maybe';
  if (isIdentifier(e)) {
    const d = reader.declOf(e.text, e);
    if (d === undefined) return e.text === 'undefined' ? 'maybe' : 'unknown';
    if (isBindingElement(d)) return 'unknown';
    if (isParameterDeclaration(d) && d.questionToken !== undefined) return 'maybe';
    if (d.type === undefined && d.initializer !== undefined) return presenceOf(d.initializer);
    return presenceOfType(reader.typeOf(e), sf);
  }
  if (isPropertyAccessExpression(e)) {
    if (e.questionDotToken !== undefined) return 'maybe';
    const owner = ownerOfType(reader.typeOf(e.expression), sf);
    const [field] = owner === undefined ? [] : memberOf(owner, e.name.text);
    if (field !== undefined && optionalMarkOf(field as PropertyDeclaration) !== undefined)
      return 'maybe';
  }
  if (isBinaryExpression(e) && e.operatorToken.kind === SyntaxKind.QuestionQuestionToken)
    return presenceOf(e.left) === 'always' ? 'always' : presenceOf(e.right);
  return presenceOfType(reader.typeOf(e), sf);
}

function presenceOfType(type: SourceType | undefined, sourceFile: SourceFile): Presence {
  if (type?.kind === 'named') return 'always';
  let at = type;
  while (at !== undefined && isParenthesizedTypeNode(at)) at = at.type;
  if (at === undefined) return 'unknown';
  if (at.kind === SyntaxKind.UndefinedKeyword || at.kind === SyntaxKind.NullKeyword) return 'maybe';
  if (isLiteralTypeNode(at)) return at.literal.kind === SyntaxKind.NullKeyword ? 'maybe' : 'always';
  if (isUnionTypeNode(at)) {
    const members = at.types.map((t) => presenceOfType(t, sourceFile));
    if (members.includes('maybe')) return 'maybe';
    return members.includes('unknown') ? 'unknown' : 'always';
  }
  if (!isTypeReferenceNode(at) || !isIdentifier(at.typeName)) return 'always';
  if (ownerOfType(at, sourceFile) !== undefined) return 'always';
  const name = at.typeName.text;
  const alias = sourceFile.statements.find(
    (st): st is TypeAliasDeclaration => isTypeAliasDeclaration(st) && st.name.text === name,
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
