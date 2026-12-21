// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).

import { SyntaxKind } from 'typescript/ast';
import type { FunctionTypeNode, Node, SourceFile, TypeNode } from 'typescript/ast';
import type { ShaderType } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { makeDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { voidT } from '../../../core/ir/types.js';
import { functionValueT } from './registry.js';

export function mapFunctionTypeNode(
  node: FunctionTypeNode,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[] | undefined,
  mapOne: (type: TypeNode) => ShaderType | undefined,
): ShaderType | undefined {
  const text = node.getText(sourceFile);
  const refuse = (at: Node, why: string): undefined => {
    diagnostics?.push(
      makeDiagnostic(
        sourceFile,
        at,
        `"${text}" is a function type, and ${why}: this is not supported yet (change 0162).`,
        TS_CODES.UNKNOWN_TYPE,
      ),
    );
    return undefined;
  };
  const params: ShaderType[] = [];
  for (const p of node.parameters) {
    if (p.type === undefined) return refuse(p, 'each parameter must write its type');
    if (p.questionToken !== undefined || p.dotDotDotToken !== undefined) {
      return refuse(p, 'a function value takes plain parameters');
    }
    const mapped = mapOne(p.type);
    if (mapped === undefined) return undefined;
    params.push(mapped);
  }
  const ret = node.type.kind === SyntaxKind.VoidKeyword ? voidT : mapOne(node.type);
  return ret === undefined ? undefined : functionValueT({ params, ret });
}
