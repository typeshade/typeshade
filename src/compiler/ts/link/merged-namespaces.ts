import { SyntaxKind } from 'typescript/ast';
import type { ModuleDeclaration, Node, PropertyAccessExpression, Statement } from 'typescript/ast';
import {
  isAccessorDeclaration,
  isClassDeclaration,
  isModuleDeclaration,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { isStaticMember } from '../class-names/member-modifiers.js';
import { exportedNames, holdsValues } from '../declared-name.js';
import type { LinkSymbols } from './link-symbols.js';
import { topStatementOf } from './statements.js';
import type { Unit } from './types.js';

interface Written {
  readonly accesses: readonly { readonly from: Unit; readonly access: PropertyAccessExpression }[];
  readonly accessors: ReadonlySet<string>;
}

function writtenIn(units: readonly Unit[]): Written {
  const accesses: { from: Unit; access: PropertyAccessExpression }[] = [];
  const accessors = new Set<string>();
  for (const from of units) {
    const walk = (n: Node): void => {
      if (isPropertyAccessExpression(n)) accesses.push({ from, access: n });
      if (isAccessorDeclaration(n) && isStaticMember(n)) accessors.add(n.name.getText());
      n.forEachChild(walk);
    };
    walk(from.stmt);
  }
  return { accesses, accessors };
}

const isOfTheClassThatRuns = ({ expression }: PropertyAccessExpression): boolean =>
  expression.kind === SyntaxKind.ThisKeyword || expression.kind === SyntaxKind.SuperKeyword;

export function reachMergedNamespaces(
  units: readonly Unit[],
  unitOfStatement: ReadonlyMap<Statement, Unit>,
  symbols: LinkSymbols,
): void {
  const spaces = units.filter((u) => isModuleDeclaration(u.stmt) && holdsValues(u.stmt));
  if (spaces.length === 0) return;
  const { accesses, accessors } = writtenIn(units);
  for (const space of spaces) {
    const name = space.names[0]!.text;
    const cls = units.find(
      (u) => u.file === space.file && isClassDeclaration(u.stmt) && u.names[0]!.text === name,
    );
    const exported = new Set(exportedNames(space.stmt as ModuleDeclaration));
    const isDeclaredHere = (d: Node): boolean => {
      const stmt = topStatementOf(d);
      return stmt !== undefined && unitOfStatement.get(stmt) === space;
    };
    if ([...exported].some((n) => accessors.has(n))) cls?.refs.add(space);
    for (const { from, access } of accesses) {
      if (!exported.has(access.name.text)) continue;
      const symbol = symbols.symbolAt(access.name);
      if (symbol !== undefined && symbols.declarationsOf(symbol).some(isDeclaredHere)) {
        from.refs.add(space);
      } else if (symbol === undefined || isOfTheClassThatRuns(access)) {
        cls?.refs.add(space);
      }
    }
  }
}
