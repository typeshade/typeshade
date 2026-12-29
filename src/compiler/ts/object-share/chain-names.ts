import type { CallExpression, Expression, SourceFile, VariableDeclaration } from 'typescript/ast';
import {
  isCallExpression,
  isElementAccessExpression,
  isGetAccessorDeclaration,
  isIdentifier,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { membersRead } from '../object-reference/members.js';
import { sameObjectOf } from '../object-reference/origins.js';
import { bare } from '../object-reference/places.js';
import { nodeRunSet, nodeRunTable } from '../source-file/run-state.js';
import type { Reader } from '../source-types.js';

const bound = nodeRunSet<VariableDeclaration>();
const receivers = nodeRunTable<CallExpression, Expression>();

export const noteNamedThroughChain = (d: VariableDeclaration): void => bound.add(d);

export const noteGivesBackItsReceiver = (call: CallExpression, receiver: Expression): void =>
  void receivers.set(call, receiver);

export const objectGivenBackBy = (
  call: CallExpression,
  sourceFile: SourceFile,
): Expression | undefined => receivers.get(call) ?? sameObjectOf(call, sourceFile);

export const namesFieldThroughChain = (
  d: VariableDeclaration,
  from: Expression,
  reader: Reader,
): boolean =>
  bound.has(d) &&
  isPropertyAccessExpression(from) &&
  !membersRead(from, reader).some(isGetAccessorDeclaration);

export function rootThroughChain(e: Expression, sourceFile: SourceFile): string | undefined {
  let at = bare(e);
  for (;;) {
    if (isIdentifier(at)) return at.text;
    if (isPropertyAccessExpression(at) || isElementAccessExpression(at)) at = bare(at.expression);
    else {
      const object = isCallExpression(at) ? objectGivenBackBy(at, sourceFile) : undefined;
      if (object === undefined) return undefined;
      at = bare(object);
    }
  }
}
