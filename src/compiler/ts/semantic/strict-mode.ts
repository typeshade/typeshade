import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type { Identifier, Node } from 'typescript/ast';
import {
  isArrayBindingPattern,
  isBindingElement,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isModuleBlock,
  isObjectBindingPattern,
  isParameterDeclaration,
  isSourceFile,
  isVariableDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { isResourceCall } from '../bindings.js';
import { isOverrideType } from '../overrides.js';

export const STRICT_MODE_NAMES: ReadonlySet<string> = new Set(['eval', 'arguments']);

export function strictModeBinding(node: Node): { name: Identifier; message: string } | undefined {
  const name =
    isParameterDeclaration(node) ||
    isVariableDeclaration(node) ||
    isBindingElement(node) ||
    isFunctionDeclaration(node) ||
    isFunctionExpression(node)
      ? node.name
      : undefined;
  if (name === undefined || !isIdentifier(name) || !STRICT_MODE_NAMES.has(name.text)) {
    return undefined;
  }
  const noun = bindingNoun(node);
  return {
    name,
    message:
      `"${name.text}" is reserved in ECMAScript's strict mode, which every "use typeshade" ` +
      `file is in, so ${/^[aeiou]/.test(noun) ? 'an' : 'a'} ${noun} of that name cannot be ` +
      `declared. Rename it.`,
  };
}

function bindingNoun(node: Node): string {
  if (isFunctionDeclaration(node) || isFunctionExpression(node)) return 'function';
  let at = node;
  while (isBindingElement(at) || isObjectBindingPattern(at) || isArrayBindingPattern(at)) {
    at = at.parent;
  }
  if (isParameterDeclaration(at)) return 'parameter';
  const statement = at.parent.parent;
  if (
    !isVariableDeclaration(at) ||
    !isVariableStatement(statement) ||
    !(isSourceFile(statement.parent) || isModuleBlock(statement.parent))
  ) {
    return 'local';
  }
  if ((at.parent.flags & NodeFlags.Const) === 0) return 'module variable';
  const declared = statement.modifiers?.some((m) => m.kind === SyntaxKind.DeclareKeyword);
  if (declared === true || (at.initializer !== undefined && isResourceCall(at.initializer))) {
    return 'binding';
  }
  return isOverrideType(at.type) ? 'override' : 'module constant';
}
