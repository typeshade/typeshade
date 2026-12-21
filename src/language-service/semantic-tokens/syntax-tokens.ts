import { SyntaxKind } from "typescript/ast";
import type { Node, SourceFile } from "typescript/ast";
import { isKeywordKind, isPunctuationKind } from "typescript/ast/is";
import type { TypeshadeSemanticTokenType } from "../types.js";
import { isThisName } from "./this-name.js";
import {
  touchesWindow,
  type TextWindow,
  type TokenDraft,
} from "./token-draft.js";

const OPERATOR_PARENTS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.BinaryExpression,
  SyntaxKind.PrefixUnaryExpression,
  SyntaxKind.PostfixUnaryExpression,
  SyntaxKind.ConditionalExpression,
]);

const INITIALIZED_PARENTS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.VariableDeclaration,
  SyntaxKind.PropertyDeclaration,
  SyntaxKind.Parameter,
]);

const LITERAL_TYPES: Readonly<
  Partial<Record<SyntaxKind, TypeshadeSemanticTokenType>>
> = {
  [SyntaxKind.NumericLiteral]: "number",
  [SyntaxKind.BigIntLiteral]: "number",
  [SyntaxKind.StringLiteral]: "string",
  [SyntaxKind.NoSubstitutionTemplateLiteral]: "string",
  [SyntaxKind.TemplateHead]: "string",
  [SyntaxKind.TemplateMiddle]: "string",
  [SyntaxKind.TemplateTail]: "string",
};

function isOperator(token: Node, owner: Node): boolean {
  if (OPERATOR_PARENTS.has(owner.kind)) return true;
  return (
    token.kind === SyntaxKind.EqualsToken && INITIALIZED_PARENTS.has(owner.kind)
  );
}

function typeOfToken(
  token: Node,
  owner: Node,
): TypeshadeSemanticTokenType | undefined {
  if (isKeywordKind(token.kind) || isThisName(token)) return "keyword";
  if (isPunctuationKind(token.kind))
    return isOperator(token, owner) ? "operator" : undefined;
  return LITERAL_TYPES[token.kind];
}

export function syntaxTokens(
  sourceFile: SourceFile,
  window: TextWindow,
  builtinStringStarts: ReadonlySet<number>,
): TokenDraft[] {
  const tokens: TokenDraft[] = [];
  const visit = (node: Node, owner: Node): void => {
    if (!touchesWindow(node.pos, node.end, window)) return;
    const children = node.getChildren(sourceFile);
    if (children.length > 0) {
      const next = node.kind === SyntaxKind.SyntaxList ? owner : node;
      for (const child of children) visit(child, next);
      return;
    }
    const type = typeOfToken(node, owner);
    const start = node.getStart(sourceFile);
    if (
      type === undefined ||
      (type === "string" && builtinStringStarts.has(start))
    )
      return;
    tokens.push({ start, length: node.end - start, type, modifiers: [] });
  };
  visit(sourceFile, sourceFile);
  return tokens;
}
