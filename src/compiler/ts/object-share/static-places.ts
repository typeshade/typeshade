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

const classesOf = (place: NamedPlace, thisRoot: string): readonly string[] | undefined => {
  if (place.root !== thisRoot) return place.declared === undefined ? [place.root] : undefined;
  if (place.declared === undefined || !inStaticMember(place.declared)) return undefined;
  const around = findAncestor(place.declared, isClassDeclaration);
  return around && [around, ...extending(around)].flatMap((c) => c.name?.text ?? []);
};

function lineNamed(root: string, sourceFile: SourceFile): readonly string[] {
  const owner = ownerNamed(root, sourceFile);
  if (owner === undefined || !isClassDeclaration(owner)) return [root];
  return lineOf(owner).levels.flatMap(({ name }) =>
    name !== undefined && isIdentifier(name) ? name.text : [],
  );
}

export function inEachClass(
  place: NamedPlace,
  thisRoot: string,
  sourceFile: SourceFile,
): readonly NamedPlace[] {
  const roots = classesOf(place, thisRoot);
  if (roots === undefined || roots.length === 0) return [place];
  const { declared: _, ...rest } = place;
  const inClasses = roots.flatMap((root) =>
    place.steps.length === 0
      ? lineNamed(root, sourceFile)
      : (staticFieldOf({ ...rest, root }, sourceFile) ?? root),
  );
  return [...new Set(inClasses)].map((root) => ({ ...rest, root }));
}
