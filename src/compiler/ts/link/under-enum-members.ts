import type { Node, Statement } from 'typescript/ast';
import { isEnumDeclaration, isSourceFile } from 'typescript/ast/is';
import { enumMemberNamed } from '../lower/closures.js';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { nameKey } from './emitted-names.js';
import type { NameBook } from './emitted-names.js';
import { diagnosticInFile } from './host-diagnostic.js';
import { readsValue } from './type-only.js';
import type { Use, UseTable } from './uses.js';

function memberOverName(site: Node, name: string): boolean {
  let at: Node | undefined = site.parent;
  while (at !== undefined && !isEnumDeclaration(at)) at = at.parent;
  return at !== undefined && enumMemberNamed(at, name) !== undefined;
}

function statementOf(site: Node): Statement {
  let at = site;
  while (!isSourceFile(at.parent)) at = at.parent;
  return at as Statement;
}

const readsUnderMember = ({ id, span, name }: Use): boolean =>
  (span !== undefined || id.text !== name) && memberOverName(id, name);

export function namesUnderEnumMembers(usesOf: UseTable['usesOf']): ReadonlySet<string> {
  const under = new Set<string>();
  for (const uses of usesOf.values())
    for (const use of uses) if (readsUnderMember(use)) under.add(nameKey(use.unit.file, use.name));
  return under;
}

export function hostNamesUnderEnumMembers(
  usesOf: UseTable['usesOf'],
  book: NameBook,
  isKept: (statement: Statement) => boolean,
): TsCompilerDiagnostic[] {
  return [...usesOf].flatMap(([file, uses]) =>
    uses
      .filter(
        (use) =>
          readsValue(use.id) &&
          book.emittedName(use.unit, use.name) === use.name &&
          readsUnderMember(use),
      )
      .filter(({ id }) => isKept(statementOf(id)))
      .map(({ id, span, name }) =>
        diagnosticInFile(file, span ?? id, `Unknown identifier "${name}".`, TS_CODES.UNKNOWN_NAME),
      ),
  );
}
