import { SyntaxKind } from 'typescript/ast';
import type { AccessorDeclaration, Expression, Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isPropertyDeclaration,
} from 'typescript/ast/is';
import type { CollectedStruct } from '../../struct-model.js';
import { emittedMemberName, writtenMemberName } from '../../class-names/member-names.js';
import { isStaticMember } from '../../class-names/member-modifiers.js';
import { mergedConstant } from '../../class-names/static-fields.js';
import type { MemberFunction } from './model.js';
import { superFnName, MISSING_HALF } from './model.js';
import { accessorHalf } from './member-lookup.js';
import { memberNameOf } from '../../structs/field-function.js';
import type { ClassMethod } from '../../struct-model.js';

export function ancestorsOf(
  name: string,
  byName: ReadonlyMap<string, CollectedStruct>,
): readonly CollectedStruct[] {
  const out: CollectedStruct[] = [];
  const seen = new Set<string>([name]);
  const queue = [...(byName.get(name)?.bases ?? [])];
  while (queue.length > 0) {
    const next = queue.shift()!;
    if (seen.has(next)) continue;
    seen.add(next);
    const s = byName.get(next);
    if (!s) continue;
    out.push(s);
    queue.push(...(s.bases ?? []));
  }
  return out;
}

function ownMethod(
  struct: CollectedStruct | undefined,
  member: string,
  isStatic: boolean,
): ClassMethod | undefined {
  for (const m of struct?.members?.methods ?? []) {
    if (!m.body || writtenMemberName(memberNameOf(m)) !== member) continue;
    if (isStaticMember(m) === isStatic) return m;
  }
  return undefined;
}

export interface SuperRef {
  readonly kind: 'method' | 'get' | 'set';
  readonly member: string;
}

export const superKey = (ref: SuperRef): string =>
  ref.kind === 'method' ? ref.member : `${ref.kind} ${ref.member}`;

export function eachSuperRef(node: Node, f: (ref: SuperRef) => void): void {
  const isSuper = (e: Expression): boolean => e.kind === SyntaxKind.SuperKeyword;
  const walk = (n: Node): void => {
    if (isPropertyAccessExpression(n) && isSuper(n.expression)) {
      const member = n.name.text;
      const parent = n.parent;
      if (isCallExpression(parent) && parent.expression === n) {
        f({ kind: 'method', member });
      } else if (
        isBinaryExpression(parent) &&
        parent.left === n &&
        parent.operatorToken.kind >= SyntaxKind.FirstAssignment &&
        parent.operatorToken.kind <= SyntaxKind.LastAssignment
      ) {
        if (parent.operatorToken.kind !== SyntaxKind.EqualsToken) f({ kind: 'get', member });
        f({ kind: 'set', member });
      } else if (
        (isPrefixUnaryExpression(parent) || isPostfixUnaryExpression(parent)) &&
        (parent.operator === SyntaxKind.PlusPlusToken ||
          parent.operator === SyntaxKind.MinusMinusToken)
      ) {
        f({ kind: 'get', member });
        f({ kind: 'set', member });
      } else {
        f({ kind: 'get', member });
      }
    }
    n.forEachChild(walk);
  };
  walk(node);
}

function ownAccessor(
  struct: CollectedStruct | undefined,
  member: string,
  half: 'get' | 'set',
  isStatic: boolean,
): AccessorDeclaration | undefined {
  return struct?.members?.accessors.find(
    (a) =>
      a.body !== undefined &&
      accessorHalf(a) === half &&
      isStaticMember(a) === isStatic &&
      writtenMemberName(a.name) === member,
  );
}

function ownStaticField({ classNode }: CollectedStruct, member: string): boolean {
  if (classNode === undefined) return false;
  return (
    classNode.members.some(
      (m) => isPropertyDeclaration(m) && isStaticMember(m) && writtenMemberName(m.name) === member,
    ) || mergedConstant(classNode, member) !== undefined
  );
}

export function superTargetOf(
  target: string,
  declaredIn: string,
  ref: SuperRef,
  byName: ReadonlyMap<string, CollectedStruct>,
  isStatic = false,
):
  | { node: MemberFunction; owner: string; fnName: string }
  | { field: string }
  | typeof MISSING_HALF
  | undefined {
  for (const a of ancestorsOf(declaredIn, byName)) {
    if (ref.kind === 'method') {
      const hit = ownMethod(a, ref.member, isStatic);
      if (hit === undefined) continue;
      return {
        node: hit,
        owner: a.decl.name,
        fnName: superFnName(target, a.decl.name, emittedMemberName(ref.member)),
      };
    }
    const either =
      ownAccessor(a, ref.member, 'get', isStatic) ?? ownAccessor(a, ref.member, 'set', isStatic);
    if (either === undefined) {
      if (isStatic && ownStaticField(a, ref.member)) return { field: a.decl.name };
      continue;
    }
    const hit = ownAccessor(a, ref.member, ref.kind, isStatic);
    if (hit === undefined) return MISSING_HALF;
    return {
      node: hit,
      owner: a.decl.name,
      fnName: superFnName(target, a.decl.name, `${ref.kind}_${emittedMemberName(ref.member)}`),
    };
  }
  return undefined;
}
