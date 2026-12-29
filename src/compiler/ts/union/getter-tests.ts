// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { Expression, Node, SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { mustRunOnce } from '../../../core/passes/runs-once.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { memberFunctionOf } from '../lower/class-access/checks.js';
import { fileRunTable } from '../source-file/run-state.js';
import { refuseUnionUse, tagsLeft } from './read.js';
import { unionMembers } from './registry.js';

interface GetterTest {
  readonly getters: readonly string[];
  readonly refusal: readonly TsCompilerDiagnostic[];
}

const TESTS = fileRunTable<Map<Node, GetterTest>>();

function gettersOf(value: Expr, name: string, operand: Expression, scope: LoweringScope): string[] {
  const left = tagsLeft(value.type, operand, scope) ?? ~0;
  return unionMembers(value.type)!.flatMap((m, tag) => {
    if (m.kind !== 'struct' || (left & (1 << tag)) === 0) return [];
    if (scope.structByName(m.name)?.fields.some((f) => f.name === name)) return [];
    const getter = memberFunctionOf(m.name, name, 'get', scope);
    return getter === undefined ? [] : [getter.decl.name];
  });
}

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
  const tests = TESTS.get(sourceFile) ?? new Map<Node, GetterTest>();
  TESTS.set(sourceFile, tests.set(operand, { getters, refusal }));
}

const changesState = (name: string, funcs: readonly FuncDecl[]): boolean =>
  funcs.some(
    (f) =>
      f.name === name &&
      mustRunOnce({ op: 'call', type: f.ret, fn: name, args: [], declRef: f }, funcs),
  );

export function refuseGetterTestsThatSkipAnEffect(
  funcs: readonly FuncDecl[],
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  for (const { getters, refusal } of TESTS.get(sourceFile)?.values() ?? [])
    if (getters.some((g) => changesState(g, funcs))) diagnostics.push(...refusal);
}
