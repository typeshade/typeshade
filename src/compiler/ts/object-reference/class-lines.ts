import { SyntaxKind } from 'typescript/ast';
import type {
  ClassDeclaration,
  ClassElement,
  ClassLikeDeclaration,
  Identifier,
  InterfaceDeclaration,
  Node,
  SourceFile,
} from 'typescript/ast';
import {
  findAncestor,
  isClassDeclaration,
  isClassElement,
  isClassLikeDeclaration,
  isConstructorDeclaration,
  isIdentifier,
  isInterfaceDeclaration,
  isParameterDeclaration,
  isPrivateIdentifier,
} from 'typescript/ast/is';
import { isStaticMember } from '../class-names/member-modifiers.js';
import { declarationOf } from '../lower/closures.js';
import { fileRunTable, nodeRunTable } from '../source-file/run-state.js';
import { declaredNameOf } from '../syntax/declared-name.js';
import { heritageTarget } from '../syntax/heritage-target.js';
import { mixinBodiesIn, mixinsOver } from './applied-mixins.js';

export type Owner = ClassDeclaration | InterfaceDeclaration;
type Level = ClassLikeDeclaration | InterfaceDeclaration;

export interface Line {
  readonly levels: readonly Level[];
  readonly isWhole: boolean;
}

const OWNERS = fileRunTable<readonly Owner[]>();

function ownersIn(sourceFile: SourceFile): readonly Owner[] {
  const known = OWNERS.get(sourceFile);
  if (known !== undefined) return known;
  const owners: Owner[] = [];
  const visit = (n: Node): void => {
    if (isClassDeclaration(n) || isInterfaceDeclaration(n)) owners.push(n);
    n.forEachChild(visit);
  };
  visit(sourceFile);
  OWNERS.set(sourceFile, owners);
  return owners;
}

export function ownerNamed(name: string, sourceFile: SourceFile): Owner | undefined {
  const [owner, another] = ownersIn(sourceFile).filter((c) => c.name?.text === name);
  return another === undefined ? owner : undefined;
}

export function baseNameOf(owner: ClassLikeDeclaration): Identifier | undefined {
  const [above] =
    owner.heritageClauses?.find((h) => h.token === SyntaxKind.ExtendsKeyword)?.types ?? [];
  const base = above === undefined ? undefined : heritageTarget(above);
  return base !== undefined && isIdentifier(base) ? base : undefined;
}

const MEMBERS = nodeRunTable<Level, ReadonlyMap<string, readonly Node[]>>();

export function membersOf(owner: Level): ReadonlyMap<string, readonly Node[]> {
  const known = MEMBERS.get(owner);
  if (known !== undefined) return known;
  const members = new Map<string, Node[]>();
  const add = (n: Node): void => {
    const name = isParameterDeclaration(n) ? n.name : declaredNameOf(n);
    if (name === undefined || !(isIdentifier(name) || isPrivateIdentifier(name))) return;
    const same = members.get(name.text);
    if (same === undefined) members.set(name.text, [n]);
    else same.push(n);
  };
  owner.members.forEach(add);
  for (const m of owner.members)
    if (isConstructorDeclaration(m)) m.parameters.filter((p) => p.modifiers?.length).forEach(add);
  MEMBERS.set(owner, members);
  return members;
}

function baseOwnerOf(cls: ClassDeclaration): Owner | undefined {
  const { bases, bodies } = mixinsOver(cls);
  const sourceFile = cls.getSourceFile();
  if (bodies.length > 0) {
    return bases[0] === undefined ? undefined : ownerNamed(bases[0], sourceFile);
  }
  const base = baseNameOf(cls);
  if (base === undefined) return undefined;
  const declared = declarationOf(base);
  return declared !== undefined && isClassDeclaration(declared)
    ? declared
    : ownerNamed(base.text, sourceFile);
}

const LINES = nodeRunTable<ClassDeclaration, Line>();

export function lineOf(owner: Owner): Line {
  if (!isClassDeclaration(owner)) return { levels: [owner], isWhole: true };
  const known = LINES.get(owner);
  if (known !== undefined) return known;
  const levels: Level[] = [];
  const seen = new Set<Owner>();
  let isWhole = true;
  for (let at: Owner | undefined = owner; at !== undefined && !seen.has(at);) {
    seen.add(at);
    levels.push(at);
    if (!isClassDeclaration(at)) break;
    const { bases, bodies } = mixinsOver(at);
    levels.push(...bodies);
    const above: Owner | undefined = baseOwnerOf(at);
    const hasBase = at.heritageClauses?.some((h) => h.token === SyntaxKind.ExtendsKeyword) === true;
    const endsInMixin = bodies.length > 0 && bases.length === 0;
    if (hasBase && above === undefined && !endsInMixin) isWhole = false;
    at = above;
  }
  const line = { levels, isWhole };
  LINES.set(owner, line);
  return line;
}

export const everyLevel = (sourceFile: SourceFile): readonly Level[] => [
  ...ownersIn(sourceFile),
  ...mixinBodiesIn(sourceFile),
];

export function linesThrough(
  body: ClassLikeDeclaration,
): readonly { readonly cls: ClassDeclaration; readonly above: Line }[] {
  const through = isClassDeclaration(body)
    ? [body]
    : ownersIn(body.getSourceFile())
        .filter(isClassDeclaration)
        .filter((cls) => mixinsOver(cls).bodies.some((b) => b === body));
  return through.map((cls) => {
    const { levels, isWhole } = lineOf(cls);
    return { cls, above: { levels: levels.slice(levels.indexOf(body) + 1), isWhole } };
  });
}

export const isStatic = (member: Node): boolean =>
  isClassElement(member) && isStaticMember(member as ClassElement);

export function nearest(
  levels: readonly Level[],
  name: string,
  wantsStatic: boolean,
  isStop: (member: Node) => boolean,
): readonly Node[] {
  for (const level of levels) {
    const held = membersOf(level).get(name) ?? [];
    const stops = held.filter((m) => isStatic(m) === wantsStatic && isStop(m));
    if (stops.length > 0) return stops;
  }
  return [];
}

export function memberOf(owner: Owner, name: string): readonly Node[] {
  const { levels } = lineOf(owner);
  return [false, true].flatMap((wantsStatic) => nearest(levels, name, wantsStatic, () => true));
}

export function inStaticMember(at: Node): boolean {
  const member = findAncestor(
    at,
    (n): n is ClassElement => isClassElement(n) && isClassLikeDeclaration(n.parent),
  );
  return member !== undefined && isStatic(member);
}

export function extending(owner: ClassDeclaration): readonly ClassDeclaration[] {
  const classes = ownersIn(owner.getSourceFile()).filter(isClassDeclaration);
  return classes.filter((c) => {
    if (c === owner) return false;
    const { levels, isWhole } = lineOf(c);
    return levels.includes(owner) || (!isWhole && mixinsOver(c).bodies.length > 0);
  });
}
