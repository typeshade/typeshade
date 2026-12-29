// Implements: Rule 8.8, Rule 8.13 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type { Node, SourceFile } from 'typescript/ast';
import {
  findAncestor,
  isClassLikeDeclaration,
  isIdentifier,
  isPropertyDeclaration,
} from 'typescript/ast/is';
import {
  baseNameOf,
  inStaticMember,
  lineOf,
  membersOf,
  ownerNamed,
} from '../object-reference/class-lines.js';
import type { NamedPlace } from './named-places.js';

export function classOfStaticThis(at: Node): NamedPlace | undefined {
  if (!inStaticMember(at)) return undefined;
  const around = findAncestor(at, isClassLikeDeclaration);
  const name =
    around !== undefined && at.kind === SyntaxKind.SuperKeyword ? baseNameOf(around) : around?.name;
  return name === undefined ? undefined : { root: name.text, steps: [] };
}

export function staticFieldOf(place: NamedPlace, sourceFile: SourceFile): string | undefined {
  const [field] = place.steps;
  if (place.declared !== undefined || typeof field !== 'string') return undefined;
  const owner = ownerNamed(place.root, sourceFile);
  if (owner === undefined) return undefined;
  const level = lineOf(owner).levels.find((l) =>
    membersOf(l)
      .get(field)
      ?.some((m) => isPropertyDeclaration(m) && inStaticMember(m.name)),
  );
  const name = level?.name;
  return name !== undefined && isIdentifier(name) ? name.text : undefined;
}

export const inItsClass = (place: NamedPlace, sourceFile: SourceFile): NamedPlace => {
  const root = staticFieldOf(place, sourceFile);
  return root === undefined ? place : { ...place, root };
};
