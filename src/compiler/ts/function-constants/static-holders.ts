import type { PropertyAccessExpression, PropertyDeclaration, SourceFile } from 'typescript/ast';
import { isClassLikeDeclaration, isIdentifier } from 'typescript/ast/is';
import { keywordAccessOf } from '../class-names/member-modifiers.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { declaresStaticFunction, staticFieldDeclaration } from '../class-names/static-fields.js';
import { checkKeywordAccess } from '../lower/class-access/checks.js';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import { emittedMemberName } from '../class-names/member-names.js';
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
  const member = emittedMemberAt(node);
  if (member !== undefined) {
    return holders.get(sourceFile)?.has(member) === true ? emittedCallee(scope, member) : undefined;
  }
  const on = node.expression;
  if (!isIdentifier(on) || scope.resolve(on.text) !== undefined) return undefined;
  return heldStatic(scope.declaredName(on.text) ?? on.text, node, sourceFile, scope);
}

const declaresStatic = (owner: string, written: string, sourceFile: SourceFile): boolean =>
  declaresStaticFunction(owner, written, sourceFile) ||
  staticFieldDeclaration(owner, emittedMemberName(written), sourceFile) !== undefined;

export function heldStatic(
  owner: string,
  node: PropertyAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): FuncDecl | undefined {
  const held = holders.get(sourceFile);
  const member = emittedMemberAt(node);
  if (member !== undefined) return held?.has(member) ? emittedCallee(scope, member) : undefined;
  for (const at of [owner, ...scope.ancestorsOf(owner)]) {
    const name = methodFnName(at, emittedMemberName(node.name.text));
    if (held?.get(name)?.owner === at) return emittedCallee(scope, name);
    if (declaresStatic(at, node.name.text, sourceFile)) return undefined;
  }
  return undefined;
}
