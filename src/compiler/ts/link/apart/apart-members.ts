// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type {
  Expression,
  Identifier,
  ModuleBlock,
  Node,
  SourceFile,
  Statement,
} from 'typescript/ast';
import {
  isClassDeclaration,
  isFunctionDeclaration,
  isIdentifier,
  isModuleDeclaration,
  isPropertyAccessExpression,
  isVariableDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { isFunctionConstant } from '../../function-constants/reference.js';
import { declarationOf } from '../../lower/closures.js';
import { eachNamespaceStatement, isExported, namespaceMemberName } from '../../namespaces.js';
import { writtenUnder } from '../../syntax/written-under.js';
import { declaredNames, fixedNameOf, hasModifier } from '../statements.js';
import { classNamesOf, type DeclarationOf } from './class-functions.js';

const KEEPS = {
  hostName: 0,
  classMember: 1,
  exportedFunction: 2,
  exportedValue: 3,
  privateClassMember: 4,
  privateValue: 5,
  ambient: 6,
} as const;

interface Holder {
  readonly symbol: string;
  readonly emitted: string;
  readonly keeps: number;
  readonly name: Identifier | undefined;
  readonly prefix: string;
  readonly isEmitted: boolean;
  readonly isWhole: boolean;
}

export interface ApartMember {
  readonly name: Identifier;
  readonly prefix: string;
}

export interface ApartMembers {
  readonly members: readonly ApartMember[];
  readonly flattened: ReadonlySet<string>;
}

const NONE: ApartMembers = { members: [], flattened: new Set() };

interface Home {
  readonly path: string;
  readonly isVisible: boolean;
}

function homeOf(stmt: Statement, idOf: (block: Node) => string): Home {
  const block = stmt.parent;
  if (block.kind === SyntaxKind.SourceFile) return { path: '', isVisible: true };
  const holder = (isModuleDeclaration(block) ? block : block.parent) as Statement & {
    readonly name: Node;
  };
  const around = homeOf(holder, idOf);
  const isShared = isModuleDeclaration(holder.parent) || isExported(holder);
  const isTop = holder.parent.kind === SyntaxKind.SourceFile;
  const written = (holder.name as Identifier).text;
  return {
    path: isShared || isTop ? `${around.path}.${written}` : `${idOf(holder.parent)}.${written}`,
    isVisible: around.isVisible && (isShared || isTop),
  };
}

function readsAnotherFile(expr: Expression, seen: ReadonlySet<Node> = new Set()): boolean {
  const at = writtenUnder(expr);
  if (isPropertyAccessExpression(at)) return readsAnotherFile(at.expression, seen);
  if (!isIdentifier(at)) return false;
  const read = declarationOf(at);
  if (read === undefined) return true;
  if (!isVariableDeclaration(read) || read.initializer === undefined || seen.has(read))
    return false;
  return readsAnotherFile(read.initializer, new Set([...seen, read]));
}

function holdsFunction(name: Identifier): boolean {
  const decl = name.parent;
  if (!isVariableDeclaration(decl))
    return !isFunctionDeclaration(decl) && !isClassDeclaration(decl);
  if (decl.initializer === undefined) return false;
  return isFunctionConstant(decl) || readsAnotherFile(decl.initializer);
}

function keepsOf(stmt: Statement, name: Identifier, isVisible: boolean): number {
  const fixed = fixedNameOf(stmt, name);
  if (fixed === 'entry point' || fixed === 'host function') return KEEPS.hostName;
  if (hasModifier(stmt, SyntaxKind.DeclareKeyword)) return KEEPS.ambient;
  if (!isVisible) return KEEPS.privateValue;
  return isFunctionDeclaration(stmt) ? KEEPS.exportedFunction : KEEPS.exportedValue;
}

function holdersOf(sourceFile: SourceFile, classAt: DeclarationOf): Holder[] {
  const blocks = new Map<Node, string>();
  const idOf = (block: Node): string => {
    if (!blocks.has(block)) blocks.set(block, `#${blocks.size}`);
    return blocks.get(block)!;
  };
  const holders: Holder[] = [];
  eachNamespaceStatement(sourceFile.statements, sourceFile, [], (stmt, prefix) => {
    const isInNamespace = prefix !== '';
    const isClass = isClassDeclaration(stmt);
    if (!isClass && !(isInNamespace && (isVariableStatement(stmt) || isFunctionDeclaration(stmt))))
      return;
    const home = homeOf(stmt, idOf);
    const block = stmt.parent as ModuleBlock | SourceFile;
    const isShared = (name: Identifier): boolean =>
      !isInNamespace ||
      isExported(stmt) ||
      block.statements.some(
        (other) => isExported(other) && declaredNames(other).some((n) => n.text === name.text),
      );
    for (const name of declaredNames(stmt)) {
      const path = isShared(name) ? home.path : idOf(block);
      const symbol = `${path}.${name.text}`;
      const isVisible = home.isVisible && isShared(name);
      const emitted = isInNamespace ? namespaceMemberName(prefix, name.text) : name.text;
      const renamed = isInNamespace ? name : undefined;
      if (isInNamespace) {
        const keeps = keepsOf(stmt, name, isVisible);
        const isWhole = !isFunctionDeclaration(stmt) || stmt.body !== undefined;
        holders.push({ symbol, emitted, keeps, name, prefix, isEmitted: true, isWhole });
      }
      if (!isClass || hasModifier(stmt, SyntaxKind.DeclareKeyword)) continue;
      const { own, inherited } = classNamesOf(stmt, classAt);
      for (const [members, mark] of [
        [own, ''],
        [inherited, '^'],
      ] as const) {
        for (const { member, isStatic, isEmitted } of members) {
          holders.push({
            symbol: `${symbol}.${isStatic ? mark : `${mark}new `}${member}`,
            emitted: namespaceMemberName(emitted, member),
            keeps: isVisible ? KEEPS.classMember : KEEPS.privateClassMember,
            name: renamed,
            prefix,
            isEmitted,
            isWhole: isEmitted,
          });
        }
      }
    }
  });
  return holders;
}

const isDuplicated = (group: readonly Holder[]): boolean =>
  group.some((h) => h.isWhole && group.some((o) => o !== h && o.isWhole && o.symbol === h.symbol));

function movedOf(group: readonly Holder[]): readonly Holder[] {
  if (isDuplicated(group)) return [];
  const emitted = group.filter((h) => h.isEmitted);
  const keeper = emitted.reduce<Holder | undefined>(
    (best, h) => (best === undefined || h.keeps < best.keeps ? h : best),
    undefined,
  );
  if (keeper === undefined) return [];
  const isRead = group.some((h) => !h.isEmitted && h.keeps === KEEPS.classMember);
  return emitted.filter((h) => {
    if (h.name === undefined || h.keeps <= KEEPS.classMember) return false;
    if (keeper.symbol !== h.symbol) {
      return keeper.keeps !== KEEPS.classMember || h.keeps > KEEPS.exportedValue;
    }
    return isRead && h.keeps === KEEPS.privateValue && holdsFunction(h.name);
  });
}

const declarationInFile = (id: Identifier): Node | undefined =>
  isPropertyAccessExpression(id.parent) ? undefined : declarationOf(id);

export function apartMembers(
  sourceFile: SourceFile,
  classAt: DeclarationOf = declarationInFile,
): ApartMembers {
  if (!sourceFile.statements.some(isModuleDeclaration)) return NONE;
  const groups = new Map<string, Holder[]>();
  for (const holder of holdersOf(sourceFile, classAt)) {
    const group = groups.get(holder.emitted);
    if (group === undefined) groups.set(holder.emitted, [holder]);
    else group.push(holder);
  }
  const members = [...groups.values()]
    .filter((group) => group.length > 1)
    .flatMap(movedOf)
    .map((h) => ({ name: h.name!, prefix: h.prefix }));
  return members.length === 0 ? NONE : { members, flattened: new Set(groups.keys()) };
}

export function namesFlattenedUnder(
  { members, flattened }: ApartMembers,
  written: ReadonlySet<string>,
): string[] {
  const prefixes = new Set(members.map((m) => `${m.prefix}_`));
  return [...prefixes].flatMap((prefix) =>
    [...flattened, ...written]
      .filter((n) => n.startsWith(prefix))
      .map((n) => n.slice(prefix.length)),
  );
}
