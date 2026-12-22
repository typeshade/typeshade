import { serverFS } from 'typescript/fs';
import type { FileSystemCallbacks } from 'typescript/fs';
import type { CliHost } from './run.js';
import { resolvePath } from './paths.js';

export function cliHostFileSystem(host: CliHost): FileSystemCallbacks {
  return {
    directoryExists: (path) => host.kind(path) === 'directory',
    fileExists: (path) => host.kind(path) === 'file',
    getAccessibleEntries: (path) => {
      const names = host.kind(path) === 'directory' ? host.list(path) : [];
      const kinds = names.map((name) => host.kind(resolvePath(path, name)));
      return {
        files: names.filter((_, i) => kinds[i] === 'file'),
        directories: names.filter((_, i) => kinds[i] === 'directory'),
        symlinks: undefined,
      };
    },
    readFile: (path) => host.readFile(path),
    realpath: serverFS.identity,
    stat: (path) => (host.kind(path) === undefined ? undefined : serverFS.fakeStat),
    writeFile: serverFS.error,
    removeFile: serverFS.error,
  };
}
