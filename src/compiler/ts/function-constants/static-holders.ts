import type { PropertyAccessExpression, SourceFile } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import { emittedMemberName } from '../class-names/member-names.js';
import type { LoweringScope } from '../context.js';
import { emittedCallee } from '../emitted-callee.js';
import { methodFnName } from '../lower/class-methods/model.js';
import { fileRunTable } from '../source-file/run-state.js';

const holders = fileRunTable<Set<string>>();

export function noteStaticHolder(sourceFile: SourceFile, emitted: string): void {
  const have = holders.get(sourceFile) ?? new Set<string>();
  holders.set(sourceFile, have);
  have.add(emitted);
}

export function heldStaticAt(
  node: PropertyAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): FuncDecl | undefined {
  const on = node.expression;
  if (!isIdentifier(on) || scope.resolve(on.text) !== undefined) return undefined;
  return heldStatic(scope.declaredName(on.text) ?? on.text, node.name.text, sourceFile, scope);
}

export function heldStatic(
  owner: string,
  member: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
): FuncDecl | undefined {
  for (const at of [owner, ...scope.ancestorsOf(owner)]) {
    const name = methodFnName(at, emittedMemberName(member));
    if (holders.get(sourceFile)?.has(name) === true) return emittedCallee(scope, name);
  }
  return undefined;
}
