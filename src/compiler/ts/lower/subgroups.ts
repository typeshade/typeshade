import type { CallExpression, Node, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import { i32T, u32T, type ShaderType } from '../../../core/ir/types.js';
import { builtinResultType, supportedRows } from '../../../core/builtins/resolve.js';
import { scalarDomain, valueRowTypes } from '../../../core/builtins/row-types.js';
import { COREDEF } from '../../../core/builtins/coredef.js';
import { SUBGROUP_LANE_READS } from '../../../core/intrinsics.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { authorTypeText } from '../context.js';
import { TS_CODES, type TsCode } from '../codes.js';
import { makeDiagnostic } from '../diagnostic.js';
import { isIntegerLiteralTree, retargetIntLitCtx } from '../lit-coerce.js';
import { withSpan } from '../span.js';
import { holdsDoubles } from '../widen-to-double.js';

function pushDiag(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
  node: Node,
  message: string,
  code: TsCode,
): void {
  diagnostics.push(makeDiagnostic(sourceFile, node, message, code));
}

function takesSentence(name: string): string {
  const rows = supportedRows(name)
    .map((row) => ({ row, types: valueRowTypes(row) }))
    .filter((r) => r.types !== undefined);
  const scalars = new Set<string>();
  let vector = false;
  let scalar = false;
  for (const { row, types } of rows) {
    const head = types!.params[0];
    if (head === undefined) continue;
    const domain =
      head.s in row.implicit ? scalarDomain(row.implicit[head.s]!, COREDEF.matchers) : [head.s];
    for (const s of domain) scalars.add(s);
    if (head.k === 'vec') vector = true;
    else scalar = true;
  }
  const list = [...scalars];
  const named =
    list.length === 1
      ? `${list[0] === 'f32' || list[0] === 'i32' ? 'an' : 'a'} ${list[0]!}`
      : `${list[0] === 'f32' || list[0] === 'i32' ? 'an' : 'a'} ${list.slice(0, -1).join(', ')} or ${list.at(-1)!}`;
  return scalar && vector
    ? `${named}, or a vector of them`
    : vector
      ? `a vector of ${list.join(', ')}`
      : named;
}

function missesDoubles(name: string, type: ShaderType): boolean {
  return holdsDoubles(type) && takesSentence(name).includes('f32');
}

export function lowerSubgroupCall(
  name: string,
  args: Expr[],
  node: CallExpression,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const rows = supportedRows(name);
  const arity = rows[0]?.params.length;
  if (arity === undefined) throw new Error(`${name}: core.def has no SUPPORTED row`);
  if (args.length !== arity) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `${name} expects ${String(arity)} argument(s), got ${String(args.length)}.`,
      TS_CODES.ARITY_MISMATCH,
    );
    return undefined;
  }
  if (SUBGROUP_LANE_READS.has(name) && args.length === 2) {
    const laneNode = node.arguments[1]!;
    if (name === 'subgroupBroadcast' && !isIntegerLiteralTree(laneNode)) {
      pushDiag(
        diagnostics,
        sourceFile,
        laneNode,
        `subgroupBroadcast's lane is a number written in the call (a const-expression in ` +
          `WGSL). For a lane computed at run time write subgroupShuffle(e, id).`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    const takesI32Lane = builtinResultType(name, [args[0]!.type, i32T]) !== undefined;
    const named = takesI32Lane ? 'none' : 'everywhere';
    args[1] = retargetIntLitCtx(args[1]!, laneNode, u32T, true, named);
  }
  const type = builtinResultType(
    name,
    args.map((a) => a.type),
  );
  if (type === undefined) {
    const lane = SUBGROUP_LANE_READS.has(name) && args.length === 2 ? args[1]! : undefined;
    const wrong =
      lane !== undefined && lane.type.kind === 'scalar' && lane.type.scalar === 'u32'
        ? args[0]!
        : (lane ?? args[0]!);
    const message =
      wrong === lane
        ? `${name}'s lane must be a u32; got ${authorTypeText(lane.type)}.`
        : `${name} takes ${takesSentence(name)}; got ${authorTypeText(wrong.type)}.` +
          (missesDoubles(name, wrong.type) ? ` ${name} of a double is not supported yet.` : '');
    pushDiag(
      diagnostics,
      sourceFile,
      node.arguments[wrong === lane ? 1 : 0] ?? node,
      message,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const call: Expr = { op: 'call', type, fn: name, args };
  return withSpan(call, sourceFile, node);
}
