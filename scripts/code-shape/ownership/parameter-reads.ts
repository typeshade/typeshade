import type {
  ArrowFunction,
  Declaration,
  FunctionDeclaration,
  FunctionExpression,
  Identifier,
  Node,
  ObjectBindingPattern,
  ParameterDeclaration,
} from 'typescript/ast';
import {
  isBindingElement,
  isElementAccessExpression,
  isIdentifier,
  isObjectBindingPattern,
  isPropertyAccessExpression,
  isShorthandPropertyAssignment,
  isStringLiteral,
  isStringLiteralLikeNode,
  isTypeNode,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { SymbolFlags } from 'typescript/sync';
import type { Checker, Symbol } from 'typescript/sync';

export type FunctionNode = FunctionDeclaration | ArrowFunction | FunctionExpression;

function isNameSlot(id: Identifier): boolean {
  const parent = id.parent;
  if (isBindingElement(parent) && parent.propertyName === id) return true;
  if (isShorthandPropertyAssignment(parent)) return false;
  return 'name' in parent && parent.name === id;
}

function bindingMembers(pattern: ObjectBindingPattern): string[] | undefined {
  const names: string[] = [];
  for (const element of pattern.elements) {
    if (element.dotDotDotToken !== undefined) return undefined;
    const key = element.propertyName ?? element.name;
    if (key === undefined || (!isIdentifier(key) && !isStringLiteral(key))) return undefined;
    names.push(key.text);
  }
  return names;
}

function memberOfUse(id: Identifier): string[] | undefined {
  const parent = id.parent;
  if (isPropertyAccessExpression(parent) && parent.expression === id) return [parent.name.text];
  if (isElementAccessExpression(parent) && parent.expression === id) {
    const key = parent.argumentExpression;
    return isStringLiteralLikeNode(key) ? [key.text] : undefined;
  }
  if (
    isVariableDeclaration(parent) &&
    parent.initializer === id &&
    isObjectBindingPattern(parent.name)
  ) {
    return bindingMembers(parent.name);
  }
  return undefined;
}

function isOutside(declaration: Declaration, fn: FunctionNode): boolean {
  const inside =
    declaration.getSourceFile() === fn.getSourceFile() &&
    declaration.pos >= fn.pos &&
    declaration.end <= fn.end;
  return !inside && !declaration.getSourceFile().isDeclarationFile;
}

export function membersReadOnly(
  checker: Checker,
  fn: FunctionNode,
  parameter: ParameterDeclaration,
): string[] | undefined {
  const members = new Set<string>();
  let clean = true;
  let parameterSymbol: Symbol | undefined;
  if (isObjectBindingPattern(parameter.name)) {
    const names = bindingMembers(parameter.name);
    if (names === undefined) return undefined;
    names.forEach((name) => members.add(name));
  } else {
    parameterSymbol = checker.getSymbolAtLocation(parameter.name);
  }
  const reach = (id: Identifier): void => {
    if (isNameSlot(id)) return;
    const symbol = isShorthandPropertyAssignment(id.parent)
      ? checker.getShorthandAssignmentValueSymbol(id.parent)
      : checker.getSymbolAtLocation(id);
    if (symbol === undefined) return;
    if (symbol === parameterSymbol) {
      const used = memberOfUse(id);
      if (used === undefined) clean = false;
      else used.forEach((name) => members.add(name));
      return;
    }
    if (symbol.flags & SymbolFlags.Alias) {
      clean = false;
      return;
    }
    const declarations = symbol.declarations.flatMap((handle) => handle.resolve() ?? []);
    if (declarations.some((declaration) => isOutside(declaration, fn))) clean = false;
  };
  const visit = (node: Node): void => {
    if (isTypeNode(node)) return;
    if (isIdentifier(node)) reach(node);
    else node.forEachChild(visit);
  };
  if (fn.body !== undefined) visit(fn.body);
  return clean && members.size > 0 ? [...members].sort() : undefined;
}
