// Implements: Rule 8.8, Rule 8.13 (docs/language-design.md; traced in reqs/).
import type { Node, SourceFile } from 'typescript/ast';
import {
  findAncestor,
  isClassDeclaration,
  isClassLikeDeclaration,
  isIdentifier,
  isPropertyDeclaration,
} from 'typescript/ast/is';
import {
  baseNameOf,
  extending,
  inStaticMember,
  lineOf,
  membersOf,
  ownerNamed,
} from '../object-reference/class-lines.js';
import type { NamedPlace } from './named-places.js';

export function placeOfStaticSuper(at: Node): NamedPlace | undefined {
  const around = inStaticMember(at) ? findAncestor(at, isClassLikeDeclaration) : undefined;
  const base = around === undefined ? undefined : baseNameOf(around);
  return base === undefined ? undefined : { root: base.text, steps: [] };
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

export const isAClass = (place: NamedPlace, sourceFile: SourceFile): boolean => {
  if (place.steps.length > 0 || place.orDeeper === true) return false;
  if (place.declared !== undefined) return inStaticMember(place.declared);
  const owner = ownerNamed(place.root, sourceFile);
  return owner !== undefined && isClassDeclaration(owner);
};

export const inItsClass = (place: NamedPlace, sourceFile: SourceFile): NamedPlace => {
  const root = staticFieldOf(place, sourceFile);
  return root === undefined ? place : { ...place, root };
};

export function inEachClass(place: NamedPlace, thisRoot: string): readonly NamedPlace[] {
  const { declared, ...rest } = place;
  if (place.root !== thisRoot || declared === undefined || !inStaticMember(declared))
    return [place];
  const around = findAncestor(declared, isClassDeclaration);
  if (around === undefined) return [place];
  const sourceFile = declared.getSourceFile();
  const names = [around, ...extending(around)].flatMap((c) => c.name?.text ?? []);
  const places = names.map((root) => inItsClass({ ...rest, root }, sourceFile));
  return [...new Map(places.map((p) => [p.root, p])).values()];
}
