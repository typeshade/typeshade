import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node } from 'typescript/ast';
import { isPropertyAccessExpression } from 'typescript/ast/is';
import type { CollectedStruct } from '../../struct-model.js';
import { nearestIn, type FoundStatic } from '../../class-names/static-member.js';
import { emittedMemberName } from '../../class-names/member-names.js';
import { isStaticArrow } from '../../structs/field-function.js';
import { memberUses, type MemberUse } from './accessed-member.js';
import type { MemberFunction } from './model.js';
import { MISSING_HALF } from './model.js';
import { superFnName } from '../../joined-names.js';
import { accessorHalf } from '../../class-names/accessor-half.js';
import {
  levelsAbove,
  membersAt,
  replacedStaticAt,
  staticFieldAt,
  superOwnerName,
} from './super-levels.js';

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

export interface SuperRef {
  readonly kind: MemberUse;
  readonly member: string;
}

export const superKey = (ref: SuperRef): string =>
  ref.kind === 'method' ? ref.member : `${ref.kind} ${ref.member}`;

export function eachSuperRef(node: Node, f: (ref: SuperRef) => void): void {
  const isSuper = (e: Expression): boolean => e.kind === SyntaxKind.SuperKeyword;
  const walk = (n: Node): void => {
    if (isPropertyAccessExpression(n) && isSuper(n.expression)) {
      const member = n.name.text;
      for (const kind of memberUses(n)) f({ kind, member });
    }
    n.forEachChild(walk);
  };
  walk(node);
}

const namesThis = (node: Node): boolean =>
  node.kind === SyntaxKind.ThisKeyword ||
  node.kind === SyntaxKind.SuperKeyword ||
  (node.forEachChild((n) => namesThis(n) || undefined) ?? false);

interface SuperMember {
  readonly node: MemberFunction;
  readonly owner: string;
  readonly fnName: string;
  readonly isHidden?: boolean;
}

type SuperTarget =
  | SuperMember
  | { readonly field: string }
  | { readonly replacedStatic: string }
  | { readonly shadowed: FoundStatic; readonly owner: string }
  | typeof MISSING_HALF
  | undefined;

export function superTargetOf(
  target: string,
  declaredIn: string,
  body: Node,
  ref: SuperRef,
  byName: ReadonlyMap<string, CollectedStruct>,
  isStatic = false,
): SuperTarget {
  const from = byName.get(declaredIn);
  const above = ancestorsOf(declaredIn, byName);
  if (from === undefined) return undefined;
  const levels = levelsAbove(from, body, above);
  const nearest = isStatic
    ? nearestIn(
        levels.flatMap((l) => l.body ?? []),
        ref.member,
      )
    : undefined;
  const reached = isStatic
    ? levels.filter((l) => nearest !== undefined && l.body === nearest.body)
    : levels;
  for (const level of reached) {
    const replacedStatic = isStatic ? replacedStaticAt(level, ref.member, from) : undefined;
    if (replacedStatic !== undefined) {
      const arrow = membersAt(level, ref.member, true).find(
        (m) => isStaticArrow(m) && !namesThis(m),
      );
      if (arrow === undefined || ref.kind !== 'method') return { replacedStatic };
      const named = superFnName(
        body.getSourceFile(),
        target,
        superOwnerName(level, arrow),
        emittedMemberName(ref.member),
      );
      return { node: arrow, owner: level.struct.decl.name, fnName: named, isHidden: true };
    }
    const found = membersAt(level, ref.member, isStatic).filter(
      (m) => (accessorHalf(m) === undefined) === (ref.kind === 'method'),
    );
    if (found.length === 0) {
      if (!isStatic) continue;
      const owner = level.struct.decl.name;
      if (staticFieldAt(level, ref.member)) return { field: owner };
      return { shadowed: nearest!, owner };
    }
    const hit = found.find((m) => (accessorHalf(m) ?? 'method') === ref.kind);
    if (hit === undefined) return MISSING_HALF;
    return {
      node: hit,
      owner: level.struct.decl.name,
      fnName: superFnName(
        body.getSourceFile(),
        target,
        superOwnerName(level, hit),
        emittedMemberName(ref.member),
        ref.kind === 'method' ? undefined : ref.kind,
      ),
    };
  }
  return undefined;
}
