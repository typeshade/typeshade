import ts from 'typescript';
import { calleeAt } from './callee-at.js';
import type { ElementReads } from './element-stores.js';

export interface FileTaint {
  readonly vars: Set<ts.Node>;
  readonly names: Set<string>;
  readonly functions: Set<ts.Node>;
  readonly members: Set<ts.Node>;
  readonly memberNames: Set<string>;
  readonly fieldNames: Set<string>;
  readonly untypedFieldNames: Set<string>;
  readonly groups: Map<ts.Node, readonly ts.VariableDeclaration[]>;
  readonly pulled: Map<ts.Node, ts.Expression[]>;
  readonly pulledU32: Set<ts.Node>;
  elementReads?: ElementReads;
}

export function functionTainted(e: ts.Identifier, taint: FileTaint): boolean {
  if (!taint.names.has(e.text)) return false;
  const f = calleeAt(e.text, e, Infinity);
  return f === undefined || f.body === undefined || taint.functions.has(f);
}
