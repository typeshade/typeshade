import type { CallExpression, Node, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import { builtinResultType } from '../../../core/builtins/resolve.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import type { LoweringScope } from '../context.js';
import { TS_CODES, type TsCode } from '../codes.js';
import { makeDiagnostic } from '../diagnostic.js';
import { withSpan } from '../span.js';
import { barrierStageMessage } from '../stage-restrictions.js';
import { rootedIn } from './expression-prop/rooted.js';

function pushDiag(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
  node: Node,
  message: string,
  code: TsCode,
): void {
  diagnostics.push(makeDiagnostic(sourceFile, node, message, code));
}

export function lowerBarrierStatement(
  name: string,
  node: CallExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (node.arguments.length !== 0) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `${name} expects 0 arguments, got ${node.arguments.length}.`,
      TS_CODES.ARITY_MISMATCH,
    );
    return undefined;
  }
  const stage = scope.currentStage();
  if (stage === 'vertex' || stage === 'fragment') {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      barrierStageMessage(name, stage),
      TS_CODES.BARRIER_PLACEMENT,
    );
    return undefined;
  }
  const type = builtinResultType(name, []);
  if (type?.kind !== 'void') throw new Error(`${name}: core.def has no row that returns nothing`);
  const call: Expr = { op: 'call', type, fn: name, args: [] };
  return withSpan(call, sourceFile, node);
}

export function lowerWorkgroupUniformLoad(
  args: readonly Expr[],
  node: CallExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const name = 'workgroupUniformLoad';
  if (args.length !== 1) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `${name} expects 1 argument, got ${String(args.length)}.`,
      TS_CODES.ARITY_MISMATCH,
    );
    return undefined;
  }
  const arg = args[0]!;
  if (!rootedIn(arg, scope, ['workgroup'])) {
    pushDiag(
      diagnostics,
      sourceFile,
      node.arguments[0] ?? node,
      `${name} reads WORKGROUP memory; this value is not in it. Declare the variable ` +
        `"let w: workgroup<T>" and read it as ${name}(w).`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  return { op: 'call', type: arg.type, fn: name, args: [arg] };
}
