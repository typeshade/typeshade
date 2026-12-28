import type { Node, Statement } from 'typescript/ast';
import {
  isClassDeclaration,
  isEnumDeclaration,
  isFunctionDeclaration,
  isIdentifier,
  isInterfaceDeclaration,
  isModuleDeclaration,
  isTypeAliasDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { holdsValues } from '../declared-name.js';
import type { Symbol } from 'typescript/sync';
import type { LinkSymbols } from './link-symbols.js';
import { declaredNames, isTopLevelDeclaration, topStatementOf } from './statements.js';
import type { ProgramFile, Unit } from './types.js';

export interface Units {
  readonly units: readonly Unit[];
  readonly unitOfStatement: ReadonlyMap<Statement, Unit>;
  readonly declarationsBeside: ReadonlyMap<Unit, readonly Unit[]>;
  unitsOf(symbol: Symbol): Unit[];
  topNameOf(symbol: Symbol, space?: NameSpace): { unit: Unit; name: string } | undefined;
}

export type NameSpace = 'type' | 'value';

export const declaresTypeAlone = (node: Node): boolean =>
  isInterfaceDeclaration(node) || isTypeAliasDeclaration(node);

const isIn = (space: NameSpace, node: Node): boolean =>
  space === 'value'
    ? !declaresTypeAlone(node)
    : declaresTypeAlone(node) || isClassDeclaration(node) || isEnumDeclaration(node);

function declarationGroups(units: readonly Unit[]): Map<Unit, readonly Unit[]> {
  const declarationsBeside = new Map<Unit, readonly Unit[]>();
  const groups = new Map<string, Unit[]>();
  for (const u of units) {
    if (!isFunctionDeclaration(u.stmt) && !isEnumDeclaration(u.stmt)) continue;
    if (u.names.length !== 1) continue;
    const k = `${u.file.name}\0${u.names[0]!.text}`;
    groups.set(k, [...(groups.get(k) ?? []), u]);
  }
  for (const group of groups.values()) {
    for (const u of group) declarationsBeside.set(u, group);
    joinUnits(group);
  }
  return declarationsBeside;
}

function joinUnits(group: readonly Unit[]): void {
  for (const u of group) for (const other of group) if (other !== u) u.refs.add(other);
}

function joinMergedNamespaces(units: readonly Unit[]): void {
  const namespaces = units.filter((u) => isModuleDeclaration(u.stmt) && holdsValues(u.stmt));
  for (const ns of namespaces) {
    const name = ns.names[0]!.text;
    joinUnits(
      units.filter(
        (u) =>
          u === ns ||
          (u.file === ns.file &&
            !declaresTypeAlone(u.stmt) &&
            !isVariableStatement(u.stmt) &&
            u.names[0]!.text === name),
      ),
    );
  }
}

export function unitsOfFiles(files: readonly ProgramFile[], symbols: LinkSymbols): Units {
  const units: Unit[] = [];
  const unitOfStatement = new Map<Statement, Unit>();
  for (const f of files) {
    for (const stmt of f.sf.statements) {
      const names = declaredNames(stmt);
      if (names.length === 0) continue;
      const unit: Unit = { file: f, stmt, names, refs: new Set() };
      units.push(unit);
      unitOfStatement.set(stmt, unit);
    }
  }
  joinMergedNamespaces(units);
  const unitOfDeclaration = (declaration: Node): Unit | undefined => {
    const stmt = topStatementOf(declaration);
    return stmt === undefined ? undefined : unitOfStatement.get(stmt);
  };
  return {
    units,
    unitOfStatement,
    declarationsBeside: declarationGroups(units),
    unitsOf(symbol) {
      const out: Unit[] = [];
      for (const d of symbols.declarationsOf(symbol)) {
        const u = unitOfDeclaration(d);
        if (u !== undefined && !out.includes(u)) out.push(u);
      }
      return out;
    },
    topNameOf(symbol, space = 'value') {
      const found = symbols.declarationsOf(symbol).flatMap((d) => {
        const unit = isTopLevelDeclaration(d) ? unitOfDeclaration(d) : undefined;
        const name = (d as { name?: Node }).name;
        return unit !== undefined && name !== undefined && isIdentifier(name)
          ? [{ unit, name: name.text, declaration: d }]
          : [];
      });
      return found.find(({ declaration }) => isIn(space, declaration)) ?? found[0];
    },
  };
}
