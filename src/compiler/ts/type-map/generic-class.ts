import type { SourceFile, TypeNode, TypeReferenceNode } from 'typescript/ast';
import { structT } from '../../../core/ir/types.js';
import type { ShaderType } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { genericStructName } from '../generic-structs.js';
import { isCircularAliasSentence } from './circular-alias-sentence.js';
import { writesUndeclaredType } from '../type-map.js';

export function mapGenericClass(
  name: string,
  typeNode: TypeReferenceNode,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[] | undefined,
  mapArgument: (node: TypeNode, into: TsCompilerDiagnostic[]) => ShaderType | undefined,
): ShaderType | undefined {
  const said: TsCompilerDiagnostic[] = [];
  const instance = genericStructName(typeNode, sourceFile, (node) => mapArgument(node, said));
  if (instance !== undefined) return structT(instance);
  const circular = said.filter((d) => isCircularAliasSentence(d.message));
  diagnostics?.push(...circular);
  if (circular.length > 0) return undefined;
  if (typeNode.typeArguments?.some((a) => writesUndeclaredType(a, sourceFile))) return undefined;
  return structT(name);
}
