import ts from 'typescript';
import type { Expr } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { pushDiag } from '../lower/class-methods/push-diag.js';
import { tagEligible } from './eligible.js';
import { tagTest } from './convert.js';
import { isTaggedBase, wantTag } from './state.js';

export function lowerTypeTest(
  node: ts.BinaryExpression,
  refusal: string,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (node.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword && ts.isIdentifier(node.right)) {
    const tested = scope.structByName(node.right.text);
    const value =
      tested === undefined ? undefined : scope.lower.expression(node.left, sourceFile, scope, []);
    if (tested !== undefined && value?.type.kind === 'struct') {
      const base = value.type.name;
      if (
        isTaggedBase(sourceFile, base) &&
        (base === tested.name ||
          scope.extendsStruct(tested.name, base) ||
          scope.extendsStruct(base, tested.name))
      )
        return tagTest(value, base, tested.name, scope);
      if (tagEligible(base, scope, sourceFile)) {
        wantTag(sourceFile, base);
        return undefined;
      }
    }
  }
  pushDiag(diagnostics, sourceFile, node, refusal, TS_CODES.UNSUPPORTED);
  return undefined;
}
