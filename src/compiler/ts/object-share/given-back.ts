import type { CallExpression, Expression, Node } from 'typescript/ast';
import {
  isMethodDeclaration,
  isPropertyAccessExpression,
  isPropertyDeclaration,
} from 'typescript/ast/is';
import { functionHeldBy, returnsThis } from '../class-names/method-shape.js';
import { mayRun, membersRead } from '../object-reference/members.js';
import { sameObjectOf } from '../object-reference/origins.js';
import type { Reader } from '../source-types.js';

export function objectGivenBackBy(call: CallExpression, reader: Reader): Expression | undefined {
  const same = sameObjectOf(call, reader.sourceFile);
  if (same !== undefined || !isPropertyAccessExpression(call.expression)) return same;
  const { expression, name } = call.expression;
  const givesBackThis = (member: Node): boolean => {
    if (isPropertyDeclaration(member)) return returnsThis(functionHeldBy(member)?.body);
    if (!isMethodDeclaration(member) || member.body !== undefined) return false;
    const running = mayRun(expression, name.text, 'method', reader);
    return running.length > 0 && running.every((m) => returnsThis(m.body));
  };
  const members = membersRead(call.expression, reader);
  return members.length > 0 && members.every(givesBackThis) ? expression : undefined;
}
