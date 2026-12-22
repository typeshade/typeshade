// Why: the emitted object is `self_`, not `self`: Tint refuses `self`, a WGSL reserved word.

import { hasNoWrittenResult } from '../abstract-const.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import ts from 'typescript';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import type { SourceSpan } from '../../../core/ir/span.js';
import { structT } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import type { CollectedStruct, FieldInit } from '../struct-model.js';
import { authorTypeText } from '../context.js';
import { qualifiedParts } from '../namespaces.js';
import { currentTypeArguments, pushTypeArguments } from '../generics.js';
import { isGenericClass, writtenInstanceArgs } from '../generic-structs.js';
import { spanOf } from '../span.js';
import { parseReturnType } from './function-signature.js';
import { parseParams } from './function-signature/parameters.js';
import { recordParamDefaults } from './param-defaults.js';
import { functionParams } from './function-types.js';
import { buildsCallerClass, callerClassForm } from '../class-names/static-this.js';
import { returnsThis } from '../class-names/method-shape.js';
import type { MemberFunction, ClassFunction } from './class-methods/model.js';
import { methodFnName, ctorFnName, registry, collided } from './class-methods/model.js';
import { pushDiag } from './class-methods/push-diag.js';
import { ancestorsOf } from './class-methods/super-refs.js';
import type { ClassBody } from './class-methods/collected-types.js';
import { mutatingBodiesOfAll } from './class-methods/mutation-analysis.js';
import {
  effectiveMembers,
  effectiveCtor,
  inheritedBinding,
} from './class-methods/effective-members.js';
import { callerClassRefusal, accessorSignature } from './class-methods/accessor-signatures.js';
import { takesWidthCopies } from '../implicit-parameters.js';
import { usesOwnTypeParameter } from './function/typed-copies.js';
import {
  namesConstructed,
  callsSuper,
  returnsBuiltThis,
  ctorSuperMethods,
  superCtorOf,
} from './class-methods/constructor-analysis.js';

function methodSignature(
  method: MemberFunction,
  shown: string,
  isStatic: boolean,
  selfT: ShaderType,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  structs: readonly CollectedStruct[],
  skip: ReadonlySet<number> = new Set(),
):
  | { params: FuncDecl['params'][number][]; ret: ShaderType; infers?: true; callerClass?: true }
  | undefined {
  const caller = isStatic ? callerClassForm(method) : undefined;
  const written = method.parameters.filter(
    (p, i) => !skip.has(i) && !(caller !== undefined && p === caller.thisParam),
  );
  const params = parseParams(written, sourceFile, diagnostics, structs, undefined, {
    owner: shown,
    forbidSelf: !isStatic,
  });
  if (!params) return undefined;
  if (caller !== undefined) {
    const constraint = (method as ts.MethodDeclaration).typeParameters?.find(
      (p) => p.name.text === caller.typeParam,
    )?.constraint;
    if (
      selfT.kind === 'struct' &&
      isGenericClass(selfT.name, sourceFile) &&
      constraint !== undefined
    ) {
      const bound = parseReturnType(constraint, sourceFile, diagnostics, structs, undefined);
      if (!bound) return undefined;
      return { params, ret: bound, callerClass: true };
    }
    return { params, ret: selfT, callerClass: true };
  }
  if (method.type?.kind === ts.SyntaxKind.ThisType) return { params, ret: selfT };
  const infers = hasNoWrittenResult(method, sourceFile);
  const ret = parseReturnType(
    infers ? undefined : method.type,
    sourceFile,
    diagnostics,
    structs,
    undefined,
  );
  if (!ret) return undefined;
  return infers ? { params, ret, infers: true } : { params, ret };
}

function writtenClass(struct: CollectedStruct): string {
  if (struct.classNode === undefined) return struct.decl.name;
  const base = qualifiedParts(struct.classNode).join('.');
  if (struct.binding === undefined) return base;
  const args = writtenInstanceArgs(struct.decl.name, struct.classNode.getSourceFile());
  return `${base}<${args ?? [...struct.binding.values()].map(authorTypeText).join(', ')}>`;
}

export function collectClassFunctions(
  structs: readonly CollectedStruct[],
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  refused?: Set<string>,
): ClassFunction[] {
  const out: ClassFunction[] = [];
  const byName = new Map(structs.map((s) => [s.decl.name, s]));
  const constructed = namesConstructed(sourceFile, structs, byName);
  const superTargets = new Set<string>();
  for (const struct of structs) {
    const body = struct.members?.ctor?.body;
    if (body === undefined || !callsSuper(body)) continue;
    const target = superCtorOf(struct, byName);
    if (target !== undefined) superTargets.add(target.fn);
  }
  const reported = new Set<string>();
  const effectiveOf = new Map(structs.map((s) => [s.decl.name, effectiveMembers(s, byName)]));
  const bodiesOf = (struct: CollectedStruct): readonly ClassBody[] => {
    const effective = effectiveOf.get(struct.decl.name)!;
    const own =
      struct.binding !== undefined ? effective.bodies.filter((b) => !b.isStatic) : effective.bodies;
    return struct.abstract ? own.filter((b) => b.isStatic && !buildsCallerClass(b.node)) : own;
  };
  const mutatingOf = mutatingBodiesOfAll(
    structs.map((s) => ({ name: s.decl.name, bodies: bodiesOf(s) })),
    byName,
  );
  for (const struct of structs) {
    const unbind = pushTypeArguments(struct.binding ?? inheritedBinding(struct, byName));
    const classTypes = currentTypeArguments();
    try {
      const name = struct.decl.name;
      const selfT = structT(name);
      const members = struct.members;
      const effective = effectiveOf.get(name)!;
      const bodies = bodiesOf(struct);
      const mutating = mutatingOf.get(name)!;
      const lost = new Set(
        [struct, ...ancestorsOf(name, byName)].flatMap((s) => [...(s.withheldFunctions ?? [])]),
      );
      for (const suffix of lost) refused?.add(methodFnName(name, suffix));
      for (const c of effective.collisions) {
        const key = `${c.at.pos}:${c.message}`;
        if (reported.has(key)) continue;
        reported.add(key);
        pushDiag(diagnostics, sourceFile, c.at, c.message);
      }
      for (const body of bodies) {
        const method = body.node;
        const member = body.member;
        const half = body.accessor;
        const isSuperBody = body.isSuper;
        const shown = isSuperBody ? `super.${member}` : `${name}.${member}`;
        const isStatic = body.isStatic;
        const written = method.name.parent;
        const decorated = ts.canHaveDecorators(written) ? (ts.getDecorators(written) ?? []) : [];
        const at = decorated[0];
        if (at !== undefined && !reported.has(`decorator:${at.pos}`)) {
          reported.add(`decorator:${at.pos}`);
          const owner = ts.isClassLike(written.parent) ? written.parent.name?.text : undefined;
          pushDiag(
            diagnostics,
            sourceFile,
            at,
            `A decorator has no place on "${owner ?? name}.${member}"; an entry is a function ` +
              `declaration with a stage attribute, "@vertex export function vs(…) { … }".`,
          );
        }
        if (
          (ts.isMethodDeclaration(method) && method.asteriskToken) ||
          method.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword)
        ) {
          refused?.add(body.fnName);
          continue;
        }
        const fnAt = half === undefined ? functionParams(method) : new Set<number>();
        const signature =
          half === undefined
            ? methodSignature(
                method,
                shown,
                isStatic,
                selfT,
                sourceFile,
                diagnostics,
                structs,
                fnAt,
              )
            : accessorSignature(
                method as ts.AccessorDeclaration,
                half,
                shown,
                selfT,
                sourceFile,
                diagnostics,
                structs,
              );
        if (!signature) {
          refused?.add(body.fnName);
          continue;
        }
        const { params } = signature;
        const declaresOwnClass = typeKey(signature.ret) === typeKey(structT(body.declaredIn));
        if (
          isStatic &&
          half === undefined &&
          body.declaredIn !== name &&
          !('callerClass' in signature) &&
          declaresOwnClass &&
          returnsBuiltThis(method)
        ) {
          const key = `caller-class:${body.declaredIn}.${shown}`;
          if (!reported.has(key)) {
            reported.add(key);
            pushDiag(
              diagnostics,
              sourceFile,
              method.name,
              callerClassRefusal(method, body.declaredIn, name, shown),
            );
          }
        }
        const thisReturning =
          signature.infers === true && half === undefined && !isStatic && returnsThis(method.body);
        const infers = signature.infers === true && !thisReturning;
        const ret =
          thisReturning ||
          (declaresOwnClass &&
            ((half === undefined && !isStatic && returnsThis(method.body)) ||
              (isStatic && body.declaredIn !== name && returnsBuiltThis(method))))
            ? selfT
            : signature.ret;
        const writes = !isStatic && mutating.has(body.fnName);
        const stub: FuncDecl = {
          name: body.fnName,
          params: isStatic
            ? params
            : [
                { name: 'self_', type: selfT, ...(writes ? { mode: 'inout' as const } : {}) },
                ...params,
              ],
          ret,
          body: [],
        };
        (stub as { span?: SourceSpan }).span = spanOf(sourceFile, method);
        (stub as { nameSpan?: SourceSpan }).nameSpan = spanOf(sourceFile, method.name);
        const copied =
          half === undefined &&
          (takesWidthCopies(method) ||
            (usesOwnTypeParameter(method) && !(isStatic && callerClassForm(method) !== undefined)));
        if (fnAt.size === 0 && !copied)
          recordParamDefaults(stub, method.parameters, isStatic ? 0 : 1);
        const cf: ClassFunction = {
          stub,
          kind: isStatic ? 'static' : 'method',
          struct,
          shown,
          node: method,
          receiver: isStatic
            ? undefined
            : {
                type: selfT,
                mode: writes ? 'inout' : 'param',
                fieldInits: [],
                shown,
                superMethods: body.superMethods,
              },
          mutates: writes,
          member,
          ...(half !== undefined ? { accessor: half } : {}),
          ...(isStatic ? { staticOwner: name, staticSuper: body.superMethods } : {}),
          ...(body.declaredIn !== name ? { inherited: true as const } : {}),
          ...(half === undefined &&
          !isStatic &&
          returnsThis(method.body) &&
          typeKey(ret) === typeKey(selfT)
            ? { returnsThis: true as const }
            : {}),
          ...(infers ? { infers: true as const } : {}),
          ...('fromGetter' in signature && signature.fromGetter === true
            ? { valueFromGetter: true as const }
            : {}),
          ...(fnAt.size > 0 || copied ? { takesFunctions: fnAt } : {}),
          ...(classTypes !== undefined ? { typeArguments: classTypes } : {}),
        };
        registry.set(stub, cf);
        if (
          effective.collisions.some((c) => c.fnName === stub.name) ||
          lost.has(stub.name.slice(name.length + 1))
        ) {
          collided.add(stub);
        }
        out.push(cf);
      }
      const fieldInits = effective.fieldInits;
      const found =
        struct.abstract && !superTargets.has(ctorFnName(name))
          ? struct.members?.ctor
            ? { node: struct.members.ctor, owner: struct }
            : undefined
          : effectiveCtor(struct, byName);
      const ctor = found?.node;
      if (struct.abstract && ctor === undefined) continue;
      if (ctor === undefined && fieldInits.length === 0 && !constructed.has(name)) continue;
      const shown = `new ${writtenClass(struct)}`;
      const ctorFnAt = ctor ? functionParams(ctor) : new Set<number>();
      const params = ctor
        ? parseParams(
            ctor.parameters.filter((_, i) => !ctorFnAt.has(i)),
            sourceFile,
            diagnostics,
            structs,
            undefined,
            { owner: shown, forbidSelf: true },
          )
        : [];
      if (!params) {
        refused?.add(ctorFnName(name));
        continue;
      }
      const stub: FuncDecl = { name: ctorFnName(name), params, ret: selfT, body: [] };
      if (ctor && ctorFnAt.size === 0) recordParamDefaults(stub, ctor.parameters);
      const propNames = new Set(
        (ctor?.parameters ?? [])
          .filter((p) => ts.isParameterPropertyDeclaration(p, ctor!) && ts.isIdentifier(p.name))
          .map((p) => (p.name as ts.Identifier).text),
      );
      const paramProps = params
        .filter(
          (p) =>
            propNames.has(p.name) &&
            struct.decl.fields.some(
              (f) => f.name === p.name && typeKey(f.type) === typeKey(p.type),
            ),
        )
        .map((p) => ({ name: p.name, type: p.type }));
      const at = ctor ?? members?.node;
      if (at !== undefined) (stub as { span?: SourceSpan }).span = spanOf(sourceFile, at);
      const superCtor = found ? superCtorOf(found.owner, byName) : undefined;
      const chain: readonly (ts.ClassLikeDeclaration | undefined)[] = [
        struct,
        ...ancestorsOf(name, byName),
      ].map((c) => c.classNode);
      const ownerAt = found?.owner.classNode ? chain.indexOf(found.owner.classNode) : -1;
      const afterSuperRuns =
        superCtor !== undefined && ctor?.body !== undefined && callsSuper(ctor.body);
      const first: FieldInit[] = [];
      const atOwner: FieldInit[] = [];
      const below: FieldInit[] = [];
      for (const f of fieldInits) {
        const cls = ts.findAncestor(f.init, ts.isClassLike);
        const depth = ownerAt < 0 || cls === undefined ? -1 : chain.indexOf(cls);
        if (depth < 0) first.push(f);
        else if (depth > ownerAt) {
          if (superCtor === undefined) first.push(f);
        } else if (depth === ownerAt) atOwner.push(f);
        else below.push(f);
      }
      const cf: ClassFunction = {
        stub,
        kind: 'ctor',
        struct,
        shown,
        node: ctor,
        receiver: {
          type: selfT,
          mode: 'ctor',
          fieldInits: first,
          shown,
          ...(superCtor !== undefined ? { superCtor } : {}),
          superMethods: ctorSuperMethods(struct, found?.owner.decl.name ?? name, byName, ctor),
          ...(paramProps.length > 0 && !afterSuperRuns ? { paramProps } : {}),
          ...(afterSuperRuns
            ? { afterSuper: { paramProps, fieldInits: atOwner } }
            : atOwner.length > 0
              ? { ownInits: atOwner }
              : {}),
          ...(below.length > 0 ? { afterBody: below } : {}),
        },
        mutates: false,
        ...(ctorFnAt.size > 0 ? { takesFunctions: ctorFnAt } : {}),
        ...(classTypes !== undefined ? { typeArguments: classTypes } : {}),
      };
      registry.set(stub, cf);
      out.push(cf);
    } finally {
      unbind();
    }
  }
  return out;
}
