import { externPartOf } from './host-functions/registry.js';
import { parseSourceFile } from './program/source-file.js';
import type {
  BindingDecl,
  ConstDecl,
  DeclarableCapability,
  FuncDecl,
  ModuleDecl,
  OverrideDecl,
  StructDecl,
} from '../../core/ir/nodes.js';
import { TS_CODES } from './codes.js';
import { makeDiagnostic } from './diagnostic.js';
import { directiveStatementOf } from './directive-statement.js';
import { compileTsProgram } from './source-file.js';
import { emittedStructDecls } from './structs.js';
import type { DeclaredSymbol } from './symbols.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';

export interface TsSourceFileInput {
  readonly fileName: string;
  readonly source: string;
}

export interface CompileTsSourcesResult {
  readonly funcs: readonly FuncDecl[];
  readonly diagnostics: readonly TsCompilerDiagnostic[];
  readonly consts: readonly ConstDecl[];
  readonly structs: readonly StructDecl[];
  readonly bindings: readonly BindingDecl[];
  readonly overrides: readonly OverrideDecl[];
  readonly enables: readonly DeclarableCapability[];
  readonly symbols: readonly DeclaredSymbol[];
  readonly externs?: NonNullable<ModuleDecl['externs']>;
  readonly wgsl?: string;
}

function normalizePath(p: string): string {
  const parts: string[] = [];
  for (const part of p.replace(/\\/g, '/').split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  return parts.join('/');
}

export function compileTsSources(
  files: readonly TsSourceFileInput[],
  entry?: string,
): CompileTsSourcesResult {
  const diagnostics: TsCompilerDiagnostic[] = [];
  const empty = (): CompileTsSourcesResult => ({
    funcs: [],
    diagnostics,
    consts: [],
    structs: [],
    bindings: [],
    overrides: [],
    enables: [],
    symbols: [],
  });
  const inputs = files.map((f) => ({ fileName: normalizePath(f.fileName), source: f.source }));
  const record = new Map(inputs.map((f) => [f.fileName, f.source]));
  const shaders: typeof inputs = [];
  for (const f of inputs) {
    const sf = parseSourceFile(f.fileName, f.source);
    if (directiveStatementOf(sf) !== undefined) {
      shaders.push(f);
      continue;
    }
    diagnostics.push(
      makeDiagnostic(
        sf,
        undefined,
        `File "${f.fileName}" is missing "use typeshade".`,
        TS_CODES.MISSING_DIRECTIVE,
      ),
    );
  }

  const entryName = entry === undefined ? inputs[0]?.fileName : normalizePath(entry);
  const entryFile = inputs.find((f) => f.fileName === entryName);
  if (entryFile === undefined) {
    const anchor = parseSourceFile(inputs[0]?.fileName ?? 'typeshade', inputs[0]?.source ?? '');
    diagnostics.push(
      makeDiagnostic(
        anchor,
        undefined,
        `Entry "${entry}" is not in the source set.`,
        TS_CODES.UNSUPPORTED,
      ),
    );
    return empty();
  }
  if (!shaders.includes(entryFile)) return empty();

  const { result } = compileTsProgram(entryFile.source, {
    fileName: entryFile.fileName,
    readDocument: (fileName) => record.get(normalizePath(fileName)),
    roots: shaders
      .filter((f) => f !== entryFile)
      .map((f) => ({ fileName: f.fileName, text: f.source })),
  });
  diagnostics.push(...result.diagnostics);
  return {
    funcs: result.funcs,
    diagnostics,
    consts: result.consts,
    structs: emittedStructDecls(result.structs),
    bindings: result.bindings,
    overrides: result.overrides,
    enables: result.enables,
    ...externPartOf(result),
    symbols: result.symbols,
    ...(result.wgsl !== undefined ? { wgsl: result.wgsl } : {}),
  };
}
