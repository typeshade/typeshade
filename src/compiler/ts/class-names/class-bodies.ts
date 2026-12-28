import type { ClassLikeDeclaration } from 'typescript/ast';
import type { CollectedStruct } from '../struct-model.js';

export const bodiesOf = ({
  classNode,
  mixins = [],
}: CollectedStruct): readonly ClassLikeDeclaration[] =>
  classNode === undefined ? [] : [classNode, ...[...mixins].reverse()];

export const levelOfBody = (
  chain: readonly CollectedStruct[],
  body: ClassLikeDeclaration | undefined,
): number => (body === undefined ? -1 : chain.findIndex((cls) => bodiesOf(cls).includes(body)));
