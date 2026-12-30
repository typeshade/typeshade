import { originAt, setOrigin } from '../function-values/identity/origin.js';
import { TS_CODES } from '../codes.js';
import { attributeNameOf } from '../attribute.js';
import { misplacedAttribute } from '../builtin-check.js';
import { SyntaxKind } from 'typescript/ast';
import type { AccessorDeclaration, SourceFile } from 'typescript/ast';
import {
  canHaveDecorators,
  isClassLikeDeclaration,
  isDecorator,
  isFunctionExpression,
  isMethodDeclaration,
} from 'typescript/ast/is';
import { logicalTypeKey as typeKey } from '../optional.js';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import type { SourceSpan } from '../../../core/ir/span.js';
import { structT } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import type { CollectedStruct } from '../struct-model.js';
import { authorTypeText } from '../context.js';
import { qualifiedParts } from '../namespaces.js';
import { pushTypeArguments } from '../generics.js';
import { writtenInstanceArgs } from '../generic-structs.js';
import { spanOf } from '../span.js';
import { recordParamDefaults } from './param-defaults.js';
import { applicationHolding } from '../class-names/static-chain.js';
import { buildsCallerClass } from '../class-names/static-this.js';
import { returnsThis } from '../class-names/method-shape.js';
import type { ClassFunction } from './class-methods/model.js';
import { registry, collided } from './class-methods/model.js';
import { accessorFnName, methodFnName } from '../joined-names.js';
import { emittedMemberName } from '../class-names/member-names.js';
import { pushDiag } from './class-methods/push-diag.js';
import { ancestorsOf } from './class-methods/super-refs.js';
import type { ClassBody } from './class-methods/collected-types.js';
import { mutatingBodiesOfAll } from './class-methods/mutation-analysis.js';
import { effectiveMembers } from './class-methods/effective-members.js';
import { callerClassRefusal, accessorSignature } from './class-methods/accessor-signatures.js';
import { literalClassShown } from '../object-classes/registry.js';
import { isCompiledInCopies } from './class-methods/compiled-in-copies.js';
import {
  namesConstructed,
  callsSuper,
  returnsBuiltThis,
  superCtorOf,
} from './class-methods/constructor-analysis.js';
import {
  memberFunctionParams,
  memberNameOf,
  memberSiteOf,
  ownParameters,
} from '../structs/field-function.js';
import { methodSignature } from './class-methods/method-signature.js';
import { baseConstructorsOf } from './class-methods/base-constructors.js';
import { reportEarlyFields } from './class-methods/early-fields.js';
import { reportRedeclaredFields } from './class-methods/redeclared-fields.js';
import { reportUnreadyFunctions } from './class-methods/unready-functions.js';
import { constructorFunction } from './class-methods/constructor-function.js';
import { SELF } from '../receiver-name.js';

function writtenClass(struct: CollectedStruct): string {
  if (struct.classNode === undefined) return struct.decl.name;
  const base = qualifiedParts(struct.classNode).join('.');
  if (struct.binding === undefined) return base;
  const args = writtenInstanceArgs(struct.decl.name, struct.classNode.getSourceFile());
  return `${base}<${args ?? [...struct.binding.values()].map(authorTypeText).join(', ')}>`;
}

const isExportedClass = ({ classNode }: CollectedStruct): boolean =>
  classNode?.modifiers?.some((m) => m.kind === SyntaxKind.ExportKeyword) === true;

export function collectClassFunctions(
  structs: readonly CollectedStruct[],
  sourceFile: SourceFile,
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
    const target = superCtorOf(sourceFile, struct, byName);
    if (target !== undefined) superTargets.add(target.fn);
  }
  const reported = new Set<string>();
  const basesOf = new Map(structs.map((s) => [s.decl.name, baseConstructorsOf(s, byName)]));
  const effectiveOf = new Map(
    structs.map((s) => [
      s.decl.name,
      effectiveMembers(sourceFile, s, byName, basesOf.get(s.decl.name)!.specialized),
    ]),
  );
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
    const unbind = pushTypeArguments(struct.binding);
    try {
      const name = struct.decl.name;
      const selfT = structT(name);
      const effective = effectiveOf.get(name)!;
      const bodies = bodiesOf(struct);
      const mutating = mutatingOf.get(name)!;
      const lost = new Set(
        [struct, ...ancestorsOf(name, byName)].flatMap((s) => [...(s.withheldFunctions ?? [])]),
      );
      for (const suffix of lost) {
        const [half, member] = suffix.split(' ') as [string, string?];
        refused?.add(
          member === undefined
            ? methodFnName(sourceFile, name, half)
            : accessorFnName(sourceFile, name, half as 'get' | 'set', member),
        );
      }
      for (const c of effective.collisions) {
        const key = `${c.at.pos}:${c.message}`;
        if (reported.has(key)) continue;
        reported.add(key);
        pushDiag(diagnostics, sourceFile, c.at, c.message);
      }
      for (const body of bodies) {
        const typeArguments = byName.get(body.declaredIn)?.binding;
        pushTypeArguments(typeArguments);
        const method = body.node;
        const member = body.member;
        const half = body.accessor;
        const isSuperBody = body.isSuper;
        const shown = isSuperBody
          ? `super.${member}`
          : `${literalClassShown(sourceFile, name)}.${member}`;
        const isStatic = body.isStatic;
        const written = memberSiteOf(method);
        const decorated = canHaveDecorators(written)
          ? (written.modifiers?.filter(isDecorator) ?? [])
          : [];
        const marks = decorated.find((d) => attributeNameOf(d) === 'pure');
        const at = marks ?? decorated[0];
        if (at !== undefined && !reported.has(`decorator:${at.pos}`)) {
          reported.add(`decorator:${at.pos}`);
          const owner = isClassLikeDeclaration(written.parent)
            ? written.parent.name?.text
            : undefined;
          if (marks !== undefined)
            pushDiag(
              diagnostics,
              sourceFile,
              marks,
              misplacedAttribute('pure', 'a class member'),
              TS_CODES.ATTRIBUTE_NAME,
            );
          else
            pushDiag(
              diagnostics,
              sourceFile,
              at,
              `A decorator has no place on "${owner ?? name}.${member}"; an entry is a ` +
                `function declaration with a stage attribute, "@vertex export function vs(…) { … }".`,
            );
        }
        if (
          ((isMethodDeclaration(method) || isFunctionExpression(method)) && method.asteriskToken) ||
          method.modifiers?.some((m) => m.kind === SyntaxKind.AsyncKeyword)
        ) {
          refused?.add(body.fnName);
          continue;
        }
        const fnAt = half === undefined ? memberFunctionParams(method) : new Set<number>();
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
                method as AccessorDeclaration,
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
              memberNameOf(method),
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
                { name: SELF, type: selfT, ...(writes ? { mode: 'inout' as const } : {}) },
                ...params,
              ],
          ret,
          body: [],
        };
        (stub as { span?: SourceSpan }).span = spanOf(sourceFile, memberSiteOf(method));
        setOrigin(stub, originAt(method, applicationHolding(struct.classNode, written.parent)));
        (stub as { nameSpan?: SourceSpan }).nameSpan = spanOf(sourceFile, memberNameOf(method));
        const copied = half === undefined && !('apply' in signature) && isCompiledInCopies(method);
        if (fnAt.size === 0 && !copied)
          recordParamDefaults(stub, ownParameters(method), isStatic ? 0 : 1);
        if ('apply' in signature) signature.apply?.(stub);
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
          ...(body.declaredIn !== name || literalClassShown(sourceFile, name) !== name
            ? { inherited: true as const }
            : {}),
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
          typeArguments,
        };
        registry.set(stub, cf);
        if (
          effective.collisions.some((c) => c.fnName === stub.name) ||
          lost.has((half === undefined ? '' : `${half} `) + emittedMemberName(member))
        ) {
          collided.add(stub);
        }
        out.push(cf);
      }
      const bases = basesOf.get(name)!;
      const isBuilt = !struct.abstract && (constructed.has(name) || isExportedClass(struct));
      if (isBuilt) {
        reportEarlyFields(bases, sourceFile, diagnostics, reported);
        reportRedeclaredFields(bases.chain, sourceFile, diagnostics, reported);
        reportUnreadyFunctions(bases.chain, sourceFile, diagnostics, reported);
      }
      for (const base of [name, ...bases.specialized]) {
        const from = byName.get(base)!;
        const cf = constructorFunction(struct, from, {
          fieldInits: effectiveOf.get(base)!.fieldInits,
          bases,
          byName,
          constructed,
          isBuilt,
          superTargets,
          sourceFile,
          diagnostics,
          structs,
          shown: `new ${writtenClass(from)}`,
          refused,
        });
        if (cf !== undefined) out.push(cf);
      }
    } finally {
      unbind();
    }
  }
  return out;
}
