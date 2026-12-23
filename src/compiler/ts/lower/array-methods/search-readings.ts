import type { CallExpression, Expression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import { elementTwoReadingsOf, refuseTwoReadings, twoReadingsOf } from '../../abstract-const.js';
import type { LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { followOnsOf } from '../../abstract-const/readings-refusals.js';
import { TS_CODES } from '../../codes.js';
import { readingsOf, retractKindlessRefusal } from '../../lit-coerce.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { pastI32Readings } from '../integer-quotient.js';
import { push } from './push.js';

export interface SearchSite {
  readonly call: CallExpression;
  readonly receiver: Expression;
  readonly arg: Expression;
  readonly value: Expr;
  readonly shown: string;
  readonly recvText: string;
}

export function refuseSearchReadings(
  site: SearchSite,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const elements = elementTwoReadingsOf(site.receiver);
  if (elements !== undefined) {
    const what =
      elements.unproven === true || typeKey(site.value.type) === 'i32'
        ? `The compiler cannot prove that the u32 bits and the TypeScript value of the elements ` +
          `of "${site.recvText}" agree`
        : `An element of "${site.recvText}" is ${String(elements.u32)} on its u32 bits and ` +
          `${String(elements.ts)} in TypeScript`;
    push(
      diagnostics,
      sourceFile,
      site.receiver,
      `${what}, so "${site.shown}" does not say which value it compares. Write u32(…) or ` +
        `i32(…) around the elements of "${site.recvText}" to choose their value.`,
      TS_CODES.TYPE_MISMATCH,
    );
    let list = followOnsOf.get(sourceFile);
    if (list === undefined) followOnsOf.set(sourceFile, (list = []));
    list.push({ node: site.receiver, diagnostic: diagnostics[diagnostics.length - 1]! });
    return true;
  }
  const own = readingsOf(site.value, (n) => scope.resolveIr(n)) ?? twoReadingsOf(site.arg);
  const argReadings =
    own !== undefined && typeKey(site.value.type) === 'i32' ? pastI32Readings(site.arg, own) : own;
  if (argReadings !== undefined) {
    retractKindlessRefusal(site.value);
    refuseTwoReadings(sourceFile, diagnostics, {
      node: site.arg,
      operation: site.call,
      operator: site.shown,
      readings: argReadings,
      target: false,
    });
    return true;
  }
  return false;
}
