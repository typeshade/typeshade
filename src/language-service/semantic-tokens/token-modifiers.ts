import { ModifierFlags, NodeFlags, SyntaxKind } from "typescript/ast";
import type { Declaration, Identifier } from "typescript/ast";
import { isBindingElement } from "typescript/ast/is";
import {
  getCombinedModifierFlags,
  getCombinedNodeFlags,
} from "typescript/ast/utils";
import { SymbolFlags } from "typescript/sync";
import type { NodeHandle, Symbol } from "typescript/sync";
import type { ProgramView } from "../session/program-view.js";
import type { TypeshadeSemanticTokenModifier } from "../types.js";
import { kindOfDeclarationKind, type SymbolTokenKind } from "./token-kinds.js";

const CAN_BE_READONLY: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.VariableDeclaration,
  SyntaxKind.BindingElement,
  SyntaxKind.PropertyDeclaration,
  SyntaxKind.PropertySignature,
  SyntaxKind.Parameter,
]);

function declaresIdentifier(
  identifier: Identifier,
  firstKind: SymbolTokenKind,
): boolean {
  const parent = identifier.parent;
  const named = (parent as { name?: unknown }).name === identifier;
  return (
    named &&
    (isBindingElement(parent) ||
      kindOfDeclarationKind(parent.kind) === firstKind)
  );
}

function isReadonly(
  view: ProgramView,
  symbol: Symbol,
  handle: NodeHandle<Declaration>,
): boolean {
  if (symbol.flags & SymbolFlags.EnumMember) return true;
  if (!CAN_BE_READONLY.has(handle.kind)) return false;
  const declaration = handle.resolve(view.project);
  return (
    declaration !== undefined &&
    ((getCombinedModifierFlags(declaration) & ModifierFlags.Readonly) !== 0 ||
      (getCombinedNodeFlags(declaration) & NodeFlags.Const) !== 0)
  );
}

export function modifiersOf(
  view: ProgramView,
  symbol: Symbol,
  identifier: Identifier,
  firstKind: SymbolTokenKind,
  finalKind: SymbolTokenKind,
): TypeshadeSemanticTokenModifier[] {
  const modifiers: TypeshadeSemanticTokenModifier[] = [];
  if (declaresIdentifier(identifier, firstKind)) modifiers.push("declaration");
  const handle = symbol.valueDeclaration;
  if (
    handle !== undefined &&
    finalKind !== "class" &&
    finalKind !== "interface" &&
    isReadonly(view, symbol, handle)
  ) {
    modifiers.push("readonly");
  }
  return modifiers;
}
