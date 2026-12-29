import type {
  ArrowFunction,
  CallExpression,
  FunctionDeclaration,
  Identifier,
  MethodDeclaration,
  PropertyAccessExpression,
} from 'typescript/ast';
import {
  findAncestor,
  isArrowFunction,
  isClassLikeDeclaration,
  isFunctionDeclaration,
  isIdentifier,
  isMethodDeclaration,
  isPropertyAccessExpression,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { isStaticMember } from '../../class-names/member-modifiers.js';
import { isPrivateName, writtenMemberName } from '../../class-names/member-names.js';
import { membersNamed } from '../../source-types/members.js';
import type { CollectedStruct } from '../../struct-model.js';
import { memberNameOf } from '../../structs/field-function.js';
import { declarationOf } from '../closures.js';
import type { MemberUse } from './accessed-member.js';
import { accessorHalf } from '../../class-names/accessor-half.js';
import { memberFunctionsOf } from './member-lookup.js';
import type { MemberFunction } from './model.js';
import { levelsAbove, membersAt } from './super-levels.js';

export interface EffectiveMember {
  readonly node: MemberFunction;
  readonly member: string;
  readonly depth: number;
}

export type ClassChain = readonly CollectedStruct[];

export const startOf = (member: string, depth: number): number =>
  isPrivateName(member) ? depth : 0;

const useOf = (m: MemberFunction): MemberUse => accessorHalf(m) ?? 'method';

export function memberFrom(
  chain: ClassChain,
  from: number,
  member: string,
  use: MemberUse,
): EffectiveMember | undefined {
  for (let depth = from; depth < chain.length; depth++) {
    const sameKind = memberFunctionsOf(chain[depth]!).filter(
      (m) =>
        !isStaticMember(m) &&
        writtenMemberName(memberNameOf(m)) === member &&
        (useOf(m) === 'method') === (use === 'method'),
    );
    if (sameKind.length === 0) continue;
    const node = sameKind.find((m) => useOf(m) === use);
    return node === undefined ? undefined : { node, member, depth };
  }
  return undefined;
}

export function memberAbove(
  chain: ClassChain,
  depth: number,
  use: MemberUse,
  access: PropertyAccessExpression,
): EffectiveMember | undefined {
  const holder = findAncestor(access, isClassLikeDeclaration);
  const from = chain[depth];
  if (from === undefined) return undefined;
  const member = access.name.text;
  for (const level of levelsAbove(from, holder, chain.slice(depth + 1))) {
    const sameKind = membersAt(level, member, false).filter(
      (m) => (useOf(m) === 'method') === (use === 'method'),
    );
    if (sameKind.length === 0) continue;
    const node = sameKind.find((m) => useOf(m) === use);
    return node === undefined ? undefined : { node, member, depth: chain.indexOf(level.struct) };
  }
  return undefined;
}

export function overriddenBelow(chain: ClassChain, level: number): EffectiveMember[] {
  const out = new Map<string, EffectiveMember>();
  for (const base of chain.slice(level)) {
    for (const m of memberFunctionsOf(base)) {
      const written = isStaticMember(m) ? undefined : writtenMemberName(memberNameOf(m));
      if (written === undefined) continue;
      const found = memberFrom(chain, 0, written, useOf(m));
      if (found !== undefined && found.depth < level) out.set(`${useOf(m)} ${written}`, found);
    }
  }
  return [...out.values()];
}

function functionNamed(callee: Identifier): FunctionDeclaration | ArrowFunction | undefined {
  const decl = declarationOf(callee);
  if (decl === undefined) return undefined;
  if (isFunctionDeclaration(decl)) return decl;
  return isVariableDeclaration(decl) &&
    decl.initializer !== undefined &&
    isArrowFunction(decl.initializer)
    ? decl.initializer
    : undefined;
}

export type Callee = FunctionDeclaration | ArrowFunction | MethodDeclaration;

export function calleesOf(call: CallExpression): readonly Callee[] {
  const { expression } = call;
  if (isIdentifier(expression)) {
    const named = functionNamed(expression);
    return named === undefined ? [] : [named];
  }
  if (!isPropertyAccessExpression(expression)) return [];
  const named = membersNamed(expression.name.text, call.getSourceFile());
  return named.every(isMethodDeclaration) ? named : [];
}
