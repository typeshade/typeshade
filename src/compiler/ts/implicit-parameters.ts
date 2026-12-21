import { SyntaxKind } from 'typescript/ast';
import type {
  Expression,
  Identifier,
  ParameterDeclaration,
  SignatureDeclaration,
} from 'typescript/ast';
import {
  isIdentifier,
  isNumericLiteral,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
import { f32T, type ShaderType, typeKey } from '../../core/ir/types.js';
import { decidedType, inCopy } from './use-inference.js';

export const isImplicitParameter = (p: ParameterDeclaration): boolean =>
  isIdentifier(p.name) &&
  p.dotDotDotToken === undefined &&
  p.questionToken === undefined &&
  (p.type === undefined || p.type.kind === SyntaxKind.NumberKeyword);

export const implicitParameterName = (p: ParameterDeclaration): string =>
  `number ${(p.name as Identifier).text}`;

export const implicitParameterNames = (node: SignatureDeclaration): string[] =>
  node.parameters.filter(isImplicitParameter).map(implicitParameterName);

export function writesFlexibleNumber(arg: Expression): boolean {
  if (isParenthesizedExpression(arg)) return writesFlexibleNumber(arg.expression);
  if (isPrefixUnaryExpression(arg)) return writesFlexibleNumber(arg.operand);
  return isNumericLiteral(arg) && /^\d+$/.test(arg.text);
}

export const openWidthName = (name: string): string => `open ${name}`;

const copyTags = new WeakMap<object, string>();

export const copyTagOf = (bound: object): string | undefined => copyTags.get(bound);

export function widthsOfImplicitParameters(
  decl: SignatureDeclaration,
  args: readonly Expression[],
  argTypes: readonly (ShaderType | undefined)[],
  out: Map<string, ShaderType>,
): void {
  const typed = new Map<string, ShaderType>();
  const flexible: string[] = [];
  for (const [i, p] of decl.parameters.entries()) {
    if (!isImplicitParameter(p)) continue;
    const actual = argTypes[i];
    const arg = args[i];
    if (actual === undefined || arg === undefined) continue;
    if (writesFlexibleNumber(arg)) flexible.push(implicitParameterName(p));
    else typed.set(implicitParameterName(p), actual);
  }
  for (const [name, type] of typed) out.set(name, type);
  const peers = [...new Set([...typed.values()].map(typeKey))];
  for (const name of implicitParameterNames(decl))
    if (!out.has(name) && !flexible.includes(name)) out.set(name, f32T);
  if (peers.length === 1) {
    for (const name of flexible) out.set(name, [...typed.values()][0]!);
    return;
  }
  if (flexible.length === 0) return;
  const others = [...out]
    .filter(([name]) => !flexible.includes(name))
    .map(([name, type]) => `${name}=${typeKey(type)}`)
    .sort();
  const tag = `${String(decl.pos)}:${others.join(',')}`;
  copyTags.set(out, tag);
  for (const name of flexible) {
    const parameter = decl.parameters.find(
      (p) => isImplicitParameter(p) && implicitParameterName(p) === name,
    )!;
    const decided = inCopy(tag, () => decidedType(decl.getSourceFile(), parameter));
    out.set(name, decided ?? f32T);
    out.set(openWidthName(name), f32T);
  }
}

export const takesWidthCopies = (node: SignatureDeclaration): boolean =>
  implicitParameterNames(node).length > 0 &&
  node.parameters.every((p) => p.questionToken === undefined);
