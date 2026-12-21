import ts from 'typescript';
import type { CompileTsSourceResult } from '../../compiler/ts/source-file.js';
import type { ShaderType } from '../../core/ir/types.js';

const tables = new WeakMap<CompileTsSourceResult, ReadonlyMap<string, ShaderType>>();

function tableOf(analysis: CompileTsSourceResult): ReadonlyMap<string, ShaderType> {
  const known = tables.get(analysis);
  if (known !== undefined) return known;
  const table = new Map(analysis.expressions.map((x) => [`${x.start}:${x.length}`, x.type]));
  tables.set(analysis, table);
  return table;
}

export function loweredTypeAt(
  analysis: CompileTsSourceResult,
  sourceFile: ts.SourceFile,
  node: ts.Node,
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
  sourceFile: ts.SourceFile,
  call: ts.CallExpression,
): CallTypes {
  return {
    args: call.arguments.map((arg) => loweredTypeAt(analysis, sourceFile, arg)),
    result: loweredTypeAt(analysis, sourceFile, call),
  };
}

export function callOf(node: ts.Node): ts.CallExpression | undefined {
  const parent = node.parent;
  if (ts.isCallExpression(parent) && parent.expression === node) return parent;
  if (
    ts.isPropertyAccessExpression(parent) &&
    parent.name === node &&
    ts.isCallExpression(parent.parent) &&
    parent.parent.expression === parent
  ) {
    return parent.parent;
  }
  return undefined;
}
