import type {
  Decorator,
  Node,
  SourceFile,
  StringLiteralLikeNode,
} from "typescript/ast";
import {
  isCallExpression,
  isDecorator,
  isFunctionDeclaration,
  isIdentifier,
  isStringLiteralLikeNode,
} from "typescript/ast/is";
import { isBuiltinTypeLiteral } from "../../compiler/ts/attribute-types.js";
import { WGSL_BUILTIN_NAMES } from "../ambient.js";
import { stageOf } from "../navigation/entry-stage.js";
import type { TokenDraft } from "./token-draft.js";

export interface Overlay {
  readonly decoratorStarts: ReadonlySet<number>;
  readonly entryNameStarts: ReadonlySet<number>;
  readonly builtinTokens: readonly TokenDraft[];
  readonly builtinStringStarts: ReadonlySet<number>;
}

function builtinToken(literal: StringLiteralLikeNode): TokenDraft {
  return {
    start: literal.getStart() + 1,
    length: literal.text.length,
    type: "builtin",
    modifiers: [],
  };
}

function builtinIdOf(decorator: Decorator): StringLiteralLikeNode | undefined {
  const call = decorator.expression;
  if (!isCallExpression(call) || !isIdentifier(call.expression))
    return undefined;
  const argument = call.arguments[0];
  return call.expression.text === "builtin" &&
    argument !== undefined &&
    isStringLiteralLikeNode(argument) &&
    WGSL_BUILTIN_NAMES.includes(argument.text)
    ? argument
    : undefined;
}

export function collectOverlay(sourceFile: SourceFile): Overlay {
  const decoratorStarts = new Set<number>();
  const entryNameStarts = new Set<number>();
  const builtinTokens: TokenDraft[] = [];
  const builtinStringStarts = new Set<number>();
  const markBuiltin = (literal: StringLiteralLikeNode): void => {
    builtinStringStarts.add(literal.getStart());
    builtinTokens.push(builtinToken(literal));
  };

  const visit = (node: Node): void => {
    if (isDecorator(node)) {
      const callee = isCallExpression(node.expression)
        ? node.expression.expression
        : node.expression;
      if (isIdentifier(callee)) decoratorStarts.add(callee.getStart());
      const literal = builtinIdOf(node);
      if (literal !== undefined) markBuiltin(literal);
    } else if (
      isFunctionDeclaration(node) &&
      node.name &&
      stageOf(node, sourceFile)
    ) {
      entryNameStarts.add(node.name.getStart());
    } else if (
      isBuiltinTypeLiteral(node) &&
      WGSL_BUILTIN_NAMES.includes(node.text)
    ) {
      markBuiltin(node);
    }
    node.forEachChild(visit);
  };
  sourceFile.forEachChild(visit);
  return {
    decoratorStarts,
    entryNameStarts,
    builtinTokens,
    builtinStringStarts,
  };
}
