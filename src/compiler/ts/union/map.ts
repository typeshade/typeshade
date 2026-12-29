// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import type { SourceFile, TypeNode, UnionTypeNode } from 'typescript/ast';
import { isLiteralTypeNode, isStringLiteral } from 'typescript/ast/is';
import type { ShaderType } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { makeDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { authorTypeText } from '../context.js';
import { keysOf, keyTypeT } from '../key-types.js';
import { identityKey } from '../optional/logical-key.js';
import { mayBeUnionMember, unionAbsence, unionMembers, unionT } from './registry.js';

export const isOneType = (a: ShaderType, b: ShaderType): boolean =>
  identityKey(a) === identityKey(b);

export function heldMembers(
  t: ShaderType | undefined,
  isAlone: boolean,
): readonly (ShaderType | undefined)[] {
  const staysOne = isAlone && unionAbsence(t) === 0;
  return (staysOne ? undefined : unionMembers(t)) ?? [t];
}

export function withOneKeyMember(
  members: readonly (ShaderType | undefined)[],
): readonly (ShaderType | undefined)[] {
  const sets = members.flatMap((m) => keysOf(m) ?? []);
  if (sets.length === 0) return members;
  const joined = keyTypeT(sets);
  return members.map((m) => (keysOf(m) === undefined ? m : joined));
}

export function settleUnion(
  typeNode: UnionTypeNode,
  mapped: readonly (ShaderType | undefined)[],
  absence: number,
  memberCount: number,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[] | undefined,
): ShaderType | undefined | 'refuse' {
  const stringLiteral = (t: TypeNode): boolean =>
    isLiteralTypeNode(t) && isStringLiteral(t.literal);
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
  if (memberCount < 2) return 'refuse';
  if (mapped.some((t) => t === undefined)) return undefined;
  const distinct = new Map<string, ShaderType>();
  for (const t of mapped) distinct.set(identityKey(t!), t!);
  const held = [...distinct.values()];
  if (distinct.size > 1 && held.every(mayBeUnionMember)) return unionT(held, absence);
  const valueless = held.find((t) => !mayBeUnionMember(t));
  if (distinct.size > 1 && valueless !== undefined) {
    diagnostics?.push(
      makeDiagnostic(
        sourceFile,
        typeNode,
        `"${typeNode.getText(sourceFile)}" would hold a tag and one slot for each member, and a union holds what a function-scope ` +
          `struct field may: a scalar, a vector, a matrix, an array with a size or a struct. ` +
          `"${authorTypeText(valueless)}" has no value form, so hold it apart.`,
        TS_CODES.UNKNOWN_TYPE,
      ),
    );
    return undefined;
  }
  return 'refuse';
}
