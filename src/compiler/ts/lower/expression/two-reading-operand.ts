import { SyntaxKind } from 'typescript/ast';
import type { BinaryExpression } from 'typescript/ast';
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

export function refuseTwoReadingOperand(
  node: BinaryExpression,
  left: Expr,
  right: Expr,
  site: QuotientSite,
  scope: LoweringScope,
): boolean {
  const { sourceFile, diagnostics } = site;
  const opKind = node.operatorToken.kind;
  const resolve = (n: string) => scope.resolveIr(n);
  for (const [e, other, n, m] of [
    [left, right, node.left, node.right],
    [right, left, node.right, node.left],
  ] as const) {
    const readings = readingsOf(e, resolve) ?? twoReadingsOf(n);
    if (readings === undefined) continue;
    if (opKind === SyntaxKind.GreaterThanGreaterThanToken && n !== node.left) continue;
    const otherType = typeKey(other.type);
    const typedOther = !isKindlessBitwise(other) && !writtenIntegerOperand(m);
    const folds =
      kindlessReadings(e) !== undefined &&
      (opKind === SyntaxKind.SlashToken ||
        opKind === SyntaxKind.PercentToken ||
        opKind === SyntaxKind.GreaterThanGreaterThanToken) &&
      !typedOther;
    if (folds) continue;
    const peer = typedOther && opKind !== SyntaxKind.GreaterThanGreaterThanToken && otherType;
    const shown = peer === 'i32' ? pastI32Readings(n, readings) : readings;
    if (shown === undefined || peer === 'f32') continue;
    if (
      opKind === SyntaxKind.SlashToken &&
      !typedOther &&
      e.op === 'varref' &&
      kindlessDeclaration(resolve(e.name)) !== undefined
    ) {
      holdReadings(site, n, readings, typeKey(e.type) === 'u32');
      continue;
    }
    retractKindlessRefusal(e);
    refuseTwoReadings(sourceFile, diagnostics, {
      node: n,
      operation: node,
      operator: node.operatorToken.getText(sourceFile),
      readings: shown,
      ...(typedOther && otherType === 'u32' ? { peer: 'u32' as const } : {}),
      target: false,
    });
    return true;
  }
  return false;
}
