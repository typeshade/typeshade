// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type { Identifier, Node, SourceFile, Statement } from 'typescript/ast';
import {
  isClassDeclaration,
  isFunctionDeclaration,
  isModuleDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { declarationOf } from '../../lower/closures.js';
import { eachNamespaceStatement, isExported, namespaceMemberName } from '../../namespaces.js';
import { declaredNames, fixedNameOf } from '../statements.js';
import { classNamesOf, type DeclarationOf } from './class-functions.js';

const KEEPS = { fixed: 0, exported: 1, private: 2 } as const;

interface Holder {
  readonly symbol: string;
  readonly emitted: string;
  readonly keeps: number;
  readonly name: Identifier;
  readonly prefix: string;
  readonly isWhole: boolean;
  readonly isEmitted?: boolean;
  readonly hiddenBy?: string | undefined;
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
  const isShared = isExported(holder);
  const isTop = holder.parent.kind === SyntaxKind.SourceFile;
  const written = (holder.name as Identifier).text;
  return {
    path: isShared || isTop ? `${around.path}.${written}` : `${idOf(holder.parent)}.${written}`,
    isVisible: around.isVisible && (isShared || isTop),
  };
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
    if (isInNamespace && !isClass && !isVariableStatement(stmt) && !isFunctionDeclaration(stmt))
      return;
    const home = homeOf(stmt, idOf);
    const isShared = !isInNamespace || isExported(stmt);
    const path = isShared ? home.path : idOf(stmt.parent);
    const rank = home.isVisible && isShared ? KEEPS.exported : KEEPS.private;
    for (const name of declaredNames(stmt)) {
      const symbol = `${path}.${name.text}`;
      const emitted = isInNamespace ? namespaceMemberName(prefix, name.text) : name.text;
      const isFixed = !isInNamespace || fixedNameOf(stmt, name) === 'entry point';
      const keeps = isFixed ? KEEPS.fixed : rank;
      const isWhole = !isFunctionDeclaration(stmt) || stmt.body !== undefined;
      holders.push({ symbol, emitted, keeps, name, prefix, isWhole });
      if (!isClass) continue;
      const { own, inherited } = classNamesOf(stmt, classAt);
      const hold = (
        member: string,
        held: string,
        more?: Pick<Holder, 'isEmitted' | 'hiddenBy'>,
      ): void => {
        holders.push({
          symbol: `${symbol}.${held}`,
          emitted: namespaceMemberName(emitted, member),
          keeps: isInNamespace ? rank : KEEPS.fixed,
          name,
          prefix,
          isWhole: true,
          ...more,
        });
      };
      for (const { member, isStatic } of own) hold(member, isStatic ? member : `new ${member}`);
      for (const { member, isStatic, isEmitted } of inherited) {
        const hiddenBy = isStatic ? `${symbol}.${member}` : undefined;
        hold(member, isStatic ? `^${member}` : `^new ${member}`, { isEmitted, hiddenBy });
      }
    }
  });
  const hiding = new Set(holders.map((h) => h.hiddenBy));
  return holders
    .filter((h) => h.isEmitted !== false)
    .map((h) => (hiding.has(h.symbol) ? { ...h, keeps: KEEPS.fixed } : h));
}

const isDuplicated = (group: readonly Holder[]): boolean =>
  group.some((h) => h.isWhole && group.some((o) => o !== h && o.isWhole && o.symbol === h.symbol));

function movedOf(group: readonly Holder[]): readonly Holder[] {
  if (isDuplicated(group)) return [];
  const keeper = group.reduce((best, h) => (h.keeps < best.keeps ? h : best));
  return group.filter((h) => h.keeps !== KEEPS.fixed && h.symbol !== keeper.symbol);
}

export function apartMembers(
  sourceFile: SourceFile,
  classAt: DeclarationOf = declarationOf,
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
    .map((h) => ({ name: h.name, prefix: h.prefix }));
  return members.length === 0 ? NONE : { members, flattened: new Set(groups.keys()) };
}
