// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { Expression, SourceFile } from 'typescript/ast';
import { externFnsOf } from '../../../core/ir/host-functions.js';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { mustRunOnce } from '../../../core/passes/runs-once.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { externsOf } from '../host-functions/registry.js';
import { memberFunctionOf } from '../lower/class-access/checks.js';
import { deferRefusal } from '../lower/deferred-refusals.js';
import { EVERY_TAG, holdsTag } from './classes.js';
import { refuseUnionUse, tagsLeft } from './read.js';
import { unionMembers } from './registry.js';

function gettersOf(value: Expr, name: string, operand: Expression, scope: LoweringScope): string[] {
  const left = tagsLeft(value.type, operand, scope) ?? EVERY_TAG;
  return unionMembers(value.type)!.flatMap((m, tag) => {
    if (m.kind !== 'struct' || !holdsTag(left, tag)) return [];
    if (scope.structByName(m.name)?.fields.some((f) => f.name === name)) return [];
    const getter = memberFunctionOf(m.name, name, 'get', scope);
    return getter === undefined ? [] : [getter.decl.name];
  });
}

const pureHostsOf = (sourceFile: SourceFile): ReadonlySet<string> =>
  new Set(
    externFnsOf(externsOf(sourceFile))
      .filter((h) => h.pure === true)
      .map((h) => h.name),
  );

const changesState = (
  name: string,
  funcs: readonly FuncDecl[],
  droppable: ReadonlySet<string>,
): boolean =>
  funcs.some(
    (f) =>
      f.name === name &&
      mustRunOnce({ op: 'call', type: f.ret, fn: name, args: [], declRef: f }, funcs, droppable),
  );

export function noteGetterTest(
  value: Expr,
  name: string,
  operand: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): void {
  const getters = gettersOf(value, name, operand, scope);
  if (getters.length === 0) return;
  const refusal: TsCompilerDiagnostic[] = [];
  refuseUnionUse(value, operand, sourceFile, scope, refusal);
  deferRefusal(sourceFile, operand, (funcs) =>
    getters.some((g) => changesState(g, funcs, pureHostsOf(sourceFile))) ? refusal : [],
  );
}
