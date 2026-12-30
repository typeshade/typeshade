import { SyntaxKind } from 'typescript/ast';
import type {
  AccessorDeclaration,
  ArrowFunction,
  ClassDeclaration,
  ClassElement,
  FunctionExpression,
  Node,
  SignatureDeclaration,
} from 'typescript/ast';
import {
  canHaveModifiers,
  isClassDeclaration,
  isGetAccessorDeclaration,
  isIdentifier,
  isMethodDeclaration,
  isPropertyDeclaration,
  isSetAccessorDeclaration,
} from 'typescript/ast/is';
import type { HostType } from '../../../core/host-values.js';
import { exportsOf } from './exports.js';
import { baseClassOf } from '../class-names.js';
import {
  emittedMemberName,
  isPrivateName,
  writtenMemberName,
} from '../class-names/member-names.js';
import { buildsCallerClass } from '../class-names/static-this.js';
import { holdsFunction, returnsThis } from '../class-names/method-shape.js';
import { staticsIn } from '../class-names/static-member.js';
import { isStaticMember, keywordAccessOf } from '../class-names/member-modifiers.js';
import type { ClassMember, MemberCall, Refused } from '../host-face-contracts.js';
import { REASON } from '../host-face-shared.js';
import { hostTypeOf } from '../host-types.js';
import { abstractBuilderText } from '../lower/class-methods/call.js';
import { authoredParamName } from '../lower/authored-param-name.js';
import { shownParamName } from '../lower/function-signature/pattern-parameter.js';
import type { CollectedStruct } from '../struct-model.js';
import type { FaceCtx } from './context.js';
import { isFunctionType } from './type-nodes.js';
import { accessorFnName, methodFnName } from '../joined-names.js';
import { declaredNameOf } from '../syntax/declared-name.js';

const hasModifier = (node: Node, kind: SyntaxKind): boolean =>
  (canHaveModifiers(node) ? node.getModifiers() : undefined)?.some((m) => m.kind === kind) ?? false;

export function classChain(cls: ClassDeclaration): ClassDeclaration[] {
  const out: ClassDeclaration[] = [];
  let at: ClassDeclaration | undefined = cls;
  while (at !== undefined && !out.includes(at)) {
    out.push(at);
    at = baseClassOf(at);
  }
  return out;
}

function hidesStatic(cls: ClassDeclaration, m: ClassElement, written: string): boolean {
  if (!isPropertyDeclaration(m) || !isStaticMember(m) || isPrivateName(written)) return false;
  const hidden = classChain(cls)
    .flatMap((above) => staticsIn(above, written))
    .find((x) => !isPropertyDeclaration(x));
  return hidden !== undefined && !(isMethodDeclaration(hidden) && holdsFunction(m));
}

const isGenericMember = (f: SignatureDeclaration): boolean =>
  (f.typeParameters?.length ?? 0) > 0 &&
  !f.parameters.some((p) => isIdentifier(p.name) && p.name.text === 'this');

export function memberCall(
  fn: string,
  node: SignatureDeclaration | undefined,
  instance: boolean,
  self: boolean,
  c: FaceCtx,
): MemberCall | Refused {
  if (node !== undefined && isGenericMember(node)) return { reason: REASON.generic };
  if (node?.parameters.some((p) => isFunctionType(p.type, c.sf)))
    return { reason: REASON.takesFunction };
  const f = c.byName.get(fn);
  if (f === undefined) return { reason: REASON.notLowered };
  const params: { name: string; type: HostType }[] = [];
  for (const p of instance ? f.params.slice(1) : f.params) {
    if (p.mode === 'inout') return { reason: REASON.reference(authoredParamName(p)) };
    const t = hostTypeOf(p.type, c.structs);
    if ('none' in t) return { reason: `parameter "${shownParamName(p)}": ${t.none}` };
    if (t.k === 'void') return { reason: `parameter "${shownParamName(p)}" is void` };
    params.push({ name: authoredParamName(p), type: t });
  }
  const result = hostTypeOf(f.ret, c.structs);
  if ('none' in result) return { reason: `its result: ${result.none}` };
  const problem = c.reachProblem(f.name);
  if (problem !== undefined) return { reason: problem };
  const object = instance ? f.params[0] : undefined;
  const own =
    object?.type.kind === 'struct' && f.ret.kind === 'struct' && f.ret.name === object.type.name;
  return { fn: f.name, params, result, writes: object?.mode === 'inout', self: self && own };
}

function extendsStruct(
  x: CollectedStruct,
  struct: string,
  byName: ReadonlyMap<string, CollectedStruct>,
): boolean {
  const seen = new Set<string>();
  for (let at = x.bases?.[0]; at !== undefined && !seen.has(at); at = byName.get(at)?.bases?.[0]) {
    if (at === struct) return true;
    seen.add(at);
  }
  return false;
}

function concreteBelow(struct: string, c: FaceCtx): string | undefined {
  const byName = new Map(c.collected.map((x) => [x.decl.name, x]));
  return c.collected.find(
    (x) => x.abstract !== true && x.namespace !== true && extendsStruct(x, struct, byName),
  )?.decl.name;
}

function exportedBelow(struct: string, c: FaceCtx): string | undefined {
  const byName = new Map(c.collected.map((x) => [x.decl.name, x]));
  for (const ref of exportsOf(c.sf)) {
    const decl = ref.decl;
    if (decl === undefined || !isClassDeclaration(decl) || decl.name === undefined) continue;
    if ((decl.typeParameters?.length ?? 0) > 0) continue;
    const x = byName.get(decl.name.text);
    if (x === undefined || x.abstract === true || x.namespace === true) continue;
    if (!extendsStruct(x, struct, byName)) continue;
    if ('none' in hostTypeOf({ kind: 'struct', name: x.decl.name }, c.structs)) continue;
    return ref.name;
  }
  return undefined;
}

export function classMembers(
  name: string,
  decl: ClassDeclaration,
  struct: CollectedStruct,
  c: FaceCtx,
): ClassMember[] {
  const own = struct.decl.name;
  const below = struct.abstract === true ? concreteBelow(own, c) : own;
  const out: ClassMember[] = [];
  const seen = new Set<string>();
  for (const cls of classChain(decl)) {
    for (const m of cls.members) {
      const memberName = declaredNameOf(m);
      if (memberName === undefined) continue;
      const written = writtenMemberName(memberName);
      if (written === undefined) continue;
      const isStatic = isStaticMember(m);
      const accessor = isGetAccessorDeclaration(m) || isSetAccessorDeclaration(m);
      const holder = isPropertyDeclaration(m) && holdsFunction(m) && !isStatic;
      if (!isMethodDeclaration(m) && !accessor && !holder) {
        if (!seen.has(`static ${written}`) && hidesStatic(cls, m, written)) {
          seen.add(`static ${written}`);
          const reason = REASON.staticData(name, written);
          out.push({ kind: 'accessor', name: written, static: true, abstract: false, reason });
        }
        continue;
      }
      const abstract = hasModifier(m, SyntaxKind.AbstractKeyword);
      if (isMethodDeclaration(m) && m.body === undefined && !abstract) continue;
      const key = `${isStatic ? 'static ' : ''}${written}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (isPrivateName(written) || keywordAccessOf(m) !== undefined) continue;
      if (abstract && struct.abstract !== true) continue;
      const owner = isStatic ? own : below;
      const isAbstract = abstract && struct.abstract === true;
      if (accessor) {
        const halves = cls.members.filter(
          (x): x is AccessorDeclaration =>
            (isGetAccessorDeclaration(x) || isSetAccessorDeclaration(x)) &&
            isStaticMember(x) === isStatic &&
            writtenMemberName(x.name) === written,
        );
        const parts: { get?: MemberCall; set?: MemberCall } = {};
        let reason: string | undefined;
        for (const h of halves) {
          const half = isGetAccessorDeclaration(h) ? 'get' : 'set';
          const call =
            owner === undefined
              ? { reason: REASON.abstractMember(name, written) }
              : memberCall(accessorFnName(c.sf, owner, half, written), h, !isStatic, false, c);
          if ('reason' in call) reason ??= call.reason;
          else parts[half] = call;
        }
        out.push({
          kind: 'accessor',
          name: written,
          static: isStatic,
          abstract: isAbstract,
          ...(reason === undefined ? parts : { reason }),
        });
        continue;
      }
      const fn = holder ? (m.initializer as ArrowFunction | FunctionExpression) : m;
      const self = !isStatic && isMethodDeclaration(m) && returnsThis(m.body);
      const builder = isStatic && struct.abstract === true && buildsCallerClass(m);
      const call = builder
        ? { reason: abstractBuilderText(name, written, exportedBelow(own, c)) }
        : owner === undefined
          ? { reason: REASON.abstractMember(name, written) }
          : memberCall(
              methodFnName(c.sf, owner, emittedMemberName(written)),
              fn as SignatureDeclaration,
              !isStatic,
              self,
              c,
            );
      out.push({ kind: 'method', name: written, static: isStatic, abstract: isAbstract, call });
    }
  }
  return out;
}
