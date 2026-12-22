import ts from 'typescript';
import type { CollectedStruct } from '../../struct-model.js';
import { emittedMemberName, writtenMemberName } from '../../class-names/member-names.js';
import { isStaticMember } from '../../class-names/member-modifiers.js';
import { mergedConstant } from '../../class-names/static-fields.js';
import type { MemberFunction } from './model.js';
import { superFnName, MISSING_HALF } from './model.js';
import { accessorHalf } from './member-lookup.js';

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
): ts.MethodDeclaration | undefined {
  for (const m of struct?.members?.methods ?? []) {
    if (!m.body || writtenMemberName(m.name) !== member) continue;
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

export function eachSuperRef(node: ts.Node, f: (ref: SuperRef) => void): void {
  const isSuper = (e: ts.Expression): boolean => e.kind === ts.SyntaxKind.SuperKeyword;
  const walk = (n: ts.Node): void => {
    if (ts.isPropertyAccessExpression(n) && isSuper(n.expression)) {
      const member = n.name.text;
      const parent = n.parent;
      if (ts.isCallExpression(parent) && parent.expression === n) {
        f({ kind: 'method', member });
      } else if (
        ts.isBinaryExpression(parent) &&
        parent.left === n &&
        parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
        parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment
      ) {
        if (parent.operatorToken.kind !== ts.SyntaxKind.EqualsToken) f({ kind: 'get', member });
        f({ kind: 'set', member });
      } else if (
        (ts.isPrefixUnaryExpression(parent) || ts.isPostfixUnaryExpression(parent)) &&
        (parent.operator === ts.SyntaxKind.PlusPlusToken ||
          parent.operator === ts.SyntaxKind.MinusMinusToken)
      ) {
        f({ kind: 'get', member });
        f({ kind: 'set', member });
      } else {
        f({ kind: 'get', member });
      }
    }
    ts.forEachChild(n, walk);
  };
  walk(node);
}

function ownAccessor(
  struct: CollectedStruct | undefined,
  member: string,
  half: 'get' | 'set',
  isStatic: boolean,
): ts.AccessorDeclaration | undefined {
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
      (m) =>
        ts.isPropertyDeclaration(m) && isStaticMember(m) && writtenMemberName(m.name) === member,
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
