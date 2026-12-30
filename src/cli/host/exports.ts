import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type { Node, SourceFile, VariableDeclaration } from 'typescript/ast';
import {
  isArrowFunction,
  isClassDeclaration,
  isEnumDeclaration,
  isExportDeclaration,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isInterfaceDeclaration,
  isNamedExports,
  isTypeAliasDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { has, lineOf } from './syntax.js';

export interface Definition {
  readonly kind: 'function' | 'value';
  readonly local: string;
  readonly line: number;
  readonly signature: string;
}

export interface Definitions {
  readonly exported: ReadonlyMap<string, Definition>;
  readonly kept: ReadonlyMap<string, Definition>;
  readonly types: ReadonlySet<string>;
}

const head = (sourceFile: SourceFile, from: Node, to: Node): string =>
  sourceFile.text
    .slice(from.getStart(sourceFile), to.getStart(sourceFile))
    .replace(/\s*(=>)?\s*$/, '')
    .replace(/\s+/g, ' ');

function ofVariable(sourceFile: SourceFile, d: VariableDeclaration): Definition | undefined {
  if (!isIdentifier(d.name)) return undefined;
  const value = d.initializer;
  const line = lineOf(sourceFile, d);
  const local = d.name.text;
  if (value !== undefined && (isArrowFunction(value) || isFunctionExpression(value))) {
    const signature = head(sourceFile, value, value.body).replace(/^function\s*\w*/, '');
    return { kind: 'function', local, line, signature: `${local}${signature}` };
  }
  const type = d.type === undefined ? '' : `: ${d.type.getText(sourceFile)}`;
  return { kind: 'value', local, line, signature: `${local}${type}` };
}

function typesOf(sourceFile: SourceFile): ReadonlySet<string> {
  return new Set(
    sourceFile.statements.flatMap((s) =>
      (isInterfaceDeclaration(s) ||
        isClassDeclaration(s) ||
        isTypeAliasDeclaration(s) ||
        isEnumDeclaration(s)) &&
      s.name !== undefined
        ? [s.name.text]
        : [],
    ),
  );
}

export function definitionsOf(sourceFile: SourceFile): Definitions {
  const kept = new Map<string, Definition>();
  const exported = new Map<string, Definition>();
  const add = (d: Definition | undefined, isExported: boolean): void => {
    if (d === undefined) return;
    kept.set(d.local, d);
    if (isExported) exported.set(d.local, d);
  };
  for (const statement of sourceFile.statements) {
    const isExported = has(statement, SyntaxKind.ExportKeyword);
    if (isFunctionDeclaration(statement)) {
      const { name, body } = statement;
      if (name === undefined || body === undefined) continue;
      add(
        {
          kind: 'function',
          local: name.text,
          line: lineOf(sourceFile, statement),
          signature: head(sourceFile, name, body),
        },
        isExported,
      );
    } else if (
      isVariableStatement(statement) &&
      (statement.declarationList.flags & NodeFlags.Const) !== 0
    ) {
      for (const d of statement.declarationList.declarations)
        add(ofVariable(sourceFile, d), isExported);
    }
  }
  for (const statement of sourceFile.statements) {
    if (!isExportDeclaration(statement) || statement.exportClause === undefined) continue;
    if (!isNamedExports(statement.exportClause)) continue;
    for (const element of statement.exportClause.elements) {
      const local = (element.propertyName ?? element.name).getText(sourceFile);
      const found = kept.get(local);
      if (found !== undefined) exported.set(element.name.getText(sourceFile), found);
    }
  }
  return { exported, kept, types: typesOf(sourceFile) };
}
