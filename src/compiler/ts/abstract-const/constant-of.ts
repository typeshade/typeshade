import { NodeFlags } from 'typescript/ast';
import type { Expression, Identifier } from 'typescript/ast';
import { isVariableDeclaration } from 'typescript/ast/is';
import { declarationOf } from './declaration-of.js';
import { writtenTypeText } from './written-syntax.js';

export const constantOf = (id: Identifier): readonly [Expression, boolean] | undefined => {
  const d = declarationOf(id.text, id);
  if (d === undefined || !isVariableDeclaration(d) || !(d.parent.flags & NodeFlags.Const))
    return undefined;
  return d.initializer && [d.initializer, writtenTypeText(d, id.getSourceFile()) !== undefined];
};
