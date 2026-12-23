import type { Identifier, ImportDeclaration } from 'typescript/ast';
import { SyntaxKind } from 'typescript/ast';
import {
  isExportDeclaration,
  isImportDeclaration,
  isNamedExports,
  isNamedImports,
  isNamespaceImport,
} from 'typescript/ast/is';
import type { Symbol } from 'typescript/sync';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { isRelativeSpecifier } from '../specifier.js';
import { unknownNameSentence } from '../unknown-names.js';
import { diagnosticInFile } from './host-diagnostic.js';
import type { LinkProject } from './link-project.js';
import type { LinkSymbols } from './link-symbols.js';
import { Evaluation } from './plain/evaluation.js';
import type { PlainLibrary } from './plain/library.js';
import type { PlainFile } from './plain/plain-file.js';
import { exportedNames } from './plain/resolve-export.js';
import { reExportSentence, typeSentence, valueSentence } from './plain/sentences.js';
import type { Value } from './plain/values.js';
import type { PlainTarget, ProgramFile } from './types.js';

export interface PlainBinding {
  readonly imported: string;
  readonly alias: Identifier;
  readonly file: string;
  readonly value: Value;
  readonly namespace: boolean;
  readonly dead: boolean;
}

export type PlainBindings = ReadonlyMap<Symbol, PlainBinding>;

function shownFile(from: string, target: string, specifier: string): string {
  if (!isRelativeSpecifier(specifier)) return specifier;
  const base = from.split('/').slice(0, -1);
  const path = target.split('/');
  let same = 0;
  while (same < base.length && same < path.length - 1 && base[same] === path[same]) same++;
  const up = base.slice(same).map(() => '..');
  const relative = [...up, ...path.slice(same)].join('/');
  return up.length > 0 ? relative : `./${relative}`;
}

interface Bound {
  readonly alias: Identifier;
  readonly imported: string;
  readonly type: boolean;
  readonly namespace: boolean;
}

function boundBy(statement: ImportDeclaration): Bound[] {
  const clause = statement.importClause;
  const named = clause?.namedBindings;
  if (clause === undefined || named === undefined) return [];
  const type = clause.phaseModifier === SyntaxKind.TypeKeyword;
  if (isNamespaceImport(named)) {
    return [{ alias: named.name, imported: named.name.text, type, namespace: true }];
  }
  if (!isNamedImports(named)) return [];
  return named.elements.map((element) => ({
    alias: element.name,
    imported: (element.propertyName ?? element.name).text,
    type: type || element.isTypeOnly,
    namespace: false,
  }));
}

export function plainBindingsOf(
  link: LinkProject,
  library: PlainLibrary,
  symbols: LinkSymbols,
  diagnostics: TsCompilerDiagnostic[],
): PlainBindings {
  const bindings = new Map<Symbol, PlainBinding>();
  const evaluations = new Map<string, Evaluation>();
  const evaluationOf = (file: PlainFile): Evaluation => {
    let found = evaluations.get(file.name);
    if (found === undefined) {
      found = new Evaluation(library, file);
      evaluations.set(file.name, found);
    }
    return found;
  };
  const report = (file: ProgramFile, at: Identifier, message: string): void => {
    diagnostics.push(diagnosticInFile(file, at, message, TS_CODES.IMPORT));
  };

  const bind = (file: ProgramFile, statement: ImportDeclaration, target: PlainTarget): void => {
    const plain = library.load(target.target);
    if (plain === undefined || plain === 'shader') return;
    const shown = shownFile(file.name, target.target, target.specifier);
    for (const bound of boundBy(statement)) {
      const symbol = symbols.symbolAt(bound.alias);
      if (symbol === undefined) continue;
      const read = { shown: bound.imported, file: shown };
      const evaluation = evaluationOf(plain);
      let value: Value | 'missing';
      if (bound.type) value = undefined;
      else if (bound.namespace) value = evaluation.namespace(plain);
      else value = evaluation.exported(bound.imported);
      const message = bound.type
        ? typeSentence(read)
        : value === 'missing'
          ? unknownNameSentence(
              `"${target.specifier}" has no export "${bound.imported}".`,
              bound.imported,
              [exportedNames(library, plain)],
            )
          : valueSentence(read, value);
      if (message !== undefined) report(file, bound.alias, message);
      bindings.set(symbol, {
        imported: bound.imported,
        alias: bound.alias,
        file: shown,
        value: value === 'missing' ? undefined : value,
        namespace: bound.namespace,
        dead: message !== undefined,
      });
    }
  };

  for (const file of link.files) {
    for (const statement of file.sf.statements) {
      const target = link.plain.get(statement);
      if (target !== undefined && isImportDeclaration(statement)) bind(file, statement, target);
    }
  }
  for (const file of link.files) refuseReExports(file, symbols, bindings, report);
  return bindings;
}

function refuseReExports(
  file: ProgramFile,
  symbols: LinkSymbols,
  bindings: PlainBindings,
  report: (file: ProgramFile, at: Identifier, message: string) => void,
): void {
  for (const statement of file.sf.statements) {
    if (!isExportDeclaration(statement) || statement.moduleSpecifier !== undefined) continue;
    const clause = statement.exportClause;
    if (clause === undefined || !isNamedExports(clause)) continue;
    for (const element of clause.elements) {
      const local = symbols.exportTargetOf(element);
      const binding = local === undefined ? undefined : bindings.get(local);
      if (binding === undefined || binding.dead) continue;
      const at = (element.propertyName ?? element.name) as Identifier;
      report(file, at, reExportSentence({ shown: binding.imported, file: binding.file }));
    }
  }
}
