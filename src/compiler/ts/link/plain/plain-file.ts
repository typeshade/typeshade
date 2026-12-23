import { ScriptKind, SyntaxKind } from 'typescript/ast';
import type { SourceFile, Statement } from 'typescript/ast';
import {
  isClassDeclaration,
  isEnumDeclaration,
  isExportAssignment,
  isExportDeclaration,
  isFunctionDeclaration,
  isIdentifier,
  isImportDeclaration,
  isImportEqualsDeclaration,
  isInterfaceDeclaration,
  isModuleDeclaration,
  isNamedExports,
  isNamedImports,
  isNamespaceExport,
  isNamespaceImport,
  isStringLiteral,
  isTypeAliasDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { parseSourceFile } from '../../program/source-file.js';
import { hasModifier } from '../statements.js';
import { variableBindings } from './bindings.js';
import type { Binding } from './bindings.js';
import { writesOf } from './writes.js';
import type { Write } from './writes.js';
import { hasSyntaxError } from './syntax.js';
import { mathWriteOf } from './math-writes.js';
import { hoistedNames } from './hoisted.js';
import { isCommonJs } from './common-js.js';
import { namesUsedAsValues } from './value-uses.js';

export type Export =
  | { readonly local: string }
  | { readonly from: string; readonly name: string }
  | { readonly type: true };

export interface PlainFile {
  readonly name: string;
  readonly sf: SourceFile;
  readonly broken: boolean;
  readonly bindings: ReadonlyMap<string, Binding>;
  readonly exports: ReadonlyMap<string, Export>;
  readonly stars: readonly string[];
  readonly requests: readonly string[];
  readonly writes: ReadonlyMap<string, Write>;
  readonly mathWrite: Write | undefined;
  readonly commonJs: boolean;
}

interface Tables {
  readonly bindings: Map<string, Binding>;
  readonly exports: Map<string, Export>;
  readonly stars: string[];
  readonly requests: string[];
  readonly used: ReadonlySet<string> | undefined;
}

function mergeOf(known: Binding, next: Binding): Binding | undefined {
  if (known.kind === 'type') return next;
  if (known.kind === 'enum' && next.kind === 'enum') {
    const declarations = [...known.declarations, ...next.declarations];
    return { kind: 'enum', declarations, end: known.end };
  }
  const kinds = new Set([known.kind, next.kind]);
  return kinds.has('enum') && kinds.has('namespace') ? { kind: 'merged' } : undefined;
}

function declare(tables: Tables, name: string, binding: Binding): void {
  const known = tables.bindings.get(name);
  const next = known === undefined ? binding : mergeOf(known, binding);
  if (next !== undefined) tables.bindings.set(name, next);
}

function readImport(tables: Tables, statement: Statement): void {
  if (!isImportDeclaration(statement) || !isStringLiteral(statement.moduleSpecifier)) return;
  const specifier = statement.moduleSpecifier.text;
  const clause = statement.importClause;
  if (clause === undefined) {
    tables.requests.push(specifier);
    return;
  }
  const typeOnly = clause.phaseModifier === SyntaxKind.TypeKeyword;
  let value = false;
  const add = (local: string, name: string, type: boolean): void => {
    value ||= !type && (tables.used?.has(local) ?? true);
    declare(tables, local, type ? { kind: 'type' } : { kind: 'import', specifier, name });
  };
  if (clause.name !== undefined) add(clause.name.text, 'default', typeOnly);
  const named = clause.namedBindings;
  if (named !== undefined && isNamespaceImport(named)) {
    add(named.name.text, '*', typeOnly);
  } else if (named !== undefined && isNamedImports(named)) {
    for (const element of named.elements) {
      const type = typeOnly || element.isTypeOnly;
      add(element.name.text, (element.propertyName ?? element.name).text, type);
    }
  }
  if (value) tables.requests.push(specifier);
}

function readExportDeclaration(tables: Tables, statement: Statement): void {
  if (!isExportDeclaration(statement)) return;
  const module = statement.moduleSpecifier;
  const from = module !== undefined && isStringLiteral(module) ? module.text : undefined;
  if (from !== undefined && !statement.isTypeOnly) tables.requests.push(from);
  const clause = statement.exportClause;
  if (clause === undefined) {
    if (from !== undefined && !statement.isTypeOnly) tables.stars.push(from);
    return;
  }
  if (isNamespaceExport(clause)) {
    if (from !== undefined) tables.exports.set(clause.name.text, { from, name: '*' });
    return;
  }
  if (!isNamedExports(clause)) return;
  for (const element of clause.elements) {
    const exported = element.name.text;
    const local = (element.propertyName ?? element.name).text;
    if (statement.isTypeOnly || element.isTypeOnly) tables.exports.set(exported, { type: true });
    else if (from !== undefined) tables.exports.set(exported, { from, name: local });
    else tables.exports.set(exported, { local });
  }
}

function declarationOf(statement: Statement): readonly [string, Binding] | undefined {
  if (isFunctionDeclaration(statement)) {
    return [statement.name?.text ?? 'default', { kind: 'function' }];
  }
  if (isClassDeclaration(statement)) return [statement.name?.text ?? 'default', { kind: 'class' }];
  if (isInterfaceDeclaration(statement) || isTypeAliasDeclaration(statement)) {
    return [statement.name.text, { kind: 'type' }];
  }
  if (isEnumDeclaration(statement)) {
    if (hasModifier(statement, SyntaxKind.DeclareKeyword)) {
      return [statement.name.text, { kind: 'ambient' }];
    }
    return [statement.name.text, { kind: 'enum', declarations: [statement], end: statement.end }];
  }
  if (isModuleDeclaration(statement) && isIdentifier(statement.name)) {
    return [statement.name.text, { kind: 'namespace' }];
  }
  return undefined;
}

function readStatement(tables: Tables, statement: Statement, declarationFile: boolean): void {
  if (isImportDeclaration(statement)) return readImport(tables, statement);
  if (isExportDeclaration(statement)) return readExportDeclaration(tables, statement);
  if (isImportEqualsDeclaration(statement)) {
    declare(tables, statement.name.text, { kind: 'alias' });
    if (hasModifier(statement, SyntaxKind.ExportKeyword)) {
      tables.exports.set(statement.name.text, { local: statement.name.text });
    }
    return;
  }
  if (isExportAssignment(statement)) {
    if (statement.isExportEquals) return;
    const expression = statement.expression;
    if (isIdentifier(expression)) tables.exports.set('default', { local: expression.text });
    else {
      declare(tables, 'default', { kind: 'value', expression, end: statement.end });
      tables.exports.set('default', { local: 'default' });
    }
    return;
  }
  const declared = isVariableStatement(statement)
    ? variableBindings(statement, declarationFile)
    : [declarationOf(statement)].filter((d) => d !== undefined);
  const exported = hasModifier(statement, SyntaxKind.ExportKeyword);
  const byDefault = hasModifier(statement, SyntaxKind.DefaultKeyword);
  for (const [name, binding] of declared) {
    declare(tables, name, binding);
    if (!exported) continue;
    const key = byDefault ? 'default' : name;
    if (binding.kind !== 'type') tables.exports.set(key, { local: name });
    else if (!tables.exports.has(key)) tables.exports.set(key, { type: true });
  }
}

function scriptKindOf(name: string): ScriptKind {
  if (name.endsWith('.tsx')) return ScriptKind.TSX;
  return /\.[mc]?jsx?$/.test(name) ? ScriptKind.JS : ScriptKind.TS;
}

export function parsePlainFile(name: string, text: string): PlainFile {
  const script = scriptKindOf(name);
  const sf = parseSourceFile(name, text, script);
  const used = script === ScriptKind.JS ? undefined : namesUsedAsValues(sf);
  const tables: Tables = {
    bindings: new Map(),
    exports: new Map(),
    stars: [],
    requests: [],
    used,
  };
  const declarationFile = /\.d(\.[^./]+)?\.[mc]?ts$/.test(name);
  for (const statement of sf.statements) readStatement(tables, statement, declarationFile);
  for (const variable of hoistedNames(sf)) declare(tables, variable, { kind: 'variable' });
  const broken = hasSyntaxError(name, text);
  const commonJs = isCommonJs(sf);
  return {
    name,
    sf,
    broken,
    commonJs,
    writes: writesOf(sf),
    mathWrite: mathWriteOf(sf),
    ...tables,
  };
}
