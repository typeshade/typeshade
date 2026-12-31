import type { Read } from './plain/sentences.js';
import type { Value } from './plain/values.js';
import type { Identifier, SourceFile, Statement } from 'typescript/ast';
import type { Diagnostic } from 'typescript/sync';
import type { Clash } from '../duplicate-names/refuse.js';
import type { SlotReservation } from '../bindings/numbering.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';

export interface ImportHooks {
  readonly readDocument?: (fileName: string) => string | undefined;
  readonly resolveImport?: (fromFile: string, specifier: string) => string | undefined;
}

export interface LinkedFile {
  readonly name: string;
  readonly sourceFile: SourceFile;
  readonly kept: boolean;
}

export interface LinkedExport {
  readonly name: string;
  readonly emitted: string;
  readonly file: string;
}

export interface MappedSpan {
  readonly file: LinkedFile;
  readonly start: number;
  readonly end: number;
}

export interface PlacedObject {
  readonly from: number;
  readonly to: number;
  readonly file: LinkedFile;
  readonly read: Read;
  readonly start: number;
  readonly end: number;
}

export interface PlacedConstant {
  readonly read: Read;
  readonly written: string;
  readonly value: Value;
}

export interface MadeName {
  readonly text: string;
  readonly value: string;
  readonly positions: number | undefined;
}

export interface MadeNames {
  readonly names: ReadonlyMap<string, MadeName>;
  covers(start: number, end: number): boolean;
  textOf(start: number, end: number): string | undefined;
}

export interface LinkedProgram {
  readonly fatal: boolean;
  readonly diagnostics: readonly TsCompilerDiagnostic[];
  readonly fileName: string;
  readonly source: string;
  readonly files: readonly LinkedFile[];
  readonly exports: readonly LinkedExport[];
  map(start: number, end: number): MappedSpan | undefined;
  readonly objects: readonly PlacedObject[];
  readonly placed: ReadonlyMap<string, PlacedConstant>;
  readonly silenced: readonly SilencedUse[];
  readonly readFiles: readonly string[];
  readonly hostNames: readonly string[];
  readonly refusedNames: ReadonlySet<string>;
  readonly clashes: readonly Clash[];
  readonly reserved: readonly SlotReservation[];
  readonly made: MadeNames;
  readonly byParts: ReadonlySet<string>;
}

export interface SilencedUse {
  readonly nameOnly?: true;
  readonly file: string;
  readonly start: number;
  readonly end: number;
  readonly name: string;
}

export interface LinkRoot {
  readonly fileName: string;
  readonly text: string;
}

export interface DiscoveredFile {
  readonly name: string;
  readonly sf: SourceFile;
  readonly root: boolean;
  readonly pkg: string | undefined;
  readonly imports: DiscoveredFile[];
}

export interface ProgramFile {
  readonly name: string;
  readonly programName: string;
  readonly sf: SourceFile;
  readonly syntaxErrors: readonly Diagnostic[];
  readonly root: boolean;
  readonly pkg: string | undefined;
  readonly imports: ProgramFile[];
}

export type FixedName = 'entry point' | 'binding' | 'override' | 'host function' | 'host global';

export interface Unit {
  readonly file: ProgramFile;
  readonly stmt: Statement;
  readonly names: readonly Identifier[];
  readonly refs: Set<Unit>;
}

export interface Edit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

export interface Piece {
  readonly at: number;
  readonly length: number;
  readonly file: ProgramFile | undefined;
  readonly from: number;
  readonly anchor?: { readonly start: number; readonly end: number };
}

export interface PlainTarget {
  readonly specifier: string;
  readonly target: string;
}
