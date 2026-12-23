import type { CallExpression, SourceFile } from 'typescript/ast';
import { logicalTypeKey as typeKey } from '../../optional.js';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { f32T, f64T, i32T } from '../../../../core/ir/types.js';
import { retargetLit } from '../../numeric.js';
import { matrixTypeOf } from '../../type-map/matrix.js';
import { vectorCtorType } from './vector-ctor.js';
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
  const type = writtenMatrixType(shape, node, sourceFile, diagnostics);
  if (type === undefined) return undefined;
  const { elem } = type;
  const elemT = elem === 'f64' ? f64T : f32T;
  const shown = authorTypeText(type);
  const colT = vectorCtorType(rows, elem);
  const args: Expr[] = [];
  const component = node.arguments.length === cols * rows ? f32T : undefined;
  for (const arg of node.arguments) {
    const lowered = lowerBeside(arg, component, sourceFile, scope, diagnostics);
    if (!lowered) return undefined;
    if (refuseOptionalUse(lowered, arg, sourceFile, diagnostics)) return undefined;
    args.push(elem === 'f64' ? retargetLit(lowered, arg, f64T) : lowered);
  }

  if (args.length === 0) {
    const zero: Expr = { op: 'lit', type: elemT, value: 0 };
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
    const sameShape = src.cols === cols && src.rows === rows;
    const cut: Expr =
      sameShape && src.elem !== elem ? from : truncated(from, src, { ...type, elem: src.elem });
    return src.elem === elem ? cut : { op: 'construct', type, args: [cut] };
  }

  if (args.length === cols && args.every((a) => typeKey(a.type) === typeKey(colT))) {
    return { op: 'construct', type, args };
  }

  if (args.length === cols * rows) {
    const bad = args.findIndex((a) => typeKey(a.type) !== elem);
    if (bad >= 0) {
      const given = args[bad]!.type;
      pushDiag(
        diagnostics,
        sourceFile,
        node.arguments[bad] ?? node,
        `${shown} takes ${elem} components; argument ${bad + 1} is ${authorTypeText(given)}.` +
          (elem === 'f64' && typeKey(given) === 'f32' ? ' Widen it first, f64(x).' : ''),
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
    `${shown} takes ${cols} ${authorTypeText(colT)} columns, ${cols * rows} ${elem} components, a ` +
      `larger matrix to truncate, or nothing for the zero matrix; got ${args.length} argument(s)` +
      `${args.length > 0 ? ` (${args.map((a) => authorTypeText(a.type)).join(', ')})` : ''}.`,
    TS_CODES.ARITY_MISMATCH,
  );
  return undefined;
}

function writtenMatrixType(
  shape: { cols: 2 | 3 | 4; rows: 2 | 3 | 4 },
  node: CallExpression,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Extract<ShaderType, { kind: 'mat' }> | undefined {
  const name = node.expression.getText(sourceFile);
  const elemArg = node.typeArguments?.[0];
  const type = matrixTypeOf(name, [shape.cols, shape.rows], elemArg, node, sourceFile, diagnostics);
  if (type?.elem !== 'f64' || !name.endsWith('f')) return type;
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `${name}<f64> names two element types; ${name} is already f32. Write ${name.slice(0, -1)}<f64>.`,
    TS_CODES.TYPE_MISMATCH,
  );
  return undefined;
}

function truncated(
  from: Expr,
  src: Extract<ShaderType, { kind: 'mat' }>,
  to: Extract<ShaderType, { kind: 'mat' }>,
): Expr {
  const colT = vectorCtorType(to.rows, to.elem);
  return {
    op: 'construct',
    type: to,
    args: Array.from({ length: to.cols }, (_, c): Expr => {
      const column: Expr = {
        op: 'index',
        type: vectorCtorType(src.rows, src.elem),
        base: from,
        idx: { op: 'lit', type: i32T, value: c },
      };
      return src.rows === to.rows
        ? column
        : { op: 'member', type: colT, base: column, field: 'xyzw'.slice(0, to.rows) };
    }),
  };
}
