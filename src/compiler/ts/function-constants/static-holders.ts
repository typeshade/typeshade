import type {
  Expression,
  PropertyAccessExpression,
  PropertyDeclaration,
  SourceFile,
} from 'typescript/ast';
import { isClassLikeDeclaration, isPropertyAccessExpression } from 'typescript/ast/is';
import { keywordAccessOf } from '../class-names/member-modifiers.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import {
  checkFunctionAccess,
  checkKeywordAccess,
  memberFunctionOf,
} from '../lower/class-access/checks.js';
import { staticOwnerOf } from '../lower/static-field-access.js';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import { emittedMemberName, writtenMemberName } from '../class-names/member-names.js';
import { emittedNameOf } from '../declared-name.js';
import { readsInheritedAccessor } from '../class-names/static-chain.js';
import { nearestStaticOf } from '../class-names/nearest-static.js';
import { isAccessorKind } from '../class-names/static-member.js';
import type { LoweringScope } from '../context.js';
import { emittedCallee } from '../emitted-callee.js';
import { emittedMemberAt } from '../file-function.js';
import { methodFnName } from '../lower/class-methods/model.js';
import { writtenUnder } from '../syntax/written-under.js';
import { fileRunTable } from '../source-file/run-state.js';

interface HeldName {
  readonly owner?: string | undefined;
  readonly field?: PropertyDeclaration | undefined;
}

const holders = fileRunTable<Map<string, HeldName[]>>();

export function noteHolder(sourceFile: SourceFile, emitted: string, held: HeldName): void {
  const have = holders.get(sourceFile) ?? new Map<string, HeldName[]>();
  holders.set(sourceFile, have);
  const others = have.get(emitted)?.filter((h) => h.owner !== held.owner) ?? [];
  have.set(emitted, [...others, held]);
}

function fieldNamed(
  node: PropertyAccessExpression,
  held: readonly HeldName[] | undefined,
): PropertyDeclaration | undefined {
  const fields = held?.flatMap(({ field }) => field ?? []) ?? [];
  return fields.find((f) => writtenMemberName(f.name) === node.name.text);
}

export function reachesHeld(
  node: PropertyAccessExpression,
  held: FuncDecl,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const emitted = emittedMemberName(node.name.text);
  const at = [...(holders.get(sourceFile) ?? [])].find(
    ([name, noted]) =>
      noted.some((h) => h.field !== undefined) &&
      scope.calleeTable().get(name) === held &&
      name.endsWith(`_${emitted}`),
  )?.[1];
  return reachesField(node, fieldNamed(node, at), sourceFile, scope, diagnostics);
}

function reachesField(
  node: PropertyAccessExpression,
  field: PropertyDeclaration | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (field === undefined || !isClassLikeDeclaration(field.parent)) return true;
  return checkKeywordAccess(
    keywordAccessOf(field),
    field.parent,
    node.name.text,
    undefined,
    node.name,
    sourceFile,
    scope,
    diagnostics,
    true,
  );
}

export function heldMemberAt(
  node: PropertyAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): FuncDecl | undefined {
  if (readsInheritedAccessor(node)) return undefined;
  const member = emittedMemberAt(node);
  if (member !== undefined) {
    return holders.get(sourceFile)?.has(member) === true ? emittedCallee(scope, member) : undefined;
  }
  const owner = staticOwnerOf(node.expression, scope);
  return owner === undefined ? undefined : heldStatic(owner, node.name.text, sourceFile, scope);
}

export function reachesGeneric(
  node: PropertyAccessExpression,
  emitted: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const field = fieldNamed(node, holders.get(sourceFile)?.get(emitted));
  return reachesField(node, field, sourceFile, scope, diagnostics);
}

export function checkGenericReach(
  held: Expression | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const at = held && writtenUnder(held);
  if (at === undefined || !isPropertyAccessExpression(at)) return;
  const emitted = genericMemberAt(at, sourceFile, scope);
  if (emitted !== undefined) reachesGeneric(at, emitted, sourceFile, scope, diagnostics);
  else reachesMethod(at, sourceFile, scope, diagnostics);
}

function reachesMethod(
  node: PropertyAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const owner = staticOwnerOf(node.expression, scope);
  const cf = owner && memberFunctionOf(owner, node.name.text, 'method', scope)?.cf;
  if (!cf || cf.kind !== 'static') return;
  checkFunctionAccess(cf, undefined, node.name, sourceFile, scope, diagnostics);
}

export function genericStatic(
  owner: string,
  member: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
): string | undefined {
  const name = heldNameOf(owner, member, sourceFile, scope);
  return scope.isGenericDeclaration(name) ? name : undefined;
}

export function genericMemberAt(
  node: PropertyAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): string | undefined {
  const member = emittedMemberAt(node);
  if (member !== undefined && !readsInheritedAccessor(node)) {
    return scope.isGenericDeclaration(member) ? member : undefined;
  }
  const owner = staticOwnerOf(node.expression, scope);
  return owner === undefined ? undefined : genericStatic(owner, node.name.text, sourceFile, scope);
}

export function heldStatic(
  owner: string,
  member: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
): FuncDecl | undefined {
  const name = heldNameOf(owner, member, sourceFile, scope);
  return name === undefined ? undefined : emittedCallee(scope, name);
}

function heldNameOf(
  owner: string,
  member: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
): string | undefined {
  const nearest = nearestStaticOf(owner, member, scope, sourceFile);
  if (isAccessorKind(nearest?.kind)) return undefined;
  if (nearest?.kind === 'merged') return emittedNameOf(nearest.declared[0]!, member);
  for (const at of [owner, scope.staticHolderOf(nearest?.owner ?? owner)]) {
    const name = methodFnName(at, emittedMemberName(member));
    if (
      holders
        .get(sourceFile)
        ?.get(name)
        ?.some((h) => h.owner === at)
    )
      return name;
  }
  return undefined;
}
