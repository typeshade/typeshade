import type { PropertyAccessExpression, PropertyDeclaration, SourceFile } from 'typescript/ast';
import { isClassLikeDeclaration } from 'typescript/ast/is';
import { keywordAccessOf } from '../class-names/member-modifiers.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { checkKeywordAccess } from '../lower/class-access/checks.js';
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
import { fileRunTable } from '../source-file/run-state.js';

interface HeldName {
  readonly owner?: string | undefined;
  readonly field?: PropertyDeclaration | undefined;
}

const holders = fileRunTable<Map<string, HeldName>>();

export function noteHolder(sourceFile: SourceFile, emitted: string, held: HeldName): void {
  const have = holders.get(sourceFile) ?? new Map<string, HeldName>();
  holders.set(sourceFile, have);
  have.set(emitted, held);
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
      at.field !== undefined &&
      scope.calleeTable().get(name) === held &&
      name.endsWith(`_${emitted}`),
  )?.[1].field;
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

export function heldStatic(
  owner: string,
  member: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
): FuncDecl | undefined {
  const nearest = nearestStaticOf(owner, member, scope, sourceFile);
  if (isAccessorKind(nearest?.kind)) return undefined;
  if (nearest?.kind === 'merged') {
    return emittedCallee(scope, emittedNameOf(nearest.declared[0]!, member));
  }
  for (const at of [owner, scope.staticHolderOf(nearest?.owner ?? owner)]) {
    const name = methodFnName(at, emittedMemberName(member));
    if (holders.get(sourceFile)?.get(name)?.owner === at) return emittedCallee(scope, name);
  }
  return undefined;
}
