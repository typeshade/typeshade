import ts from 'typescript';
import { declarationOf } from './declaration-of.js';
import { writtenTypeText } from './written-syntax.js';

export const constantOf = (id: ts.Identifier): readonly [ts.Expression, boolean] | undefined => {
  const d = declarationOf(id.text, id);
  if (d === undefined || !ts.isVariableDeclaration(d) || !(d.parent.flags & ts.NodeFlags.Const))
    return undefined;
  return d.initializer && [d.initializer, writtenTypeText(d, id.getSourceFile()) !== undefined];
};
