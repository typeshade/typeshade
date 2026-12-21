import { normalizeSourcePath } from '../../compiler/ts/specifier.js';

export const AMBIENT_LIB_URI = 'typeshade:shade.d.ts';

export const AMBIENT_PROGRAM_PATH = '/^typeshade/shade.d.ts';

const ROOTED = /^(\/|[A-Za-z]:\/)/;
const SCHEME = /^([A-Za-z][A-Za-z0-9+.-]*):\/{0,2}/;

export class ProgramPaths {
  private readonly urisByPath = new Map<string, string>([[AMBIENT_PROGRAM_PATH, AMBIENT_LIB_URI]]);

  programPathOf(name: string): string {
    const uri = normalizeSourcePath(name);
    if (uri === AMBIENT_LIB_URI) return AMBIENT_PROGRAM_PATH;
    const path = ROOTED.test(uri)
      ? uri
      : `/^uri/${uri.replace(SCHEME, '$1/')}`.replace(/\/{2,}/g, '/');
    this.urisByPath.set(path, uri);
    return path;
  }

  uriOf(programPath: string): string {
    return this.urisByPath.get(programPath) ?? programPath;
  }

  directoryOf(programPath: string): string {
    return programPath.slice(0, programPath.lastIndexOf('/')) || '/';
  }
}
