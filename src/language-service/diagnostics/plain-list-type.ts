import type { Node } from 'typescript/ast';
import {
  isElementAccessExpression,
  isExpression,
  isIdentifier,
  isPrivateIdentifier,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { SyntaxKind } from 'typescript/ast';
import { isObjectType, SymbolFlags } from 'typescript/sync';
import type { Checker, Symbol, Type } from 'typescript/sync';
import { directiveStatementOf } from '../../compiler/ts/directive-statement.js';
import { readAt } from './read-at.js';
import type { TypeshadeDiagnostic } from '../types.js';
import { ruleCodeOf } from './rule-code.js';
import type { DiagnosticFilterContext } from './types.js';

const isList = (type: Type): boolean =>
  type.getProperty('length') !== undefined && type.getProperty('map') !== undefined;

const HIDDEN: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.PrivateKeyword,
  SyntaxKind.ProtectedKeyword,
]);

function isPublic(property: Symbol): boolean {
  return property.declarations.every((handle) => {
    const declaration = handle.resolve() as
      { readonly name?: Node; readonly modifiers?: readonly Node[] } | undefined;
    if (declaration?.name !== undefined && isPrivateIdentifier(declaration.name)) return false;
    return declaration?.modifiers?.every((m) => !HIDDEN.has(m.kind)) ?? true;
  });
}

const isOptional = (property: Symbol): boolean => (property.flags & SymbolFlags.Optional) !== 0;

function fits(checker: Checker, source: Type, target: Type, open: Set<string>): boolean {
  const wanted = checker.getNonNullableType(target);
  if (isList(source) && isList(wanted)) return true;
  if (checker.isTypeAssignableTo(source, wanted)) return true;
  if (!isObjectType(source) || !isObjectType(wanted)) return false;
  const pair = `${String(source.id)}:${String(wanted.id)}`;
  if (isList(source) || isList(wanted) || open.has(pair)) return false;
  open.add(pair);
  const all = wanted.getProperties().every((property) => {
    if (!isPublic(property)) return false;
    const given = source.getProperty(property.name);
    if (given === undefined) return isOptional(property);
    if (isOptional(given) && !isOptional(property)) return false;
    const from = checker.getTypeOfSymbol(given);
    const to = checker.getTypeOfSymbol(property);
    return from !== undefined && to !== undefined && fits(checker, from, to, open);
  });
  open.delete(pair);
  return all;
}

const rootOf = (node: Node): Node =>
  isPropertyAccessExpression(node) || isElementAccessExpression(node)
    ? rootOf(node.expression)
    : node;

export function isPlainFileListType(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
): boolean {
  const code = ruleCodeOf(context, diagnostic);
  const checker = context.checker;
  if ((code !== 2345 && code !== 2322) || checker === undefined) return false;
  const read = readAt(context.sourceFile, diagnostic);
  const root = read === undefined ? undefined : rootOf(read);
  if (read === undefined || root === undefined || !isIdentifier(root)) return false;
  const local = checker.getSymbolAtLocation(root);
  if (local === undefined || (local.flags & SymbolFlags.Alias) === 0) return false;
  const declaration = checker.getAliasedSymbol(local).declarations[0]?.resolve();
  if (declaration === undefined) return false;
  if (directiveStatementOf(declaration.getSourceFile()) !== undefined) return false;
  const type = checker.getTypeAtLocation(read);
  if (type === undefined) return false;
  if (isList(type)) return true;
  const target = isExpression(read) ? checker.getContextualType(read) : undefined;
  return target !== undefined && fits(checker, type, target, new Set());
}
