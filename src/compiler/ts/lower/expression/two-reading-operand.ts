import { SyntaxKind } from 'typescript/ast';
import type { Expression, SourceFile } from 'typescript/ast';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { Expr } from '../../../../core/ir/nodes.js';
import { refuseTwoReadings, twoReadingsOf } from '../../abstract-const.js';
import type { LoweringScope } from '../../context.js';
import {
  isKindlessBitwise,
  kindlessDeclaration,
  kindlessReadings,
  readingsOf,
  retractKindlessRefusal,
} from '../../lit-coerce.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { holdReadings, pastI32Readings, type QuotientSite } from '../integer-quotient.js';
import { writtenIntegerOperand } from './operand-reads.js';
import { isLiteralOne, type LiteralOne } from '../../abstract-const/literal-one.js';
import type { BinaryParts } from './binary-parts.js';

const writtenInteger = (operand: Expression | LiteralOne): boolean =>
  isLiteralOne(operand) || writtenIntegerOperand(operand);

export function refuseTwoReadingOperand(
  parts: BinaryParts,
  left: Expr,
  right: Expr,
  said: { readonly sourceFile: SourceFile; readonly diagnostics: TsCompilerDiagnostic[] },
  quotient: QuotientSite | undefined,
  scope: LoweringScope,
): boolean {
  const { sourceFile, diagnostics } = said;
  const opKind = parts.operator;
  const resolve = (n: string) => scope.resolveIr(n);
  for (const [e, other, n, m] of [
    [left, right, parts.left, parts.right],
    [right, left, parts.right, parts.left],
  ] as const) {
    if (isLiteralOne(n)) continue;
    const readings = readingsOf(e, resolve) ?? twoReadingsOf(n);
    if (readings === undefined) continue;
    if (opKind === SyntaxKind.GreaterThanGreaterThanToken && n !== parts.left) continue;
    const otherType = typeKey(other.type);
    const typedOther = !isKindlessBitwise(other) && !writtenInteger(m);
    const folds =
      kindlessReadings(e) !== undefined &&
      (opKind === SyntaxKind.SlashToken ||
        opKind === SyntaxKind.PercentToken ||
        opKind === SyntaxKind.GreaterThanGreaterThanToken) &&
      !typedOther;
    if (folds) continue;
    const peer = typedOther && opKind !== SyntaxKind.GreaterThanGreaterThanToken && otherType;
    const shown = peer === 'i32' ? pastI32Readings(n, readings) : readings;
    if (shown === undefined || peer === 'f32' || peer === 'f64') continue;
    if (
      opKind === SyntaxKind.SlashToken &&
      !typedOther &&
      e.op === 'varref' &&
      kindlessDeclaration(resolve(e.name)) !== undefined &&
      quotient !== undefined
    ) {
      holdReadings(quotient, n, readings, typeKey(e.type) === 'u32');
      continue;
    }
    retractKindlessRefusal(e);
    refuseTwoReadings(sourceFile, diagnostics, {
      node: n,
      operation: parts.site,
      operator: parts.operatorText,
      readings: shown,
      ...(typedOther && otherType === 'u32' ? { peer: 'u32' as const } : {}),
      target: false,
    });
    return true;
  }
  return false;
}
