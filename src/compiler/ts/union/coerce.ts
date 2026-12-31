// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import { SyntaxKind } from 'typescript/ast';
import type { Expression, Identifier, ObjectLiteralExpression } from 'typescript/ast';
import {
  isNumericLiteral,
  isPropertyAssignment,
  isShorthandPropertyAssignment,
  isStringLiteralLikeNode,
} from 'typescript/ast/is';
import type { Expr, StructDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { typeKey, u32T } from '../../../core/ir/types.js';
import { isIntegerWritten } from '../integer-written.js';
import { numberKind } from './mix.js';
import { identityKey } from '../optional/logical-key.js';
import { logicalTypeKey } from '../optional/logical-type.js';
import { keepsIds, keyFlow } from '../key-flow.js';
import { keysOf, type KeySet } from '../key-types.js';
import { underAssertions } from '../narrowing/absent-sources.js';
import { absentTagOf, isUnion, unionMembers } from './registry.js';
import { zeroOfInner, type StructLookup } from '../optional/values.js';

const memberKeyed = (members: readonly ShaderType[], key: string): ShaderType | undefined =>
  members.find((m) => numberKind(m) === key);

export function literalMemberOf(
  union: ShaderType | undefined,
  node: Expression,
): ShaderType | undefined {
  const members = unionMembers(union);
  if (members === undefined) return undefined;
  if (node.kind === SyntaxKind.TrueKeyword || node.kind === SyntaxKind.FalseKeyword)
    return memberKeyed(members, 'bool');
  if (!isNumericLiteral(node)) return undefined;
  const float = memberKeyed(members, 'f32');
  if (!isIntegerWritten(node)) return float;
  return memberKeyed(members, 'i32') ?? memberKeyed(members, 'u32') ?? float;
}

export function tagOfValue(members: readonly ShaderType[], value: ShaderType): number {
  const same = members.findIndex((m) => identityKey(m) === identityKey(value));
  return same >= 0
    ? same
    : members.findIndex(
        (m) => logicalTypeKey(m) === logicalTypeKey(value) && keepsIds(keyFlow(value, m)),
      );
}

export function unionOf(union: ShaderType, value: Expr, structs: StructLookup): Expr | undefined {
  const members = unionMembers(union);
  if (members === undefined) return undefined;
  const tag = tagOfValue(members, value.type);
  if (tag < 0) return undefined;
  return {
    op: 'construct',
    type: union,
    args: [
      { op: 'lit', type: u32T, value: tag },
      ...members.map((m, i) => (i === tag ? value : zeroOfInner(m, structs))),
    ],
  };
}

export function withUnionTag(
  value: Expr | undefined,
  contextual: ShaderType | undefined,
  scope: { structByName(name: string): StructDecl | undefined },
): Expr | undefined {
  if (value === undefined || !isUnion(contextual) || typeKey(value.type) === typeKey(contextual!))
    return value;
  return unionOf(contextual!, value, (n) => scope.structByName(n)) ?? value;
}

const writtenKeys = (e: Expression, keysOfValue: KeysOfValue): KeySet | undefined => {
  const x = underAssertions(e);
  return isStringLiteralLikeNode(x) ? [x.text] : keysOfValue(x);
};

export type KeysOfValue = (value: Expression) => KeySet | undefined;

export function literalStructMembersOf(
  union: ShaderType | undefined,
  node: ObjectLiteralExpression,
  structs: (name: string) => StructDecl | undefined,
  isOmittable: (struct: string, field: string) => boolean,
  keysOfValue: KeysOfValue,
): readonly ShaderType[] {
  const members = unionMembers(union);
  if (members === undefined) return [];
  const written = new Map<string, Expression | undefined>();
  for (const p of node.properties) {
    if (isPropertyAssignment(p)) written.set(p.name.getText(), p.initializer);
    else if (isShorthandPropertyAssignment(p)) written.set(p.name.getText(), p.name as Identifier);
    else return [];
  }
  const fieldsOf = (m: ShaderType) => (m.kind === 'struct' ? structs(m.name)?.fields : undefined);
  const named = members.filter((m) => {
    if (m.kind !== 'struct') return false;
    const fields = structs(m.name)?.fields ?? [];
    return (
      [...written.keys()].every((w) => fields.some((f) => f.name === w)) &&
      fields.every((f) => written.has(f.name) || isOmittable(m.name, f.name))
    );
  });
  if (named.length <= 1) return named;
  const keyed = named.filter((m) =>
    fieldsOf(m)!.every((f) => {
      const keys = keysOf(f.type);
      const value = written.get(f.name);
      if (keys === undefined || value === undefined) return true;
      return writtenKeys(value, keysOfValue)?.every((k) => keys.includes(k)) !== false;
    }),
  );
  const whole = keyed.filter((m) => fieldsOf(m)!.length === written.size);
  return whole.length === 1 ? whole : keyed.length === 0 ? named : keyed;
}

export function absentUnion(
  union: ShaderType,
  kind: 'undefined' | 'null',
  structs: StructLookup,
): Expr | undefined {
  const members = unionMembers(union);
  const tag = absentTagOf(union, kind);
  if (members === undefined || tag === undefined) return undefined;
  return {
    op: 'construct',
    type: union,
    args: [{ op: 'lit', type: u32T, value: tag }, ...members.map((m) => zeroOfInner(m, structs))],
  };
}
