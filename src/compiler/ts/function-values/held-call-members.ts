// Implements: Rule 8.17 (docs/language-design.md; traced in reqs/).
import type { Expression, FunctionLikeDeclaration, Node, SourceFile } from 'typescript/ast';
import { isFunctionLike, isGetAccessorDeclaration, isMethodDeclaration } from 'typescript/ast/is';
import { nodeRunTable } from '../source-file/run-state.js';
import { membersNamed } from '../source-types/members.js';
import { memberOrigin } from './identity/members.js';
import type { Origin } from './identity/origin.js';
import { functionValueMembers } from './state.js';

const HELD_TYPES = nodeRunTable<Expression, Set<string>>();

export function noteHeldCall(call: Expression, structName: string): void {
  const types = HELD_TYPES.get(call) ?? new Set<string>();
  HELD_TYPES.set(call, types.add(structName));
}

const REFUSED = nodeRunTable<Node, true>();

export function notedIfRefused<T>(call: Expression, value: T | undefined): T | undefined {
  if (value === undefined) REFUSED.set(call, true);
  return value;
}

export const holdsRefusedCall = (node: Node): boolean =>
  REFUSED.get(node) === true ||
  node.forEachChild((child) => holdsRefusedCall(child) || undefined) === true;

type Written = readonly FunctionLikeDeclaration[] | undefined;

function writtenAt(origin: Origin | undefined, sourceFile: SourceFile, seen: Set<string>): Written {
  if (origin === undefined) return undefined;
  if (origin.kind === 'held') return functionsOf(origin.from, sourceFile, seen);
  if (origin.kind === 'method') {
    const methods = membersNamed(origin.name, sourceFile);
    return methods.length > 0 && methods.every(isMethodDeclaration) ? methods : undefined;
  }
  const { node } = origin;
  return isFunctionLike(node) && !isGetAccessorDeclaration(node)
    ? [node as FunctionLikeDeclaration]
    : undefined;
}

function functionsOf(structName: string, sourceFile: SourceFile, seen: Set<string>): Written {
  if (seen.has(structName)) return [];
  seen.add(structName);
  const found: FunctionLikeDeclaration[] = [];
  for (const name of functionValueMembers(sourceFile, structName)) {
    const written = writtenAt(memberOrigin(sourceFile, structName, name), sourceFile, seen);
    if (written === undefined) return undefined;
    found.push(...written);
  }
  return found;
}

export function functionsOfHeldCall(call: Expression, sourceFile: SourceFile): Written {
  const types = [...(HELD_TYPES.get(call) ?? [])];
  const seen = new Set<string>();
  const each = types.map((name) => functionsOf(name, sourceFile, seen));
  const known = each.flatMap((written) => written ?? []);
  return each.includes(undefined) || known.length === 0 ? undefined : known;
}
