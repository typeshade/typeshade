import type { Declaration, Expression, Identifier } from 'typescript/ast';
import {
  isBindingElement,
  isIdentifier,
  isPropertyAccessExpression,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { SymbolFlags, type Symbol } from 'typescript/sync';
import type { ProgramView } from '../session/program-view.js';
import { ambientDeclarationsOf } from './ambient-declarations.js';

export interface BoundMember {
  readonly symbol: Symbol;
  readonly declarations: readonly Declaration[];
}

function accessedMember(view: ProgramView, value: Expression | undefined): Symbol | undefined {
  return value !== undefined && isPropertyAccessExpression(value)
    ? view.checker.getSymbolAtLocation(value.name)
    : undefined;
}

function destructuredMember(
  view: ProgramView,
  declaration: Declaration,
  key: Identifier,
): Symbol | undefined {
  return view.checker.getTypeAtLocation(declaration.parent).getProperty(key.text);
}

function memberOf(view: ProgramView, declaration: Declaration): Symbol | undefined {
  if (isVariableDeclaration(declaration)) return accessedMember(view, declaration.initializer);
  if (!isBindingElement(declaration)) return undefined;
  const key = declaration.propertyName ?? declaration.name;
  return key !== undefined && isIdentifier(key)
    ? destructuredMember(view, declaration, key)
    : undefined;
}

export function builtinMemberBoundTo(
  view: ProgramView,
  declarations: readonly Declaration[],
): BoundMember | undefined {
  const member = declarations.length === 1 ? memberOf(view, declarations[0]!) : undefined;
  if (member === undefined || !(member.flags & SymbolFlags.Method)) return undefined;
  const ambient = ambientDeclarationsOf(view, member);
  return ambient === undefined ? undefined : { symbol: member, declarations: ambient };
}
