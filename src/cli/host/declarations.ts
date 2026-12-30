import { SyntaxKind } from 'typescript/ast';
import { isFunctionDeclaration, isVariableStatement } from 'typescript/ast/is';
import { authoredOf } from '../../core/host-spelling.js';
import { isExternFn, type ExternDecl } from '../../core/ir/host-functions.js';
import type { ModuleDecl } from '../../core/ir/nodes.js';
import { compile } from '../../compiler/ts/compile.js';
import { parseSourceFile } from '../../compiler/ts/program/source-file.js';
import { resolveSpecifierFile } from '../../compiler/ts/specifier.js';
import { isTypeshadeSource } from '../../compiler/ts/source-file.js';
import { importSpecifiersOf } from '../../language-service/service/import-specifiers.js';
import { has, lineOf, namesOf } from './syntax.js';

export interface Declaration {
  readonly name: string;
  readonly path: string;
  readonly line: number;
  readonly kind: 'function' | 'value';
  readonly signature: string;
  readonly type: ExternDecl | undefined;
}

type Read = (path: string) => string | undefined;

function programOf(path: string, read: Read): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  const visit = (at: string): void => {
    const text = read(at);
    if (out.has(at) || text === undefined || !isTypeshadeSource(text)) return;
    out.set(at, text);
    for (const specifier of importSpecifiersOf(parseSourceFile(at, text))) {
      const next = resolveSpecifierFile(at, specifier, read);
      if (next !== undefined) visit(next);
    }
  };
  visit(path);
  return out;
}

const byName = (m: ModuleDecl): ReadonlyMap<string, ExternDecl> =>
  new Map((m.externs ?? []).map((x) => [authoredOf(x.name), x]));

export function declarationsOf(
  path: string,
  compiled: ModuleDecl,
  read: Read,
): readonly Declaration[] {
  const linked = byName(compiled);
  const found: Declaration[] = [];
  for (const [file, text] of programOf(path, read)) {
    const sourceFile = parseSourceFile(file, text);
    let own: ReadonlyMap<string, ExternDecl> | undefined;
    const typeOf = (name: string): ExternDecl | undefined =>
      linked.get(name) ??
      (own ??= byName(compile(text, { fileName: file, readDocument: read }).module)).get(name);
    for (const statement of sourceFile.statements) {
      if (!has(statement, SyntaxKind.DeclareKeyword)) continue;
      const kind = isFunctionDeclaration(statement)
        ? 'function'
        : isVariableStatement(statement)
          ? 'value'
          : undefined;
      if (kind === undefined) continue;
      for (const { name, at } of namesOf(statement)) {
        const type = typeOf(name);
        if (
          type === undefined &&
          kind === 'value' &&
          !/:\s*extern\s*</.test(at.getText(sourceFile))
        )
          continue;
        const from = isFunctionDeclaration(at) ? at.name! : at;
        const signature = sourceFile.text
          .slice(from.getStart(sourceFile), at.end)
          .replace(/;\s*$/, '')
          .replace(/\s+/g, ' ');
        const line = lineOf(sourceFile, at);
        found.push({
          name,
          path: file,
          line,
          kind: type === undefined ? kind : isExternFn(type) ? 'function' : 'value',
          signature,
          type,
        });
      }
    }
  }
  return found;
}
