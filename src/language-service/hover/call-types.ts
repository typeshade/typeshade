import type { CallExpression, Node, SourceFile } from 'typescript/ast';
import { isCallExpression, isPropertyAccessExpression } from 'typescript/ast/is';
import { TS_CODES } from '../../compiler/ts/codes.js';
import type { CompileTsSourceResult } from '../../compiler/ts/source-file.js';
import { typeEq, type ShaderType } from '../../core/ir/types.js';

const tables = new WeakMap<CompileTsSourceResult, ReadonlyMap<string, ShaderType>>();

function tableOf(analysis: CompileTsSourceResult): ReadonlyMap<string, ShaderType> {
  const known = tables.get(analysis);
  if (known !== undefined) return known;
  const table = new Map<string, ShaderType>();
  const ambiguous = new Set<string>();
  for (const x of analysis.expressions) {
    const key = `${x.start}:${x.length}`;
    const seen = table.get(key);
    if (seen !== undefined && !typeEq(seen, x.type)) ambiguous.add(key);
    table.set(key, x.type);
  }
  for (const key of ambiguous) table.delete(key);
  tables.set(analysis, table);
  return table;
}

export function loweredTypeAt(
  analysis: CompileTsSourceResult,
  sourceFile: SourceFile,
  node: Node,
): ShaderType | undefined {
  const start = node.getStart(sourceFile);
  return tableOf(analysis).get(`${start}:${node.getEnd() - start}`);
}

export interface CallTypes {
  readonly args: readonly (ShaderType | undefined)[];
  readonly result: ShaderType | undefined;
}

export function callTypesAt(
  analysis: CompileTsSourceResult,
  sourceFile: SourceFile,
  call: CallExpression,
): CallTypes {
  return {
    args: call.arguments.map((arg) => loweredTypeAt(analysis, sourceFile, arg)),
    result: loweredTypeAt(analysis, sourceFile, call),
  };
}

export function callOf(node: Node): CallExpression | undefined {
  const parent = node.parent;
  if (isCallExpression(parent) && parent.expression === node) return parent;
  if (
    isPropertyAccessExpression(parent) &&
    parent.name === node &&
    isCallExpression(parent.parent) &&
    parent.parent.expression === parent
  ) {
    return parent.parent;
  }
  return undefined;
}

export function isRefusedCall(
  analysis: CompileTsSourceResult,
  sourceFile: SourceFile,
  uri: string,
  call: CallExpression,
): boolean {
  if (loweredTypeAt(analysis, sourceFile, call) !== undefined) return false;
  const start = call.getStart(sourceFile);
  return analysis.diagnostics.some(
    (d) =>
      d.category === 'error' &&
      d.code !== TS_CODES.SYNTAX &&
      d.fileName === uri &&
      d.start >= start &&
      d.start + d.length <= call.getEnd(),
  );
}
