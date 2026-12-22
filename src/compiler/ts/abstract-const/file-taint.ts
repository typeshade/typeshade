import type { Expression, Identifier, Node, VariableDeclaration } from 'typescript/ast';
import { calleeAt } from './callee-at.js';
import type { ElementReads } from './element-stores.js';

export interface FileTaint {
  readonly vars: Set<Node>;
  readonly names: Set<string>;
  readonly functions: Set<Node>;
  readonly members: Set<Node>;
  readonly memberNames: Set<string>;
  readonly fieldNames: Set<string>;
  readonly untypedFieldNames: Set<string>;
  readonly groups: Map<Node, readonly VariableDeclaration[]>;
  readonly pulled: Map<Node, Expression[]>;
  readonly pulledU32: Set<Node>;
  elementReads?: ElementReads;
}

export function functionTainted(e: Identifier, taint: FileTaint): boolean {
  if (!taint.names.has(e.text)) return false;
  const f = calleeAt(e.text, e, Infinity);
  return f === undefined || f.body === undefined || taint.functions.has(f);
}
