import type { ConstructorDeclaration, Node } from 'typescript/ast';
import { isPropertyDeclaration } from 'typescript/ast/is';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { CollectedStruct, FieldInit } from '../../struct-model.js';
import {
  accessorFnName,
  emittedMemberName,
  isPrivateName,
  writtenMemberName,
} from '../../class-names/member-names.js';
import { isStaticMember } from '../../class-names/member-modifiers.js';
import { holdsFunction } from '../../class-names/method-shape.js';
import type { MemberFunction } from './model.js';
import { methodFnName, MISSING_HALF, superFieldKey } from './model.js';
import { accessorHalf, memberFunctionsOf } from './member-lookup.js';
import { ancestorsOf, superKey, eachSuperRef, superTargetOf } from './super-refs.js';
import type { ClassBody, MemberCollision } from './collected-types.js';
import { isStaticArrow, memberNameOf } from '../../structs/field-function.js';

export function effectiveMembers(
  struct: CollectedStruct,
  byName: ReadonlyMap<string, CollectedStruct>,
): {
  bodies: readonly ClassBody[];
  fieldInits: readonly FieldInit[];
  collisions: readonly MemberCollision[];
} {
  const target = struct.decl.name;
  const chain = [struct, ...ancestorsOf(target, byName)];
  const bodies: ClassBody[] = [];
  const collisions: MemberCollision[] = [];
  const emitted = new Set<string>();
  const pending: {
    node: MemberFunction;
    declaredIn: string;
    fnName: string;
    member: string;
    isSuper: boolean;
  }[] = [];

  const see = (
    node: MemberFunction,
    declaredIn: string,
    fnName: string,
    member: string,
    isSuper: boolean,
  ): void => {
    if (emitted.has(fnName)) return;
    emitted.add(fnName);
    pending.push({ node, declaredIn, fnName, member, isSuper });
  };
  const claimed = new Map<string, { key: string; owner: string; shown: string; written: string }>();
  const taken = new Map<string, string>();
  for (const owner of chain) {
    for (const m of memberFunctionsOf(owner)) {
      const written = writtenMemberName(memberNameOf(m));
      if (written === undefined) continue;
      const isStatic = isStaticMember(m);
      const half = accessorHalf(m);
      const key = `${isStatic ? 'static ' : ''}${half !== undefined ? 'accessor ' : ''}${written}`;
      const holder = taken.get(key);
      if (holder !== undefined && holder !== owner.decl.name) {
        if (!isPrivateName(written)) continue;
      } else taken.set(key, owner.decl.name);
      const fnName =
        half !== undefined
          ? accessorFnName(target, half, written)
          : methodFnName(target, emittedMemberName(written));
      const shown = `${owner.decl.name}.${written}`;
      const prior = claimed.get(fnName);
      if (prior !== undefined) {
        const two = prior.key !== key || prior.owner !== owner.decl.name;
        if (two && (isPrivateName(written) || isPrivateName(prior.written))) {
          collisions.push({
            at: memberNameOf(m),
            fnName,
            message:
              `"${prior.shown}" and "${shown}" would both be the function "${fnName}": a ` +
              `private name is emitted without its "#". Rename one of them.`,
          });
        }
        continue;
      }
      claimed.set(fnName, { key, owner: owner.decl.name, shown, written });
      if (owner !== struct && isStaticArrow(m)) continue;
      see(m, owner.decl.name, fnName, written, false);
    }
  }
  if (struct.binding === undefined) {
    for (const f of struct.classNode?.members ?? []) {
      if (!isPropertyDeclaration(f) || !isStaticMember(f) || holdsFunction(f)) continue;
      const written = writtenMemberName(f.name);
      if (written === undefined) continue;
      const fnName = methodFnName(target, emittedMemberName(written));
      const prior = claimed.get(fnName);
      if (prior === undefined) continue;
      const why =
        isPrivateName(written) || isPrivateName(prior.written)
          ? ': a private name is emitted without its "#"'
          : ', where a class names its functions and its statics alike';
      collisions.push({
        at: f.name,
        fnName,
        message:
          `The static field "${target}.${written}" and the function "${prior.shown}" would both ` +
          `be "${fnName}"${why}. Rename one of them.`,
      });
    }
  }
  const follow = (body: Node, declaredIn: string, isStatic = false): Map<string, string> => {
    const superMethods = new Map<string, string>();
    eachSuperRef(body, (ref) => {
      const found = superTargetOf(target, declaredIn, ref, byName, isStatic);
      if (found === undefined) return;
      if (found === MISSING_HALF) {
        superMethods.set(superKey(ref), MISSING_HALF);
        return;
      }
      if ('field' in found) {
        superMethods.set(superFieldKey(ref.member), found.field);
        return;
      }
      if (isStaticArrow(found.node)) {
        const shared = methodFnName(found.owner, emittedMemberName(ref.member));
        superMethods.set(superKey(ref), shared);
        return;
      }
      superMethods.set(superKey(ref), found.fnName);
      see(found.node, found.owner, found.fnName, ref.member, true);
    });
    return superMethods;
  };
  const ctor = effectiveCtor(struct, byName);
  if (ctor?.node.body !== undefined) follow(ctor.node.body, ctor.owner.decl.name);
  while (pending.length > 0) {
    const { node, declaredIn, fnName, member, isSuper } = pending.shift()!;
    const superMethods = follow(node.body!, declaredIn, isStaticMember(node));
    const half = accessorHalf(node);
    bodies.push({
      node,
      declaredIn,
      fnName,
      member,
      ...(half !== undefined ? { accessor: half } : {}),
      isStatic: isStaticMember(node),
      isSuper,
      superMethods,
    });
  }
  const fieldInits: FieldInit[] = [];
  const initsOf = (s: CollectedStruct | undefined, seen: Set<string>): void => {
    if (!s || seen.has(s.decl.name)) return;
    seen.add(s.decl.name);
    for (const base of s.bases ?? []) initsOf(byName.get(base), seen);
    for (const f of s.members?.fieldInits ?? []) fieldInits.push(f);
  };
  initsOf(struct, new Set());
  return { bodies, fieldInits, collisions };
}

export function effectiveCtor(
  struct: CollectedStruct,
  byName: ReadonlyMap<string, CollectedStruct>,
): { node: ConstructorDeclaration; owner: CollectedStruct } | undefined {
  const seen = new Set<string>();
  const walk = (
    s: CollectedStruct | undefined,
  ): { node: ConstructorDeclaration; owner: CollectedStruct } | undefined => {
    if (!s || seen.has(s.decl.name)) return undefined;
    seen.add(s.decl.name);
    if (s.members?.ctor) return { node: s.members.ctor, owner: s };
    for (const base of s.bases ?? []) {
      const hit = walk(byName.get(base));
      if (hit) return hit;
    }
    return undefined;
  };
  return walk(struct);
}

export function inheritedBinding(
  struct: CollectedStruct,
  byName: ReadonlyMap<string, CollectedStruct>,
  seen: Set<string> = new Set(),
): ReadonlyMap<string, ShaderType> | undefined {
  for (const base of struct.bases ?? []) {
    if (seen.has(base)) continue;
    seen.add(base);
    const owner = byName.get(base);
    if (owner === undefined) continue;
    const found = owner.binding ?? inheritedBinding(owner, byName, seen);
    if (found !== undefined) return found;
  }
  return undefined;
}
