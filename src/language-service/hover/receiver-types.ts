import {
  SyntaxKind,
  type CallExpression,
  type ClassDeclaration,
  type Expression,
  type ExpressionWithTypeArguments,
  type TypeParameterDeclaration,
} from 'typescript/ast';
import {
  isClassDeclaration,
  isConstructorDeclaration,
  isExpressionWithTypeArguments,
  isIdentifier,
  isNewExpression,
  isPropertyAccessExpression,
  isTypeReferenceNode,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { ObjectFlags, SymbolFlags, type Symbol, type TypeReference } from 'typescript/sync';
import { spellTypeNode, type BoundTypes } from '../quick-info/type-node-text.js';
import { siteKey } from '../references/symbol-references.js';
import type { ProgramView } from '../session/program-view.js';
import { checkerTypeName } from './checker-type.js';
import { LITERAL, operandType } from './operand-type.js';

function classOf(view: ProgramView, symbol: Symbol | undefined): ClassDeclaration | undefined {
  if (symbol === undefined) return undefined;
  const target =
    (symbol.flags & SymbolFlags.Alias) === 0 ? symbol : view.checker.getAliasedSymbol(symbol);
  return target.declarations
    .map((handle) => handle.resolve(view.project))
    .find((d): d is ClassDeclaration => d !== undefined && isClassDeclaration(d));
}

function extendedBy(declaration: ClassDeclaration): ExpressionWithTypeArguments | undefined {
  const clause = declaration.heritageClauses?.find((c) => c.token === SyntaxKind.ExtendsKeyword);
  const written = clause?.types[0];
  return written !== undefined && isExpressionWithTypeArguments(written) ? written : undefined;
}

function passedUp(
  base: readonly TypeParameterDeclaration[],
  heritage: ExpressionWithTypeArguments,
  derived: readonly TypeParameterDeclaration[],
  bound: BoundTypes,
): Map<string, string> {
  const unbound = new Set(derived.map((p) => p.name.text).filter((name) => !bound.has(name)));
  const passed = new Map<string, string>();
  heritage.typeArguments?.forEach((argument, i) => {
    const name = base[i]?.name.text;
    const text = spellTypeNode(argument, bound);
    if (name !== undefined && !unbound.has(text)) passed.set(name, text);
  });
  return passed;
}

function constructedFrom(
  view: ProgramView,
  receiver: Expression,
  name: string,
): string | undefined {
  if (isIdentifier(receiver)) {
    const declaration = view.checker
      .getSymbolAtLocation(receiver)
      ?.valueDeclaration?.resolve(view.project);
    const initializer =
      declaration && isVariableDeclaration(declaration) ? declaration.initializer : undefined;
    return initializer && constructedFrom(view, initializer, name);
  }
  if (!isNewExpression(receiver)) return undefined;
  const built = classOf(view, view.checker.getSymbolAtLocation(receiver.expression));
  const constructor = built?.members.find(isConstructorDeclaration);
  const at = constructor?.parameters.findIndex(
    ({ type }) =>
      type !== undefined &&
      isTypeReferenceNode(type) &&
      isIdentifier(type.typeName) &&
      type.typeName.text === name,
  );
  const argument = at === undefined ? undefined : receiver.arguments?.[at];
  return argument && operandType(view, argument) === LITERAL ? 'f32' : undefined;
}

export function receiverTypes(
  view: ProgramView,
  call: CallExpression,
  owner: ClassDeclaration,
): BoundTypes {
  const callee = call.expression;
  if (!isPropertyAccessExpression(callee)) return new Map();
  const { checker } = view;
  const receiver = checker.getTypeAtLocation(callee.expression);
  let declaration = classOf(view, receiver.getSymbol());
  let bound = new Map<string, string>();
  if (((receiver as TypeReference).objectFlags & ObjectFlags.Reference) !== 0) {
    checker.getTypeArguments(receiver as TypeReference).forEach((type, i) => {
      const name = declaration?.typeParameters?.[i]?.name.text;
      const text =
        checkerTypeName(view, type, call) ??
        (name === undefined ? undefined : constructedFrom(view, callee.expression, name));
      if (name !== undefined && text !== undefined && text !== name) bound.set(name, text);
    });
  }
  const seen = new Set<string>();
  while (declaration !== undefined && siteKey(declaration) !== siteKey(owner)) {
    if (seen.has(siteKey(declaration))) break;
    seen.add(siteKey(declaration));
    const heritage = extendedBy(declaration);
    if (heritage === undefined) break;
    const base = classOf(view, checker.getSymbolAtLocation(heritage.expression));
    bound = passedUp(base?.typeParameters ?? [], heritage, declaration.typeParameters ?? [], bound);
    declaration = base;
  }
  return bound;
}
