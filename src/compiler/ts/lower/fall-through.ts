import ts from 'typescript';
import type { Stmt } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import {
  alwaysReturns,
  endsInEndlessLoop,
  reachesEndOnlyThroughDiscard,
} from '../../../core/passes/lint/rules/all-paths-return.js';
import { TS_CODES } from '../codes.js';
import { ENDLESS_LOOP_TAIL, FALL_THROUGH_TAIL, leavesBodyShort } from '../fall-through-refusal.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import {
  absentOf,
  isOptional,
  optionalInner,
  zeroOfInner,
  logicalTypeKey as typeKey,
} from '../optional.js';
import { pushDiag } from './push-diag.js';

export function closeFallThrough(
  body: Stmt[],
  result: ShaderType,
  name: string,
  node: ts.FunctionLikeDeclaration,
  isConstructor: boolean,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] {
  if (node.body === undefined || !ts.isBlock(node.body) || isConstructor) return body;
  if (alwaysReturns(body)) {
    if (typeKey(result) === 'void' || !reachesEndOnlyThroughDiscard(body)) return body;
    const inner = isOptional(result) ? optionalInner(result)! : result;
    const value = isOptional(result)
      ? absentOf(result, inner, (n) => scope.structByName(n))
      : zeroOfInner(result, (n) => scope.structByName(n));
    return [...body, { s: 'return', expr: value }];
  }
  if (isOptional(result)) {
    const inner = optionalInner(result)!;
    return [...body, { s: 'return', expr: absentOf(result, inner, (n) => scope.structByName(n)) }];
  }
  if (typeKey(result) !== 'void' && !leavesBodyShort(node)) {
    pushDiag(
      diagnostics,
      sourceFile,
      node.type ?? node.name ?? node,
      `Function "${name}" returns ${authorTypeText(result)} ${endsInEndlessLoop(body) ? ENDLESS_LOOP_TAIL : FALL_THROUGH_TAIL}`,
      TS_CODES.RETURN_SHAPE,
    );
  }
  return body;
}
