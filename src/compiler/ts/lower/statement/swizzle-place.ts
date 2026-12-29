import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isElementAccessExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { fieldLanes, isSwizzle, isVectorType, SWIZZLE_NAME } from '../../../../core/ir/lanes.js';
import type { Expr } from '../../../../core/ir/nodes.js';
import { u32T } from '../../../../core/ir/types.js';
import { TS_CODES } from '../../codes.js';
import type { LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { peek } from '../peek.js';
import { pushDiag } from '../push-diag.js';

const repeatedIn = (names: string): string | undefined =>
  [...names].find((name, i) => names.indexOf(name) < i);

export function refuseRepeatedLane(
  target: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  let at: Node = target;
  while (
    isPropertyAccessExpression(at) ||
    isElementAccessExpression(at) ||
    isParenthesizedExpression(at)
  ) {
    const names =
      isPropertyAccessExpression(at) && SWIZZLE_NAME.test(at.name.text) ? at.name.text : '';
    const repeated = repeatedIn(names);
    if (repeated !== undefined && isVector(at.expression, sourceFile, scope)) {
      pushDiag(
        diagnostics,
        sourceFile,
        target,
        `Cannot assign to the swizzle ".${names}" — it names ".${repeated}" twice, so two ` +
          `writes would land on one component. Name each component once.`,
        TS_CODES.ASSIGN_TARGET,
      );
      return true;
    }
    at = at.expression;
  }
  return false;
}

function isVector(e: Expression, sourceFile: SourceFile, scope: LoweringScope): boolean {
  const type = peek(e, sourceFile, scope)?.type;
  return type !== undefined && isVectorType(type);
}

export function chosenLane(place: Extract<Expr, { op: 'index' }>): Expr {
  const { base: picked, idx } = place;
  if (!isSwizzle(picked)) return place;
  const { base } = picked;
  const outside = base.type.n;
  const lanes = [...fieldLanes(picked.field), outside];
  const table: Expr = {
    op: 'construct',
    type: { kind: 'array', elem: u32T, size: lanes.length },
    args: lanes.map((value): Expr => ({ op: 'lit', type: u32T, value })),
  };
  return { ...place, base, idx: { op: 'index', type: u32T, base: table, idx } };
}
