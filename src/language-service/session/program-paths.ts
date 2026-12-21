import { normalizeSourcePath } from '../../compiler/ts/specifier.js';

/**
 * The uri the ambient TypeShade declarations are served under. Never a real document: it never
 * appears in `openDocument`/`updateDocument`/`closeDocument`, and no diagnostic is ever requested
 * for it directly (a broken ambient lib fails `ambient.test.ts`'s zero-diagnostics assertion
 * instead, at the callsite that owns the text). An adapter that wrote the same text to a file
 * names that file in `ambientLibUri`, and locations here are reported there (change 0143).
 */
export const AMBIENT_LIB_URI = 'typeshade:shade.d.ts';

export const AMBIENT_PROGRAM_PATH = '/^typeshade/shade.d.ts';

const ESCAPED_ROOT = '/^uri/';
const PLAIN_ROOTED = /^\/(?!\^)(?!.*\/\/)(?!(?:.*\/)?\.\.?(?:\/|$))/;

function escaped(uri: string): string {
  return uri
    .replace(/%/g, '%25')
    .replace(/:/g, '%3A')
    .replace(/(?<=\/)\//g, '%2F')
    .replace(/(^|\/)(?=\.{1,2}(?:\/|$))\./g, '$1%2E')
    .replace(/^\//, '%2F');
}

function unescaped(path: string): string {
  return path.replace(/%2F/g, '/').replace(/%2E/g, '.').replace(/%3A/g, ':').replace(/%25/g, '%');
}

export class ProgramPaths {
  programPathOf(name: string): string {
    const uri = normalizeSourcePath(name);
    if (uri === AMBIENT_LIB_URI) return AMBIENT_PROGRAM_PATH;
    return PLAIN_ROOTED.test(uri) ? uri : `${ESCAPED_ROOT}${escaped(uri)}`;
  }

  uriOf(programPath: string): string {
    if (programPath === AMBIENT_PROGRAM_PATH) return AMBIENT_LIB_URI;
    return programPath.startsWith(ESCAPED_ROOT)
      ? unescaped(programPath.slice(ESCAPED_ROOT.length))
      : programPath;
  }

  directoryOf(programPath: string): string {
    return programPath.slice(0, programPath.lastIndexOf('/')) || '/';
  }
}
