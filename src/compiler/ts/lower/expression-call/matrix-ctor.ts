import type { CallExpression, SourceFile } from 'typescript/ast';
import { logicalTypeKey as typeKey } from '../../optional.js';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { f32T, i32T } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import { refuseOptionalUse } from '../optional-values.js';
import { TS_CODES } from '../../codes.js';
import { lowerBeside } from '../counter-reading.js';
import { pushDiag } from '../push-diag.js';

export function broadcastComponentwiseScalar(fn: string, args: readonly Expr[]): Expr[] {
  if ((fn !== 'min' && fn !== 'max') || args.length !== 2) return [...args];
  const first = args[0]!;
  const second = args[1]!;
  if (first.type.kind !== 'vec' || second.type.kind !== 'scalar') return [...args];
  if (first.type.elem !== second.type.scalar) return [...args];
  return [
    first,
    {
      op: 'construct',
      type: first.type,
      args: [second],
    },
  ];
}

export function lowerMatrixCtor(
  shape: { cols: 2 | 3 | 4; rows: 2 | 3 | 4 },
  node: CallExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const { cols, rows } = shape;
  const type: ShaderType = { kind: 'mat', cols, rows, elem: 'f32' };
  const shown = authorTypeText(type);
  const colT: ShaderType = { kind: 'vec', n: rows, elem: 'f32' };
  const args: Expr[] = [];
  const component = node.arguments.length === cols * rows ? f32T : undefined;
  for (const arg of node.arguments) {
    const lowered = lowerBeside(arg, component, sourceFile, scope, diagnostics);
    if (!lowered) return undefined;
    if (refuseOptionalUse(lowered, arg, sourceFile, diagnostics)) return undefined;
    args.push(lowered);
  }

  if (args.length === 0) {
    const zero: Expr = { op: 'lit', type: f32T, value: 0 };
    return {
      op: 'construct',
      type,
      args: Array.from({ length: cols }, () => ({
        op: 'construct' as const,
        type: colT,
        args: Array.from({ length: rows }, () => zero),
      })),
    };
  }

  if (args.length === 1 && args[0]!.type.kind === 'mat') {
    const from = args[0]!;
    const src = from.type as Extract<ShaderType, { kind: 'mat' }>;
    if (src.elem !== 'f32') {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `${shown} cannot be built from ${authorTypeText(src)}: the emulated-double matrices are ` +
          `their own square shapes and do not convert.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    if (src.cols < cols || src.rows < rows) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `${shown} cannot be built from the smaller ${authorTypeText(src)}: this surface truncates a ` +
          `matrix and does not grow one, since the components it would have to invent are a ` +
          `choice the author should make. Write the columns out.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    return {
      op: 'construct',
      type,
      args: Array.from({ length: cols }, (_, c): Expr => {
        const column: Expr = {
          op: 'index',
          type: { kind: 'vec', n: src.rows, elem: 'f32' },
          base: from,
          idx: { op: 'lit', type: i32T, value: c },
        };
        return src.rows === rows
          ? column
          : { op: 'member', type: colT, base: column, field: 'xyzw'.slice(0, rows) };
      }),
    };
  }

  if (
    args.length === cols &&
    args.every((a) => a.type.kind === 'vec' && a.type.n === rows && a.type.elem === 'f32')
  ) {
    return { op: 'construct', type, args };
  }

  if (args.length === cols * rows) {
    const bad = args.findIndex((a) => typeKey(a.type) !== 'f32');
    if (bad >= 0) {
      pushDiag(
        diagnostics,
        sourceFile,
        node.arguments[bad] ?? node,
        `${shown} takes f32 components; argument ${bad + 1} is ${authorTypeText(args[bad]!.type)}.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    return {
      op: 'construct',
      type,
      args: Array.from({ length: cols }, (_, c) => ({
        op: 'construct' as const,
        type: colT,
        args: args.slice(c * rows, c * rows + rows),
      })),
    };
  }

  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `${shown} takes ${cols} vec${rows} columns, ${cols * rows} f32 components, a larger ` +
      `matrix to truncate, or nothing for the zero matrix; got ${args.length} argument(s)` +
      `${args.length > 0 ? ` (${args.map((a) => authorTypeText(a.type)).join(', ')})` : ''}.`,
    TS_CODES.ARITY_MISMATCH,
  );
  return undefined;
}
