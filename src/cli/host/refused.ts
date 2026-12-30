import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type { Node, SourceFile } from 'typescript/ast';
import {
  isClassDeclaration,
  isExportDeclaration,
  isImportDeclaration,
  isImportEqualsDeclaration,
  isPropertyDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { stageOf, type ModuleDecl } from '../../core/ir/nodes.js';
import { shownNameOf } from '../../core/ir/shown-name.js';
import { has, lineOf, namesOf, topStatements } from './syntax.js';

export interface Refused {
  readonly line: number;
  readonly text: string;
}

const HOLDS = 'and a host file holds only functions, constants and types';

export function refusedImports(sourceFile: SourceFile): readonly Refused[] {
  return sourceFile.statements
    .filter(
      (s) =>
        isImportDeclaration(s) ||
        isImportEqualsDeclaration(s) ||
        (isExportDeclaration(s) && s.moduleSpecifier !== undefined),
    )
    .map((s) => ({
      line: lineOf(sourceFile, s),
      text: 'it imports a file, and the saved results hold the host file alone: write it here',
    }));
}

function staticFields(sourceFile: SourceFile): readonly Refused[] {
  return topStatements(sourceFile)
    .filter(isClassDeclaration)
    .flatMap((c) =>
      c.members
        .filter(isPropertyDeclaration)
        .filter((m) => has(m, SyntaxKind.StaticKeyword) && !has(m, SyntaxKind.ReadonlyKeyword))
        .map((m) => ({
          line: lineOf(sourceFile, m),
          text: `"${c.name?.text ?? 'class'}.${m.name.getText(sourceFile)}" is a module variable, ${HOLDS}`,
        })),
    );
}

function declaredParts(sourceFile: SourceFile): ReadonlyMap<string, Refused> {
  const out = new Map<string, Refused>();
  for (const statement of topStatements(sourceFile)) {
    const declared = has(statement, SyntaxKind.DeclareKeyword);
    const mutable =
      isVariableStatement(statement) && (statement.declarationList.flags & NodeFlags.Const) === 0;
    if (!declared && !mutable) continue;
    const names = namesOf(statement);
    if (names.length === 0) {
      out.set(`declare ${String(statement.pos)}`, {
        line: lineOf(sourceFile, statement),
        text: `it has a "declare", ${HOLDS}`,
      });
      continue;
    }
    for (const { name, at } of names) {
      const extern = declared && /:\s*extern\s*</.test(at.getText(sourceFile));
      const what = extern ? 'an extern<T>' : declared ? 'a "declare"' : 'a module variable';
      const instead = extern ? ': write a constant with its value' : '';
      out.set(name, {
        line: lineOf(sourceFile, at),
        text: `"${name}" is ${what}, ${HOLDS}${instead}`,
      });
    }
  }
  return out;
}

function lineNamed(sourceFile: SourceFile, name: string): number | undefined {
  let found: Node | undefined;
  for (const statement of topStatements(sourceFile))
    found ??= namesOf(statement).find((n) => n.name === name)?.at;
  return found === undefined ? undefined : lineOf(sourceFile, found);
}

export function refusedParts(sourceFile: SourceFile, m: ModuleDecl): readonly Refused[] {
  const found = new Map(declaredParts(sourceFile));
  const fields = staticFields(sourceFile);
  for (const field of fields) found.set(field.text, field);
  const add = (decl: { readonly name: string }, what: string): void => {
    const name = shownNameOf(decl);
    const line = lineNamed(sourceFile, name) ?? 1;
    found.set(name, { line, text: `"${name}" is ${what}, ${HOLDS}` });
  };
  for (const f of m.funcs) if (stageOf(f) !== undefined) add(f, 'an entry');
  for (const b of m.bindings) add(b, 'a binding');
  for (const o of m.overrides ?? []) add(o, 'an override');
  for (const v of fields.length > 0 ? [] : (m.vars ?? []))
    if (!v.name.startsWith('_') && !found.has(shownNameOf(v))) add(v, 'a module variable');
  return [...found.values()].sort((a, b) => a.line - b.line);
}
