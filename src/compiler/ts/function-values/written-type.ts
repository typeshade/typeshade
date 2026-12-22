// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).

import { SyntaxKind } from 'typescript/ast';
import type { FunctionTypeNode, Node, SourceFile, TypeNode } from 'typescript/ast';
import { isArrayTypeNode } from 'typescript/ast/is';
import type { ShaderType } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { makeDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { voidT } from '../../../core/ir/types.js';
import { optionalDeclaredType } from '../optional.js';
import { authorTypeText } from '../context.js';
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
  const omittable: boolean[] = [];
  let rest: ShaderType | undefined;
  for (const p of node.parameters) {
    if (p.type === undefined) return refuse(p, 'each parameter must write its type');
    if (p.dotDotDotToken !== undefined) {
      if (!isArrayTypeNode(p.type)) {
        return refuse(p, 'a rest parameter is written "...name: T[]"');
      }
      rest = mapOne(p.type.elementType);
      if (rest === undefined) return undefined;
      continue;
    }
    const mapped = optionalDeclaredType(
      mapOne(p.type),
      p.questionToken,
      `parameter "${p.name.getText(sourceFile)}?" of "${text}"`,
      sourceFile,
      diagnostics ?? [],
      authorTypeText,
    );
    if (mapped === undefined) return undefined;
    params.push(mapped);
    omittable.push(p.questionToken !== undefined);
  }
  const ret = node.type.kind === SyntaxKind.VoidKeyword ? voidT : mapOne(node.type);
  if (ret === undefined) return undefined;
  return functionValueT({
    params,
    ret,
    ...(omittable.some(Boolean) ? { omittable } : {}),
    ...(rest === undefined ? {} : { rest }),
  });
}
