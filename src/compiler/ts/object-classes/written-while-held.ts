// Implements: Rule 8.17, Rule 8.25 (docs/language-design.md; traced in reqs/).
import type { Expression, Identifier, Node, SourceFile } from 'typescript/ast';
import {
  isFunctionDeclaration,
  isFunctionLike,
  isIdentifier,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { originsOf, readsOf } from '../object-reference/origins.js';
import { bare, writeTargets } from '../object-reference/places.js';
import { objectsWrittenBy } from '../object-reference/written.js';
import { accessorReceiver, ownerOf } from '../object-share/uses.js';
import { Reader, loopsAround, within } from '../source-types.js';

function nameOfFunction(fn: Node): Identifier | undefined {
  const at = isFunctionDeclaration(fn) ? fn : fn.parent;
  const named = isFunctionDeclaration(at) || isVariableDeclaration(at) ? at.name : undefined;
  return named !== undefined && isIdentifier(named) ? named : undefined;
}

export function writtenWhileHeld(
  decl: Node,
  literal: Node,
  sourceFile: SourceFile,
): Node | undefined {
  const owner = ownerOf(decl);
  if (owner === undefined || !isVariableDeclaration(decl) || !isIdentifier(decl.name))
    return undefined;
  const { text: name } = decl.name;
  const reader = new Reader(sourceFile);
  const loops = loopsAround(literal, owner).filter((l) => !within(decl, l));
  const reaches = (place: Expression): boolean =>
    originsOf(place, sourceFile).some(
      ({ root }) => isIdentifier(root) && readsOf(root, name, decl, reader).length > 0,
    );
  const writes = (n: Node): boolean => {
    const receiver = accessorReceiver(n, sourceFile);
    return [
      ...writeTargets(n).filter((t) => !isIdentifier(bare(t))),
      ...objectsWrittenBy(n, sourceFile),
      ...(receiver === undefined ? [] : [receiver]),
    ].some(reaches);
  };
  const isLive = (n: Node): boolean => n.end > literal.pos || loops.some((l) => within(n, l));
  const mayRun = (fn: Node): boolean => {
    const named = nameOfFunction(fn);
    const calls = (n: Node, inner: boolean): boolean => {
      if (n === fn || n === named) return false;
      if (isIdentifier(n) && n.text === named?.text) return inner || isLive(n);
      const inside = inner || (n !== owner && isFunctionLike(n));
      return n.forEachChild((c) => calls(c, inside)) === true;
    };
    return named === undefined || isLive(fn) || calls(owner, false);
  };
  let found: Node | undefined;
  const visit = (n: Node, inner: boolean): void => {
    if (found !== undefined) return;
    const inside = inner || (n !== owner && isFunctionLike(n));
    if (inside && !inner && !mayRun(n)) return;
    if ((inside || isLive(n)) && writes(n)) found = n;
    else n.forEachChild((c) => visit(c, inside));
  };
  visit(owner, false);
  return found;
}
