import { logicalTypeKey as typeKey } from '../../optional.js';
import { placeOf } from '../place-of.js';
import type { Expression, SourceFile, StringLiteralLikeNode } from 'typescript/ast';
import { isBinaryExpression, isNumericLiteral, isPrefixUnaryExpression } from 'typescript/ast/is';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { authorTypeText } from '../../context.js';
import type { BinaryParts } from './binary-parts.js';
import { pushDiag } from '../push-diag.js';
import { TS_CODES } from '../../codes.js';
import { keyTypeText, keysOf, sameKeys } from '../../key-types.js';
import { skipParens } from './parentheses.js';
import { isEqualityOperator } from './operators.js';

export function keyLiteral(
  node: StringLiteralLikeNode,
  t: ShaderType,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const keys = keysOf(t)!;
  const id = keys.indexOf(node.text);
  if (id < 0) {
    const p = node.parent;
    const at =
      isBinaryExpression(p) && isEqualityOperator(p.operatorToken.kind) ? p : placeOf(node);
    pushDiag(
      diagnostics,
      sourceFile,
      at,
      `${JSON.stringify(node.text)} is not a member of ${keyTypeText(keys)}, so it has no id ` +
        `there. Write one of the members.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  return { op: 'lit', type: t, value: id };
}

export function refuseKeyOperands(
  parts: BinaryParts,
  a: ShaderType,
  b: ShaderType,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const ka = keysOf(a);
  const kb = keysOf(b);
  if (ka === undefined && kb === undefined) return false;
  const op = parts.operatorText;
  if (!isEqualityOperator(parts.operator)) {
    const keys = (ka ?? kb)!;
    pushDiag(
      diagnostics,
      sourceFile,
      parts.site,
      `A value of ${keyTypeText(keys)} is one of its members, and "${op}" has nothing to do ` +
        `with one: compare it with === or !==, or switch over it.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return true;
  }
  if (ka !== undefined && kb !== undefined && sameKeys(ka, kb)) return false;
  const text = (t: ShaderType): string => {
    const k = keysOf(t);
    return k === undefined ? authorTypeText(t) : keyTypeText(k);
  };
  pushDiag(
    diagnostics,
    sourceFile,
    parts.site,
    `"${op}" compares ${text(a)} with ${text(b)}, and the two have no value in common. ` +
      `Compare a key with a member of its own union.`,
    TS_CODES.TYPE_MISMATCH,
  );
  return true;
}

export const isNumberLiteral = (e: Expression): boolean =>
  isNumericLiteral(e) || (isPrefixUnaryExpression(e) && isNumericLiteral(skipParens(e.operand)));

export function keysDisagree(want: ShaderType | undefined, got: ShaderType): boolean {
  if (want === undefined || typeKey(want) !== 'u32' || typeKey(got) !== 'u32') return false;
  const kw = keysOf(want);
  const kg = keysOf(got);
  if (kw === undefined && kg === undefined) return false;
  return kw === undefined || kg === undefined || !sameKeys(kw, kg);
}

export function keyMismatchSentence(
  text: string,
  want: ShaderType,
  got: ShaderType | undefined,
): string {
  const kw = keysOf(want);
  const kg = got === undefined ? undefined : keysOf(got);
  const gotText =
    kg !== undefined ? keyTypeText(kg) : got !== undefined ? authorTypeText(got) : 'a number';
  if (kw !== undefined) {
    return (
      `"${text}" is ${gotText}, and a place of ${keyTypeText(kw)} holds one of its members. ` +
      `Write a member as a string.`
    );
  }
  return (
    `"${text}" is ${gotText}, a key and not a number, and this place is ` +
    `${authorTypeText(want)}. Compare it with a member, or switch over it.`
  );
}

export function refuseKeyMismatch(
  value: Expr,
  node: Expression,
  contextual: ShaderType | undefined,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (!keysDisagree(contextual, value.type)) return false;
  pushDiag(
    diagnostics,
    sourceFile,
    placeOf(node),
    keyMismatchSentence(node.getText(sourceFile), contextual!, value.type),
    TS_CODES.TYPE_MISMATCH,
  );
  return true;
}
