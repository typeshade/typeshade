import type { NamedMemberBase, Node } from 'typescript/ast';
import { isParameterDeclaration } from 'typescript/ast/is';
import { optionalMarkOf } from '../structs/optional-mark.js';

export const isOptional = (member: Node): boolean =>
  isParameterDeclaration(member)
    ? member.questionToken !== undefined
    : optionalMarkOf(member as Node & NamedMemberBase) !== undefined;
