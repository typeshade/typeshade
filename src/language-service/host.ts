import ts from 'typescript';
import type { ProjectedInsertions } from '../compiler/ts/abstract-const/projected-readers.js';
import { SHADE_DTS } from './ambient.js';
import { Projection, planInsertions } from './projection.js';
import { vectorTypeArgumentsAsShortNames } from './projection/vector-type-arguments.js';
import {
  normalizeSourcePath,
  packageKey,
  packageOf,
  resolveSpecifierFile,
} from '../compiler/ts/specifier.js';
import type { ImportHooks } from '../compiler/ts/link.js';

/**
 * Configuration for a `TypeshadeHost` / `createTypeshadeLanguageService` instance (design doc §4).
 */
export interface TypeshadeLanguageServiceHost {
  /** Ambient declarations for the TypeShade globals (`f32`, `vec4`, `uniform<T>`, `@vertex`, and
   * the rest of the authoring vocabulary). Defaults to the bundled `SHADE_DTS`. */
  readonly ambientLib?: string;
  /** The uri of a file the adapter wrote the ambient declarations to, byte for byte the text the
   * host serves (`ambientLib`, else `SHADE_DTS`), conventionally named `lib.typeshade.d.ts`
   * (change 0143). A definition in the ambient lib, and the declaration a reference finds there,
   * are reported at this uri; `positionAt` and `offsetAt` read it as the ambient lib; and it is
   * never stored as a document, so the vocabulary cannot enter the program twice. Unset, ambient
   * locations are not reported. The host itself reads and writes no file. */
  readonly ambientLibUri?: string;
  /** Resolves an import from a document to another document's uri, for multi-file units.
   * Default: `resolveSpecifier` (`src/compiler/ts/specifier.ts`), the rule the compiler follows
   * an import by too: a relative path against the importing document's directory, `.js` and
   * `.mjs` read as `.ts`, and `.ts` appended to any other path; any other specifier a package,
   * found in `node_modules` from the document's directory up and read through its
   * `package.json` (proposal 0024). */
  readonly resolveImport?: (fromUri: string, specifier: string) => string | undefined;
  /** Reads a document the adapter has not opened itself (an imported file), and a package's
   * `package.json`, which the default `resolveImport` reads to find a package. Return
   * `undefined` when the uri is unknown; the import is then reported as unresolved. */
  readonly readDocument?: (uri: string) => string | undefined;
}

const isPackageJson = (uri: string): boolean =>
  uri === 'package.json' || uri.endsWith('/package.json');

/** The uri the ambient TypeShade declarations are served under. Never a real document: it
 * never appears in `openDocument`/`updateDocument`/`closeDocument`, and no diagnostic is ever
 * requested for it directly (a broken ambient lib fails `ambient.test.ts`'s zero-diagnostics
 * assertion instead, at the callsite that owns the text). An adapter that wrote the same text to
 * a file names that file in `ambientLibUri`, and locations here are reported there (change 0143). */
export const AMBIENT_LIB_URI = 'typeshade:shade.d.ts';

const NO_LIB_URI = 'typeshade:no-lib.d.ts';

export function typeshadeCompilerOptions(): ts.CompilerOptions {
  return {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: [],
    types: [],
    strict: true,
    strictPropertyInitialization: false,
    experimentalDecorators: true,
    noEmit: true,
    skipLibCheck: false,
  };
}

interface StoredDocument {
  text: string;
  version: number;
  revision: number;
  projection?: Projection;
  projectedAgainst?: string;
  checkedAt?: number;
}

interface ImportedDocument {
  text: string;
  revision: number;
}

const isAbsolutePath = (uri: string): boolean => uri.startsWith('/') || /^[A-Za-z]:\//.test(uri);

export class TypeshadeHost implements ts.LanguageServiceHost {
  private readonly docs = new Map<string, StoredDocument>();
  private readonly imported = new Map<string, ImportedDocument>();
  private readonly manifests = new Map<string, string | undefined>();
  private readonly workingDirectoryFiles = new Set<string>();
  private nextVersion = 1;
  private revision = 0;
  private readonly ambientLib: string;
  readonly ambientLibUri: string | undefined;
  private readonly resolveImport: (fromUri: string, specifier: string) => string | undefined;
  private readonly readDocument: (uri: string) => string | undefined;

  constructor(hostOptions: TypeshadeLanguageServiceHost = {}) {
    this.ambientLib = hostOptions.ambientLib ?? SHADE_DTS;
    this.ambientLibUri =
      hostOptions.ambientLibUri === undefined
        ? undefined
        : normalizeSourcePath(hostOptions.ambientLibUri);
    this.resolveImport =
      hostOptions.resolveImport ??
      ((fromUri, specifier) => resolveSpecifierFile(fromUri, specifier, this.readPackageJson));
    this.readDocument = hostOptions.readDocument ?? (() => undefined);
  }

  openDocument(uri: string, text: string, version?: number): void {
    this.store(uri, text, version);
  }

  updateDocument(uri: string, text: string, version?: number): void {
    this.store(uri, text, version);
  }

  private store(uri: string, text: string, version: number | undefined): void {
    uri = normalizeSourcePath(uri);
    if (uri === this.ambientLibUri) return;
    const current = this.docs.get(uri);
    const revision =
      current !== undefined && current.text === text ? current.revision : ++this.revision;
    this.docs.set(uri, { text, version: version ?? this.nextVersion++, revision });
    if (!isAbsolutePath(uri)) this.workingDirectoryFiles.add(`/${uri}`);
    this.imported.delete(uri);
    this.manifests.clear();
  }

  closeDocument(uri: string): void {
    uri = normalizeSourcePath(uri);
    this.docs.delete(uri);
    this.imported.delete(uri);
    if (!isAbsolutePath(uri)) {
      this.workingDirectoryFiles.delete(`/${uri}`);
      for (const file of [...this.workingDirectoryFiles]) {
        if (this.imported.delete(file)) this.workingDirectoryFiles.delete(file);
      }
    }
    this.manifests.clear();
  }

  hasDocument(uri: string): boolean {
    return this.docs.has(normalizeSourcePath(uri));
  }

  getDocumentText(uri: string): string | undefined {
    uri = normalizeSourcePath(uri);
    return this.docs.get(uri)?.text ?? this.imported.get(uri)?.text;
  }

  openUris(): readonly string[] {
    return [...this.docs.keys()];
  }

  resolveImportUri(fromUri: string, specifier: string): string | undefined {
    const resolved = this.resolveImport(normalizeSourcePath(fromUri), specifier);
    return resolved === undefined ? undefined : normalizeSourcePath(resolved);
  }

  readonly readPackageJson = (uri: string): string | undefined => {
    uri = normalizeSourcePath(uri);
    if (!isPackageJson(uri)) return undefined;
    if (!this.manifests.has(uri)) {
      this.manifests.set(uri, this.docs.get(uri)?.text ?? this.readDocument(uri));
    }
    return this.manifests.get(uri);
  };

  readOutsideProgram(uri: string): string | undefined {
    uri = normalizeSourcePath(uri);
    return isPackageJson(uri) ? this.readPackageJson(uri) : this.readDocument(uri);
  }

  getScriptFileNames(): string[] {
    return [AMBIENT_LIB_URI, ...this.docs.keys(), ...this.imported.keys()];
  }

  getScriptVersion(uri: string): string {
    uri = normalizeSourcePath(uri);
    if (uri === AMBIENT_LIB_URI) return '1';
    const doc = this.docs.get(uri);
    if (doc) {
      this.projectionOf(uri);
      return `${doc.version}.${doc.revision}`;
    }
    const imported = this.imported.get(uri);
    if (imported) return `imported.${imported.revision}`;
    return '0';
  }

  getScriptSnapshot(uri: string): ts.IScriptSnapshot | undefined {
    uri = normalizeSourcePath(uri);
    if (uri === AMBIENT_LIB_URI) return ts.ScriptSnapshot.fromString(this.ambientLib);
    if (uri === NO_LIB_URI) return ts.ScriptSnapshot.fromString('');
    const text = this.programText(uri);
    return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text);
  }

  insertionsOf(uri: string): ReturnType<ProjectedInsertions> {
    const p = this.projectionOf(uri);
    return p && { starts: p.insertionStarts(), lengths: p.insertionLengths() };
  }

  projectionOf(uri: string): Projection | undefined {
    uri = normalizeSourcePath(uri);
    const doc = this.docs.get(uri);
    if (!doc) return undefined;
    if (doc.projection !== undefined && doc.checkedAt === this.revision) return doc.projection;
    const against = this.importRevisions(uri, doc.text);
    if (doc.projection === undefined || doc.projectedAgainst !== against) {
      const next = new Projection(doc.text, planInsertions(doc.text, uri, this.imports));
      if (doc.projection !== undefined && next.projected !== doc.projection.projected) {
        doc.revision = ++this.revision;
      }
      doc.projection = next;
      doc.projectedAgainst = against;
    }
    doc.checkedAt = this.revision;
    return doc.projection;
  }

  private readonly imports: ImportHooks = {
    readDocument: (uri) => this.getDocumentText(uri) ?? this.readDocument(uri),
    resolveImport: (fromUri, specifier) => this.resolveImportUri(fromUri, specifier),
  };

  private importRevisions(uri: string, text: string): string {
    const parts: string[] = [];
    const seen = new Set<string>([uri]);
    const visit = (from: string, source: string): void => {
      for (const ref of ts.preProcessFile(source, true, false).importedFiles) {
        const dep = this.resolveImportUri(from, ref.fileName);
        if (dep === undefined || seen.has(dep)) continue;
        seen.add(dep);
        const open = this.docs.get(dep);
        const read = this.imported.get(dep);
        parts.push(`${dep}@${open?.revision ?? (read ? `r${read.revision}` : '-')}`);
        const depText = open?.text ?? read?.text;
        if (depText !== undefined) visit(dep, depText);
      }
    };
    visit(uri, text);
    return parts.join('|');
  }

  private programText(uri: string): string | undefined {
    uri = normalizeSourcePath(uri);
    const text = this.projectionOf(uri)?.projected ?? this.imported.get(uri)?.text;
    return text === undefined ? undefined : vectorTypeArgumentsAsShortNames(text);
  }

  getCurrentDirectory(): string {
    return '/';
  }

  getCompilationSettings(): ts.CompilerOptions {
    return typeshadeCompilerOptions();
  }

  getDefaultLibFileName(): string {
    return NO_LIB_URI;
  }

  useCaseSensitiveFileNames(): boolean {
    return true;
  }

  fileExists(uri: string): boolean {
    uri = normalizeSourcePath(uri);
    return (
      uri === AMBIENT_LIB_URI || uri === NO_LIB_URI || this.docs.has(uri) || this.imported.has(uri)
    );
  }

  readFile(uri: string): string | undefined {
    uri = normalizeSourcePath(uri);
    if (uri === AMBIENT_LIB_URI) return this.ambientLib;
    if (uri === NO_LIB_URI) return '';
    return this.programText(uri);
  }

  directoryExists(): boolean {
    return true;
  }

  getDirectories(): string[] {
    return [];
  }

  resolveModuleNameLiterals(
    moduleLiterals: readonly ts.StringLiteralLike[],
    containingFile: string,
  ): readonly ts.ResolvedModuleWithFailedLookupLocations[] {
    return moduleLiterals.map((literal) => {
      const resolvedUri = this.resolveImportUri(containingFile, literal.text);
      if (resolvedUri === undefined || !/\.[mc]?tsx?$/.test(resolvedUri)) {
        return { resolvedModule: undefined };
      }
      const fromWorkingDirectory = this.workingDirectoryFiles.has(
        normalizeSourcePath(containingFile),
      );
      if (!this.docs.has(resolvedUri) && !this.imported.has(resolvedUri)) {
        const text = this.readDocument(fromWorkingDirectory ? resolvedUri.slice(1) : resolvedUri);
        if (text === undefined) return { resolvedModule: undefined };
        this.imported.set(resolvedUri, { text, revision: ++this.revision });
        if (fromWorkingDirectory) this.workingDirectoryFiles.add(resolvedUri);
      }
      const pkg = packageOf(resolvedUri, this.readPackageJson);
      const packageId =
        pkg === undefined || packageKey(pkg) === undefined
          ? undefined
          : { name: pkg.name, subModuleName: pkg.path, version: pkg.version! };
      return {
        resolvedModule: {
          resolvedFileName: resolvedUri,
          extension: ts.Extension.Ts,
          isExternalLibraryImport: false,
          ...(packageId === undefined ? {} : { packageId }),
        },
      };
    });
  }
}
