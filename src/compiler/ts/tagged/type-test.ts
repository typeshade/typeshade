import { SyntaxKind } from 'typescript/ast';
import type { BinaryExpression, SourceFile } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { pushDiag } from '../lower/class-methods/push-diag.js';
import { tagEligible } from './eligible.js';
import { tagTest } from './convert.js';
import { classTested } from './lost-classes.js';
import { isTaggedBase, wantTag } from './state.js';
import { unionInstanceOf } from '../union/instance.js';

export function lowerTypeTest(
  node: BinaryExpression,
  refusal: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (node.operatorToken.kind === SyntaxKind.InstanceOfKeyword && isIdentifier(node.right)) {
    const tested = scope.structByName(node.right.text);
    const value =
      tested === undefined ? undefined : scope.lower.expression(node.left, sourceFile, scope, []);
    const held = value === undefined ? undefined : unionInstanceOf(value, tested, scope);
    if (held !== undefined) return held;
    if (tested !== undefined && value?.type.kind === 'struct') {
      const base = value.type.name;
      classTested(tested.name, sourceFile, scope);
      if (
        isTaggedBase(sourceFile, base) &&
        (base === tested.name ||
          scope.extendsStruct(tested.name, base) ||
          scope.extendsStruct(base, tested.name))
      )
        return tagTest(value, base, tested.name, scope);
      if (tagEligible(base, scope)) {
        wantTag(sourceFile, base);
        return undefined;
      }
    }
  }
  pushDiag(diagnostics, sourceFile, node, refusal, TS_CODES.UNSUPPORTED);
  return undefined;
}
