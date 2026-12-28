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
import { emittedMemberName } from '../class-names/member-names.js';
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

const holders = fileRunTable<Map<string, PropertyDeclaration | undefined>>();

export function noteHolder(
  sourceFile: SourceFile,
  emitted: string,
  field?: PropertyDeclaration,
): void {
  const have = holders.get(sourceFile) ?? new Map<string, PropertyDeclaration | undefined>();
  holders.set(sourceFile, have);
  have.set(emitted, field);
}

export function reachesHeld(
  node: PropertyAccessExpression,
  held: FuncDecl,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const emitted = emittedMemberName(node.name.text);
  const field = [...(holders.get(sourceFile) ?? [])].find(
    ([name, at]) =>
      at !== undefined && scope.calleeTable().get(name) === held && name.endsWith(`_${emitted}`),
  )?.[1];
  return reachesField(node, field, sourceFile, scope, diagnostics);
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
  if (member !== undefined && holders.get(sourceFile)?.has(member) === true) {
    return emittedCallee(scope, member);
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
  const field = holders.get(sourceFile)?.get(emitted);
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
  return [owner, scope.staticHolderOf(nearest?.owner ?? owner)]
    .map((at) => methodFnName(at, emittedMemberName(member)))
    .find((name) => holders.get(sourceFile)?.has(name) === true);
}
