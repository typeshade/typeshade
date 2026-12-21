import { ts } from '../../api/index.js';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { LoweringScope } from '../../context.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { mapTsTypeToShaderType, writesRefusedType } from '../../type-map.js';
import { pushClaimMismatch } from '../../tagged/narrow.js';
import { lowerClaimedDowncast } from '../../tagged/checked-cast.js';
import { lowerExpression } from '../expression.js';

export function lowerTypeClaim(
  node: ts.Expression,
  typeNode: ts.TypeNode,
  keyword: 'as' | 'satisfies',
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  contextual: ShaderType | undefined,
): Expr | undefined {
  const operand = (node as ts.AsExpression | ts.SatisfiesExpression | ts.TypeAssertion).expression;
  const isConst =
    ts.isTypeReferenceNode(typeNode) &&
    ts.isIdentifier(typeNode.typeName) &&
    typeNode.typeName.text === 'const';
  const claimed = isConst ? undefined : mapTsTypeToShaderType(typeNode, sourceFile, /* quiet */ []);
  if (claimed === undefined && writesRefusedType(typeNode, sourceFile)) return undefined;
  const lowered = lowerExpression(operand, sourceFile, scope, diagnostics, claimed ?? contextual);
  if (!lowered || claimed === undefined) return lowered;
  const checked = lowerClaimedDowncast(keyword, lowered, claimed, node, sourceFile, scope);
  if (checked !== undefined) return checked;
  if (typeKey(lowered.type) !== typeKey(claimed)) {
    pushClaimMismatch(node, typeNode, keyword, lowered, sourceFile, diagnostics);
    return undefined;
  }
  return lowered;
}
