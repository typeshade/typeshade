import type { Node } from 'typescript/ast';
import { isGetAccessorDeclaration, isSetAccessorDeclaration } from 'typescript/ast/is';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { CollectedStruct } from '../../struct-model.js';
import { irNameOf, type LoweringScope } from '../../context.js';
import type { MemberFunction } from './model.js';
import { SELF } from '../../receiver-name.js';

export const accessorHalf = (node: Node): 'get' | 'set' | undefined =>
  isGetAccessorDeclaration(node) ? 'get' : isSetAccessorDeclaration(node) ? 'set' : undefined;

export const selfRef = (type: ShaderType, scope?: LoweringScope): Expr => ({
  op: 'varref',
  type,
  name: scope?.resolve('this') ? irNameOf(scope.resolve('this')!) : SELF,
});

export const memberFunctionsOf = (struct: CollectedStruct): readonly MemberFunction[] =>
  [...(struct.members?.methods ?? []), ...(struct.members?.accessors ?? [])]
    .filter((m) => m.body !== undefined)
    .sort((a, b) => a.pos - b.pos);
