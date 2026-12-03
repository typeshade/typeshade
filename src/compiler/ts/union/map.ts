// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import ts from 'typescript';
import type { ShaderType } from '../../../core/ir/types.js';
import { typeKey } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { makeDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { mayBeUnionMember, unionT } from './registry.js';

export function settleUnion(
  typeNode: ts.UnionTypeNode,
  mapped: readonly (ShaderType | undefined)[],
  optional: boolean,
  memberCount: number,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[] | undefined,
): ShaderType | undefined | 'refuse' {
  const stringLiteral = (t: ts.TypeNode): boolean =>
    ts.isLiteralTypeNode(t) && ts.isStringLiteral(t.literal);
  if (typeNode.types.some(stringLiteral)) {
    diagnostics?.push(
      makeDiagnostic(
        sourceFile,
        typeNode,
        `The union ${typeNode.getText(sourceFile)} mixes string literals with other types, and a value has one type. A union of ` +
          `string literals alone is a key type, whose values the GPU holds as u32 ids.`,
        TS_CODES.UNKNOWN_TYPE,
      ),
    );
    return undefined;
  }
  if (optional || memberCount < 2) return 'refuse';
  if (mapped.some((t) => t === undefined)) return undefined;
  const distinct = new Map<string, ShaderType>();
  for (const t of mapped) distinct.set(typeKey(t!), t!);
  if (distinct.size > 1 && [...distinct.values()].every(mayBeUnionMember))
    return unionT([...distinct.values()]);
  return 'refuse';
}
