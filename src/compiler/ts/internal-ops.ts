import type { CallExpression, Node, SourceFile } from 'typescript/ast';
import type { Expr } from '../../core/ir/nodes.js';
import { f64T, i32T, u32T, type ShaderType } from '../../core/ir/types.js';
import { logicalTypeKey as typeKey } from './optional.js';
import { TS_CODES, type TsCode } from './codes.js';
import { makeDiagnostic } from './diagnostic.js';
import { authorTypeText } from './context.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';

export interface InternalOp {
  readonly params: readonly ShaderType[];
  readonly result: ShaderType;
}

export const INTERNAL_OPS: Readonly<Record<string, InternalOp>> = {
  __f64Hi: { params: [f64T], result: u32T },
  __f64Lo: { params: [f64T], result: u32T },
  __f64FromWords: { params: [u32T, u32T], result: f64T },
  __f64ToI32: { params: [f64T], result: i32T },
};

function pushDiag(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
  node: Node,
  message: string,
  code: TsCode,
): void {
  diagnostics.push(makeDiagnostic(sourceFile, node, message, code));
}

let enabled = false;

export function withInternalOps<R>(f: () => R): R {
  const was = enabled;
  enabled = true;
  try {
    return f();
  } finally {
    enabled = was;
  }
}

export function internalOpOf(name: string): InternalOp | undefined {
  return enabled && Object.hasOwn(INTERNAL_OPS, name) ? INTERNAL_OPS[name] : undefined;
}

export function lowerInternalOp(
  name: string,
  op: InternalOp,
  args: readonly Expr[],
  node: CallExpression,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (args.length !== op.params.length) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `${name} takes ${String(op.params.length)} argument(s); got ${String(args.length)}.`,
      TS_CODES.ARITY_MISMATCH,
    );
    return undefined;
  }
  for (const [i, p] of op.params.entries()) {
    if (typeKey(args[i]!.type) === typeKey(p)) continue;
    pushDiag(
      diagnostics,
      sourceFile,
      node.arguments[i]!,
      `${name} takes ${authorTypeText(p)} as argument ${String(i + 1)}; got ${authorTypeText(args[i]!.type)}.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  return { op: 'call', type: op.result, fn: name, args: [...args] };
}
