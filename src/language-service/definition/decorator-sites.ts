import type { Decorator, Node } from 'typescript/ast';
import {
  isCallExpression,
  isFunctionDeclaration,
  isIdentifier,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { SymbolFlags } from 'typescript/sync';
import type { ProgramView } from '../session/program-view.js';
import { isTypeOnlyDeclaration } from './declaration-kinds.js';
import { siteOfDeclaration, type DefinitionSite } from './definition-site.js';

function takesTargetFirst(declaration: Node): boolean {
  if (!isFunctionDeclaration(declaration)) return false;
  const first = declaration.parameters[0];
  return first !== undefined && isIdentifier(first.name) && first.name.text === 'target';
}

export function decoratorSitesAt(
  view: ProgramView,
  decorator: Decorator,
  offset: number,
): readonly DefinitionSite[] {
  const call = isCallExpression(decorator.expression) ? decorator.expression : undefined;
  const callee = call === undefined ? decorator.expression : call.expression;
  if (call !== undefined && offset > callee.getEnd()) return [];
  const identifier = isPropertyAccessExpression(callee) ? callee.name : callee;
  let symbol = view.checker.getSymbolAtLocation(identifier);
  if (symbol !== undefined && symbol.flags & SymbolFlags.Alias) {
    symbol = view.checker.getAliasedSymbol(symbol);
  }
  const declarations = (symbol?.declarations ?? [])
    .flatMap((handle) => handle.resolve(view.project) ?? [])
    .filter((d) => !isTypeOnlyDeclaration(d));
  const byForm = declarations.filter((d) => takesTargetFirst(d) === (call === undefined));
  return (byForm.length > 0 ? byForm : declarations).map(siteOfDeclaration);
}
