import type { ClassLikeDeclaration, Node, SourceFile } from 'typescript/ast';
import { isPropertyDeclaration } from 'typescript/ast/is';
import type { CollectedStruct, FieldInit } from '../../struct-model.js';
import { accessorFnName, methodFnName } from '../../joined-names.js';
import {
  emittedMemberName,
  isPrivateName,
  writtenMemberName,
} from '../../class-names/member-names.js';
import { isStaticMember } from '../../class-names/member-modifiers.js';
import { holdsFunction } from '../../class-names/method-shape.js';
import type { MemberFunction } from './model.js';
import { MISSING_HALF, superFieldKey, superShadowKey, superReplacedKey } from './model.js';
import { accessorHalf } from '../../class-names/accessor-half.js';
import { memberFunctionsOf } from './member-lookup.js';
import { emittedNameOf } from '../../declared-name.js';
import { nearestStatic } from '../../class-names/static-member.js';
import { ancestorsOf, superKey, eachSuperRef, superTargetOf, type SuperRef } from './super-refs.js';
import { bodyHolding } from './super-levels.js';
import { mixinThisCollisions, namespaceCollisions } from './static-clashes.js';
import type { ClassBody, MemberCollision } from './collected-types.js';
import { isStaticArrow, memberNameOf } from '../../structs/field-function.js';
import { writtenOwner } from '../../structs/class-wording.js';
import { effectiveCtor } from './constructor-owner.js';

export function effectiveMembers(
  sourceFile: SourceFile,
  struct: CollectedStruct,
  byName: ReadonlyMap<string, CollectedStruct>,
  specialized: ReadonlySet<string>,
): {
  bodies: readonly ClassBody[];
  fieldInits: readonly FieldInit[];
  collisions: readonly MemberCollision[];
} {
  const target = struct.decl.name;
  const chain = [struct, ...ancestorsOf(target, byName)];
  const bodies: ClassBody[] = [];
  const collisions: MemberCollision[] = [
    ...namespaceCollisions(chain),
    ...mixinThisCollisions(chain),
  ];
  const emitted = new Map<string, MemberFunction>();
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
    const prior = emitted.get(fnName);
    if (prior !== undefined && prior !== node) {
      const written = (m: MemberFunction): string =>
        `${writtenOwner(bodyHolding(m) as ClassLikeDeclaration)}.${memberNameOf(m).getText()}`;
      collisions.push({
        at: memberNameOf(node),
        fnName,
        message:
          `"${written(node)}", which a "super" names, and "${written(prior)}" would both ` +
          `be the function "${fnName}". Rename one of them.`,
      });
    }
    if (prior !== undefined) return;
    emitted.set(fnName, node);
    pending.push({ node, declaredIn, fnName, member, isSuper });
  };
  const claimed = new Map<string, { key: string; owner: string; shown: string; written: string }>();
  const taken = new Map<string, string>();
  const joinedAs = new Map<
    string,
    { key: string; owner: string; shown: string; written: string }
  >();
  for (const owner of chain) {
    for (const m of memberFunctionsOf(owner)) {
      const written = writtenMemberName(memberNameOf(m));
      if (written === undefined) continue;
      const isStatic = isStaticMember(m);
      if (isStatic && !isPrivateName(written)) {
        const nearest = nearestStatic(chain, written);
        if (nearest?.struct !== owner || nearest.kind === 'merged') continue;
      }
      const half = accessorHalf(m);
      const key = `${isStatic ? 'static ' : ''}${half !== undefined ? 'accessor ' : ''}${written}`;
      const holder = taken.get(key);
      if (holder !== undefined && holder !== owner.decl.name) {
        if (!isPrivateName(written)) continue;
      } else taken.set(key, owner.decl.name);
      const fnName =
        half !== undefined
          ? accessorFnName(sourceFile, target, half, written)
          : methodFnName(sourceFile, target, emittedMemberName(written));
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
      const claim = { key, owner: owner.decl.name, shown, written };
      claimed.set(fnName, claim);
      const bare = emittedMemberName(written);
      joinedAs.set(`${target}_${half === undefined ? bare : `${half}_${bare}`}`, claim);
      if (owner !== struct && isStaticArrow(m)) continue;
      see(m, owner.decl.name, fnName, written, false);
    }
  }
  if (struct.binding === undefined) {
    for (const f of struct.classNode?.members ?? []) {
      if (!isPropertyDeclaration(f) || !isStaticMember(f) || holdsFunction(f)) continue;
      const written = writtenMemberName(f.name);
      if (written === undefined) continue;
      const fnName = `${target}_${emittedMemberName(written)}`;
      const prior = joinedAs.get(fnName);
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
  const follow = (
    body: Node,
    declaredIn: string,
    holder: Node,
    isStatic = false,
  ): Map<string, string> => {
    const superMethods = new Map<string, string>();
    const take = (ref: SuperRef): void => {
      const found = superTargetOf(target, declaredIn, holder, ref, byName, isStatic);
      if (found === undefined) return;
      if (found === MISSING_HALF) {
        superMethods.set(superKey(ref), MISSING_HALF);
        return;
      }
      if ('replacedStatic' in found) {
        superMethods.set(superReplacedKey(ref.member), found.replacedStatic);
        return;
      }
      if ('shadowed' in found) {
        const { kind, declared } = found.shadowed;
        superMethods.set(superShadowKey(kind, ref.member), found.owner);
        if (kind === 'getter') take({ kind: 'get', member: ref.member });
        if (kind === 'member' && ref.kind === 'get') take({ kind: 'method', member: ref.member });
        if (kind === 'merged') {
          superMethods.set(ref.member, emittedNameOf(declared[0]!, ref.member));
        }
        return;
      }
      if ('field' in found) {
        superMethods.set(superFieldKey(ref.member), found.field);
        if (ref.kind === 'get') take({ kind: 'method', member: ref.member });
        return;
      }
      if (isStaticArrow(found.node) && found.isHidden !== true) {
        const shared = methodFnName(sourceFile, found.owner, emittedMemberName(ref.member));
        superMethods.set(superKey(ref), shared);
        return;
      }
      superMethods.set(superKey(ref), found.fnName);
      see(found.node, found.owner, found.fnName, ref.member, true);
    };
    eachSuperRef(body, take);
    return superMethods;
  };
  for (const name of [target, ...specialized]) {
    const ctor = effectiveCtor(byName.get(name) ?? struct, byName);
    if (ctor?.node.body !== undefined)
      follow(ctor.node.body, ctor.owner.decl.name, ctor.node.parent);
  }
  while (pending.length > 0) {
    const { node, declaredIn, fnName, member, isSuper } = pending.shift()!;
    const superMethods = follow(node.body!, declaredIn, bodyHolding(node), isStaticMember(node));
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
    for (const f of s.members?.fieldInits ?? [])
      fieldInits.push({ ...f, owner: s.decl.name, typeArguments: s.binding });
  };
  initsOf(struct, new Set());
  return { bodies, fieldInits, collisions };
}
