import ts from 'typescript';
import { f32T, type ShaderType, typeKey } from '../../core/ir/types.js';

export const isImplicitParameter = (p: ts.ParameterDeclaration): boolean =>
  ts.isIdentifier(p.name) &&
  p.dotDotDotToken === undefined &&
  p.questionToken === undefined &&
  (p.type === undefined || p.type.kind === ts.SyntaxKind.NumberKeyword);

export const implicitParameterName = (p: ts.ParameterDeclaration): string =>
  `number ${(p.name as ts.Identifier).text}`;

export const implicitParameterNames = (node: ts.SignatureDeclaration): string[] =>
  node.parameters.filter(isImplicitParameter).map(implicitParameterName);

export function writesFlexibleNumber(arg: ts.Expression): boolean {
  if (ts.isParenthesizedExpression(arg)) return writesFlexibleNumber(arg.expression);
  if (ts.isPrefixUnaryExpression(arg)) return writesFlexibleNumber(arg.operand);
  return ts.isNumericLiteral(arg) && /^\d+$/.test(arg.text);
}

export function widthsOfImplicitParameters(
  decl: ts.SignatureDeclaration,
  args: readonly ts.Expression[],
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
  const peer = peers.length === 1 ? [...typed.values()][0]! : f32T;
  for (const name of flexible) out.set(name, peer);
  for (const name of implicitParameterNames(decl)) if (!out.has(name)) out.set(name, f32T);
}
