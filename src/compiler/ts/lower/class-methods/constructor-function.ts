import type { Identifier, SourceFile } from 'typescript/ast';
import {
  findAncestor,
  isClassLikeDeclaration,
  isIdentifier,
  isParameterPropertyDeclaration,
} from 'typescript/ast/is';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { SourceSpan } from '../../../../core/ir/span.js';
import { structT } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { bodiesOf, levelOfBody } from '../../class-names/class-bodies.js';
import { pushTypeArguments } from '../../generics.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { spanOf } from '../../span.js';
import type { CollectedStruct, FieldInit } from '../../struct-model.js';
import { parseParams } from '../function-signature/parameters.js';
import { functionParams } from '../function-types.js';
import { recordParamDefaults } from '../param-defaults.js';
import type { BaseConstructors } from './base-constructors.js';
import { callsSuper, ctorSuperMethods, superCtorOf } from './constructor-analysis.js';
import { effectiveCtor } from './constructor-owner.js';
import { registry, type ClassFunction, type ParamProp } from './model.js';
import { baseCtorFnName, ctorFnName } from '../../joined-names.js';
import { ancestorsOf } from './super-refs.js';

export interface ConstructorSite {
  readonly fieldInits: readonly FieldInit[];
  readonly bases: BaseConstructors;
  readonly byName: ReadonlyMap<string, CollectedStruct>;
  readonly constructed: ReadonlySet<string>;
  readonly isBuilt: boolean;
  readonly superTargets: ReadonlySet<string>;
  readonly sourceFile: SourceFile;
  readonly diagnostics: TsCompilerDiagnostic[];
  readonly structs: readonly CollectedStruct[];
  readonly shown: string;
  readonly refused: Set<string> | undefined;
}

export function constructorFunction(
  target: CollectedStruct,
  struct: CollectedStruct,
  site: ConstructorSite,
): ClassFunction | undefined {
  const { byName, sourceFile, diagnostics, structs, shown, fieldInits } = site;
  const name = struct.decl.name;
  const targetName = target.decl.name;
  const selfT = structT(targetName);
  const fnName =
    target === struct ? ctorFnName(sourceFile, name) : baseCtorFnName(sourceFile, targetName, name);
  const found =
    struct.abstract && target === struct && !site.superTargets.has(ctorFnName(sourceFile, name))
      ? struct.members?.ctor
        ? { node: struct.members.ctor, owner: struct }
        : undefined
      : effectiveCtor(struct, byName);
  const ctor = found?.node;
  if (struct.abstract && ctor === undefined) return undefined;
  if (ctor === undefined && fieldInits.length === 0 && !site.constructed.has(name)) {
    return undefined;
  }
  pushTypeArguments(found?.owner.binding);
  const ctorFnAt = ctor ? functionParams(ctor) : new Set<number>();
  const params = ctor
    ? parseParams(
        ctor.parameters.filter((_, i) => !ctorFnAt.has(i)),
        sourceFile,
        diagnostics,
        structs,
        undefined,
        { owner: shown, references: true },
      )
    : [];
  if (!params) {
    site.refused?.add(fnName);
    return undefined;
  }
  const stub: FuncDecl = { name: fnName, params, ret: selfT, body: [] };
  if (ctor && ctorFnAt.size === 0) recordParamDefaults(stub, ctor.parameters);
  const propNames = new Set(
    (ctor?.parameters ?? [])
      .filter((p) => isParameterPropertyDeclaration(p, ctor!) && isIdentifier(p.name))
      .map((p) => (p.name as Identifier).text),
  );
  const handedProps = (ctor?.parameters ?? []).flatMap((p, i): ParamProp[] => {
    if (!ctorFnAt.has(i) || !isIdentifier(p.name) || !propNames.has(p.name.text)) return [];
    const field = struct.decl.fields.find((f) => f.name === (p.name as Identifier).text);
    return field === undefined ? [] : [{ name: field.name, type: field.type, handed: p.name }];
  });
  const passedProps: ParamProp[] = params
    .filter(
      (p) =>
        propNames.has(p.name) &&
        struct.decl.fields.some((f) => f.name === p.name && typeKey(f.type) === typeKey(p.type)),
    )
    .map((p) => ({ name: p.name, type: p.type }));
  const paramProps = [...passedProps, ...handedProps];
  const at = ctor ?? struct.members?.node;
  if (at !== undefined) (stub as { span?: SourceSpan }).span = spanOf(sourceFile, at);
  const superCtor = found
    ? superCtorOf(sourceFile, found.owner, byName, {
        name: targetName,
        specialized: site.bases.specialized,
      })
    : undefined;
  const chain = [struct, ...ancestorsOf(name, byName)];
  const ownerAt = levelOfBody(chain, found?.owner.classNode);
  const afterSuperRuns =
    superCtor !== undefined && ctor?.body !== undefined && callsSuper(ctor.body);
  const ownerBodies = found === undefined ? [] : bodiesOf(found.owner);
  const ctorBody = ownerBodies.findIndex((body) => body === ctor?.parent);
  const first: FieldInit[] = [];
  const mixed: FieldInit[] = [];
  const atOwner: FieldInit[] = [];
  const below: FieldInit[] = [];
  for (const f of fieldInits) {
    const body = findAncestor(f.init, isClassLikeDeclaration);
    const depth = ownerAt < 0 ? -1 : chain.findIndex((cls) => cls.decl.name === f.owner);
    if (depth < 0) first.push(f);
    else if (depth > ownerAt) {
      if (superCtor === undefined) first.push(f);
    } else if (depth < ownerAt || ownerBodies.indexOf(body!) < ctorBody) below.push(f);
    else if (ownerBodies.indexOf(body!) === ctorBody) atOwner.push(f);
    else (afterSuperRuns ? mixed : first).push(f);
  }
  const level = site.bases.chain.indexOf(struct);
  const ownerLevel = found === undefined ? level : site.bases.chain.indexOf(found.owner);
  const cf: ClassFunction = {
    stub,
    kind: 'ctor',
    constructs: {
      chain: site.bases.chain,
      level,
      ownerLevel,
      startLevel: superCtor === undefined ? site.bases.chain.length - 1 : ownerLevel,
      isBuilt: site.isBuilt,
    },
    struct: target,
    shown,
    node: ctor,
    receiver: {
      type: selfT,
      mode: 'ctor',
      fieldInits: first,
      shown,
      ...(superCtor !== undefined ? { superCtor } : {}),
      superMethods: ctorSuperMethods(target, found?.owner.decl.name ?? name, byName, ctor),
      ...(paramProps.length > 0 && !afterSuperRuns ? { paramProps } : {}),
      ...(afterSuperRuns
        ? { afterSuper: { mixed, paramProps, fieldInits: atOwner } }
        : atOwner.length > 0
          ? { ownInits: atOwner }
          : {}),
      ...(below.length > 0 ? { afterBody: below } : {}),
    },
    mutates: false,
    ...(target === struct ? {} : { inherited: true as const }),
    ...(ctorFnAt.size > 0 ? { takesFunctions: ctorFnAt } : {}),
    typeArguments: found?.owner.binding,
  };
  registry.set(stub, cf);
  return cf;
}
