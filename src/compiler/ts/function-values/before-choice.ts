// Implements: Rule 7.9, Rule 8.5 (docs/language-design.md; traced in reqs/).
import type { CallExpression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import { isHandle } from '../../../core/passes/caller-memory.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { isTheSameLater } from '../sequence/arguments.js';
import { isReference } from '../sequence/old-reads.js';
import { mustRunOnce, argumentsRunFirst } from '../sequence/runs-once.js';
import {
  argumentsFor,
  isRefused,
  isRefusedForAll,
  takeTheIdsOf,
  throughHelper,
  type HeldArguments,
  type HeldBody,
} from './held-once.js';
import { functionValueSignature } from './registry.js';
import { functionValueMembers, slotLayoutOf } from './state.js';

const isBinding = (e: Expr, scope: LoweringScope): boolean =>
  e.op === 'varref' && isHandle(e.type) && scope.resolveModuleValue(e.name)?.kind === 'binding';

const lastThatRuns = (args: readonly Expr[], scope: LoweringScope): number =>
  args.reduce((last, arg, i) => (scope.runsCode(arg) ? i : last), -1);

function passesAnObjectFirst({ args, params }: HeldArguments, scope: LoweringScope): boolean {
  const lastRun = lastThatRuns(args, scope);
  return args.some(
    (arg, i) =>
      (params[i]!.mode === 'inout' && mustRunOnce(arg, scope)) ||
      (i < lastRun && isReference(arg.type)),
  );
}

export type BeforeChoice =
  { readonly held: Expr; readonly given: readonly Expr[] } | { readonly call: Expr | undefined };

export function runBeforeChoice(
  node: CallExpression,
  held: Expr,
  body: HeldBody,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): BeforeChoice | undefined {
  const { name } = held.type as { name: string };
  const signature = functionValueSignature(held.type)!;
  const members = functionValueMembers(sourceFile, name);
  if (!scope.canHoist() || members.length < 2) return undefined;
  if (!takeTheIdsOf(held, sourceFile)) return undefined;
  const found: TsCompilerDiagnostic[] = [];
  const { value: passed, drop } = scope.tentatively(() =>
    argumentsFor(node, held, sourceFile, scope, found),
  );
  if (isRefusedForAll(passed)) {
    diagnostics.push(...found);
    return { call: undefined };
  }
  if (
    isRefused(passed) ||
    !argumentsRunFirst(passed.args, scope) ||
    (isReference(signature.ret) && passed.args.every((arg) => scope.isAlreadyHeld(arg)))
  ) {
    drop();
    return undefined;
  }
  diagnostics.push(...found);
  if (passesAnObjectFirst(passed, scope))
    return throughHelper(held, passed, body, sourceFile, scope, diagnostics);
  const lastRun = lastThatRuns(passed.args, scope);
  const mayChange =
    lastRun >= 0 && !scope.runsCode(held) && slotLayoutOf(sourceFile, name).slots.length > 0;
  const settled = mayChange ? scope.hoistBeforeChoice('_callee', held, node.expression) : held;
  const given = passed.args.map((arg, i) =>
    mustRunOnce(arg, scope) || (i < lastRun && !isTheSameLater(arg) && !isBinding(arg, scope))
      ? scope.hoistBeforeChoice('_arg', arg, node.arguments[i]!)
      : arg,
  );
  return { held: settled, given };
}
