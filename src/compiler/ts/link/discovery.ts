import { ScriptKind } from 'typescript/ast';
import type { Node, SourceFile, Statement } from 'typescript/ast';
import {
  isExportDeclaration,
  isExternalModuleReference,
  isImportDeclaration,
  isImportEqualsDeclaration,
  isStringLiteral,
} from 'typescript/ast/is';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic } from '../diagnostic.js';
import { directiveStatementOf } from '../directive-statement.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { parseSourceFile } from '../program/source-file.js';
import {
  isRelativeSpecifier,
  normalizeSourcePath,
  packageKey,
  packageOf,
  resolveSpecifier,
} from '../specifier.js';
import type { ReadDocument } from '../specifier.js';
import { shownPath } from './generated-names.js';
import { plainLibraryOf, writtenTarget } from './plain/library.js';
import type { PlainLibrary } from './plain/library.js';
import { defaultImportSentence, refusalSentence } from './refusal-sentences.js';
import type { DiscoveredFile, ImportHooks, LinkRoot, PlainTarget } from './types.js';

export interface Discovery {
  readonly order: readonly DiscoveredFile[];
  readonly resolved: readonly ResolvedImport[];
  readonly refused: readonly RefusedImport[];
  readonly plain: readonly PlainImport[];
  readonly library: PlainLibrary;
  readonly diagnostics: readonly TsCompilerDiagnostic[];
}

export interface RefusedImport {
  readonly file: DiscoveredFile;
  readonly statement: Statement;
}

export interface PlainImport extends PlainTarget {
  readonly file: DiscoveredFile;
  readonly statement: Statement;
}

export interface ResolvedImport {
  readonly from: string;
  readonly specifier: string;
  readonly target: string;
}

const NO_READ_DOCUMENT = (specifier: string): string =>
  `"${specifier}" was not read: this compile has no readDocument. Pass compile() a ` +
  `readDocument that returns the file's text.`;

function readerOf(readDocument: ReadDocument | undefined): ReadDocument | undefined {
  if (readDocument === undefined) return undefined;
  const manifests = new Map<string, string | undefined>();
  return (fileName) => {
    if (fileName !== 'package.json' && !fileName.endsWith('/package.json')) {
      return readDocument(fileName);
    }
    if (!manifests.has(fileName)) manifests.set(fileName, readDocument(fileName));
    return manifests.get(fileName);
  };
}

export function discoverFiles(roots: readonly LinkRoot[], hooks: ImportHooks): Discovery {
  const diagnostics: TsCompilerDiagnostic[] = [];
  const files = new Map<string, DiscoveredFile>();
  const order: DiscoveredFile[] = [];
  const resolved: ResolvedImport[] = [];
  const refused: RefusedImport[] = [];
  const notShader = new Set<string>();
  const plain: PlainImport[] = [];
  const byPackageKey = new Map<string, DiscoveredFile>();
  const read = readerOf(hooks.readDocument);
  const library = plainLibraryOf(hooks, read);

  const refuse = (file: DiscoveredFile, node: Node, message: string): void => {
    diagnostics.push({
      ...makeDiagnostic(file.sf, node, message, TS_CODES.IMPORT),
      fileName: file.name,
    });
  };

  const parse = (fileName: string, text: string): SourceFile =>
    parseSourceFile(fileName, text, ScriptKind.TS);

  const add = (
    fileName: string,
    sf: SourceFile,
    root: boolean,
    pkg: string | undefined = undefined,
  ): DiscoveredFile => {
    const file: DiscoveredFile = { name: fileName, sf, root, pkg, imports: [] };
    files.set(fileName, file);
    order.push(file);
    return file;
  };

  const follow = (
    from: DiscoveredFile,
    at: Node,
    specifier: string,
    declaration: Statement,
  ): DiscoveredFile | undefined => {
    const fail = (message: string): undefined => {
      refuse(from, at, message);
      refused.push({ file: from, statement: declaration });
      return undefined;
    };
    let target: string | undefined;
    if (hooks.resolveImport === undefined) {
      const resolution = resolveSpecifier(from.name, specifier, read);
      if (resolution.kind !== 'file') return fail(refusalSentence(specifier, resolution, read));
      target = resolution.file;
    } else {
      target = hooks.resolveImport(from.name, specifier);
      if (target === undefined) {
        const resolution = resolveSpecifier(from.name, specifier, read);
        return fail(
          resolution.kind === 'file'
            ? `Cannot find the shader module "${specifier}".`
            : refusalSentence(specifier, resolution, read),
        );
      }
    }
    target = normalizeSourcePath(target);
    const pkg = packageOf(target, read);
    const key = pkg === undefined ? undefined : packageKey(pkg);
    const known = files.get(target) ?? (key === undefined ? undefined : byPackageKey.get(key));
    if (known !== undefined) {
      resolved.push({ from: from.name, specifier, target: known.name });
      return known;
    }
    const viaPackage = !isRelativeSpecifier(specifier);
    const asPlain = (found: string): undefined => {
      if (isImportDeclaration(declaration)) {
        plain.push({ file: from, statement: declaration, specifier, target: found });
        return undefined;
      }
      return fail(
        `"${specifier}" is a plain TypeScript file, and re-exporting from one in a shader ` +
          `module is not supported yet. Import the names you use, and export constants of them.`,
      );
    };
    if (notShader.has(target)) return asPlain(target);
    if (read === undefined) return fail(NO_READ_DOCUMENT(specifier));
    let text = read(target);
    if (text === undefined) {
      target = writtenTarget(target, specifier, read);
      text = read(target);
    }
    if (text === undefined) {
      return fail(
        `Cannot find the shader module "${specifier}" (looked for "${viaPackage ? shownPath(target) : target}").`,
      );
    }
    const sf = parse(target, text);
    if (directiveStatementOf(sf) === undefined) {
      notShader.add(target);
      return asPlain(target);
    }
    const file = add(target, sf, false, pkg?.name);
    if (key !== undefined) byPackageKey.set(key, file);
    resolved.push({ from: from.name, specifier, target });
    visit(file);
    return file;
  };

  const visit = (file: DiscoveredFile): void => {
    for (const s of file.sf.statements) {
      if (isImportDeclaration(s) && isStringLiteral(s.moduleSpecifier)) {
        const specifier = s.moduleSpecifier.text;
        const clause = s.importClause;
        if (clause === undefined) {
          refuse(
            file,
            s,
            `This import names nothing, and importing a shader module does nothing else. ` +
              `Import the names you use: import { name } from "${specifier}".`,
          );
          refused.push({ file, statement: s });
          continue;
        }
        if (clause.name !== undefined) {
          refuse(file, clause.name, defaultImportSentence(file.name, specifier, library));
          if (clause.namedBindings === undefined) {
            refused.push({ file, statement: s });
            continue;
          }
        }
        const target = follow(file, s.moduleSpecifier, specifier, s);
        if (target !== undefined) file.imports.push(target);
      } else if (
        isExportDeclaration(s) &&
        s.moduleSpecifier !== undefined &&
        isStringLiteral(s.moduleSpecifier)
      ) {
        const target = follow(file, s.moduleSpecifier, s.moduleSpecifier.text, s);
        if (target !== undefined) file.imports.push(target);
      } else if (isImportEqualsDeclaration(s) && isExternalModuleReference(s.moduleReference)) {
        const e = s.moduleReference.expression;
        const specifier = isStringLiteral(e) ? e.text : 'the file';
        refuse(
          file,
          s,
          `A shader module is imported by an import declaration at the top of the file: ` +
            `import { name } from "${specifier}".`,
        );
        refused.push({ file, statement: s });
      }
    }
  };

  for (const root of roots) {
    const fileName = normalizeSourcePath(root.fileName);
    if (!files.has(fileName)) add(fileName, parse(fileName, root.text), true);
  }
  for (const file of [...order]) if (file.root) visit(file);
  return { order, resolved, refused, plain, library, diagnostics };
}
