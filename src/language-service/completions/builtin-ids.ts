import type { Node, SourceFile } from "typescript/ast";
import {
  isCallExpression,
  isFunctionDeclaration,
  isIdentifier,
  isParameterDeclaration,
  isStringLiteralLikeNode,
} from "typescript/ast/is";
import { isBuiltinTypeLiteral } from "../../compiler/ts/attribute-types.js";
import { WGSL_BUILTIN_NAMES } from "../ambient.js";
import { BUILTIN_DOCS } from "../docs.js";
import { stageOf } from "../navigation/entry-stage.js";
import { nodeAtPosition } from "../positions.js";
import type { TypeshadeCompletionItem } from "../types.js";

const BUILTINS_BY_STAGE: Readonly<Record<string, readonly string[]>> = {
  vertex: ["vertex_index", "instance_index"],
  fragment: [
    "position",
    "front_facing",
    "sample_index",
    "sample_mask",
    "primitive_index",
    "subgroup_invocation_id",
    "subgroup_size",
  ],
  compute: [
    "local_invocation_id",
    "local_invocation_index",
    "global_invocation_id",
    "workgroup_id",
    "num_workgroups",
    "subgroup_invocation_id",
    "subgroup_size",
    "subgroup_id",
    "num_subgroups",
  ],
};

function enclosingStage(
  sourceFile: SourceFile,
  offset: number,
): string | undefined {
  let node: Node | undefined = nodeAtPosition(sourceFile, offset);
  while (node !== undefined && !isParameterDeclaration(node))
    node = node.parent;
  const owner = node?.parent;
  return owner !== undefined && isFunctionDeclaration(owner)
    ? stageOf(owner, sourceFile)
    : undefined;
}

export function isBuiltinIdLiteral(literal: Node): boolean {
  if (isBuiltinTypeLiteral(literal)) return true;
  const call = literal.parent;
  return (
    isStringLiteralLikeNode(literal) &&
    isCallExpression(call) &&
    isIdentifier(call.expression) &&
    call.expression.text === "builtin" &&
    call.arguments[0] === literal
  );
}

function builtinItem(name: string): TypeshadeCompletionItem {
  const documentation = BUILTIN_DOCS[name];
  return {
    label: name,
    kind: "builtin",
    detail: "WGSL builtin",
    ...(documentation === undefined ? {} : { documentation }),
  };
}

export function builtinIdCompletions(
  sourceFile: SourceFile,
  literal: Node,
  offset: number,
): TypeshadeCompletionItem[] {
  const stage = enclosingStage(sourceFile, offset);
  const allowed =
    (stage === undefined ? undefined : BUILTINS_BY_STAGE[stage]) ??
    WGSL_BUILTIN_NAMES;
  const prefix = sourceFile.text.slice(
    literal.getStart(sourceFile) + 1,
    offset,
  );
  return allowed.filter((name) => name.startsWith(prefix)).map(builtinItem);
}
