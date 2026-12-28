// Implements: Rule 8.13 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type {
  ClassDeclaration,
  ClassLikeDeclaration,
  Expression,
  Node,
  PropertyAccessExpression,
  PropertyDeclaration,
  SourceFile,
} from 'typescript/ast';
import {
  isClassDeclaration,
  isClassExpression,
  isClassLikeDeclaration,
  isIdentifier,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isPropertyDeclaration,
} from 'typescript/ast/is';
import { fileRunTable } from '../source-file/run-state.js';
import { isStaticMember } from './member-modifiers.js';
import { isPrivateName, writtenMemberName } from './member-names.js';
import { classHolding, classNamed, staticBodies } from './static-chain.js';
import { nearestIn } from './static-member.js';
import { staticThisMember } from './static-this.js';

type Bodies = readonly ClassLikeDeclaration[];

interface Read {
  readonly from: readonly Bodies[];
  readonly field: PropertyDeclaration | undefined;
}

const unparen = (e: Expression): Expression =>
  isParenthesizedExpression(e) ? unparen(e.expression) : e;

function classAround(node: Node): ClassLikeDeclaration | undefined {
  let at: Node | undefined = node.parent;
  while (at !== undefined && !isClassLikeDeclaration(at)) at = at.parent;
  return at;
}

const chainsWith = (
  body: Node | undefined,
  classes: readonly ClassDeclaration[],
): readonly Bodies[] => classes.map(staticBodies).filter((b) => b.some((x) => x === body));

function chainsReadBy(
  access: PropertyAccessExpression,
  classes: readonly ClassDeclaration[],
): readonly Bodies[] {
  const on = unparen(access.expression);
  if (on.kind === SyntaxKind.ThisKeyword) return chainsWith(staticThisMember(on)?.parent, classes);
  if (on.kind === SyntaxKind.SuperKeyword) {
    const around = classAround(on);
    return chainsWith(around, classes).map((b) => b.slice(b.findIndex((x) => x === around) + 1));
  }
  if (!isIdentifier(on) && !isPropertyAccessExpression(on)) return [];
  const cls = classNamed(on);
  return cls !== undefined && isClassDeclaration(cls) ? [staticBodies(cls)] : [];
}

function mixinFieldAround(node: Node): PropertyDeclaration | undefined {
  for (let at: Node | undefined = node; at !== undefined; at = at.parent) {
    if (isPropertyDeclaration(at) && isStaticMember(at) && isClassExpression(at.parent)) return at;
  }
  return undefined;
}

const READS = fileRunTable<ReadonlyMap<string, readonly Read[]>>();

function readsIn(sourceFile: SourceFile): ReadonlyMap<string, readonly Read[]> {
  const had = READS.get(sourceFile);
  if (had !== undefined) return had;
  const classes: ClassDeclaration[] = [];
  const accesses: PropertyAccessExpression[] = [];
  const walk = (n: Node): void => {
    if (isClassDeclaration(n)) classes.push(n);
    if (isPropertyAccessExpression(n)) accesses.push(n);
    n.forEachChild(walk);
  };
  walk(sourceFile);
  const out = new Map<string, Read[]>();
  for (const access of accesses) {
    const from = chainsReadBy(access, classes);
    if (from.length === 0) continue;
    const name = access.name.text;
    out.set(name, [...(out.get(name) ?? []), { from, field: mixinFieldAround(access) }]);
  }
  READS.set(sourceFile, out);
  return out;
}

export function isStaticRead(
  cls: ClassDeclaration,
  body: ClassLikeDeclaration,
  written: string,
): boolean {
  const reads = readsIn(cls.getSourceFile());
  const seen = new Set<PropertyDeclaration>();
  const isRead = (inside: ClassLikeDeclaration, name: string, holder?: ClassDeclaration): boolean =>
    (reads.get(name) ?? []).some(
      ({ from, field }) =>
        from.some(
          (bodies) =>
            reaches(bodies, inside, name) &&
            (holder === undefined || holds(bodies, inside, holder)),
        ) && isFieldRead(field),
    );
  const isFieldRead = (field: PropertyDeclaration | undefined): boolean => {
    if (field === undefined) return true;
    const name = writtenMemberName(field.name);
    if (name === undefined || seen.has(field)) return false;
    seen.add(field);
    return isRead(field.parent as ClassLikeDeclaration, name);
  };
  return isRead(body, written, cls);
}

const reaches = (bodies: Bodies, inside: ClassLikeDeclaration, name: string): boolean =>
  isPrivateName(name) ? bodies.includes(inside) : nearestIn(bodies, name)?.body === inside;

function holds(bodies: Bodies, body: ClassLikeDeclaration, cls: ClassDeclaration): boolean {
  const holder = classHolding(bodies, body);
  return holder === undefined || holder === cls;
}
