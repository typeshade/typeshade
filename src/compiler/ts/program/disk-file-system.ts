import { serverFS } from 'typescript/fs';
import type { FileSystemCallbacks, FileSystemEntries, FileSystemStat } from 'typescript/fs';

export interface DiskStats {
  readonly mode: number;
  readonly size: number;
  readonly mtime: Date;
  isFile(): boolean;
  isDirectory(): boolean;
}

export interface DiskEntry {
  readonly name: string;
  isFile(): boolean;
  isDirectory(): boolean;
  isSymbolicLink(): boolean;
}

export interface DiskFs {
  readFileSync(path: string, encoding: 'utf8'): string;
  statSync(path: string, options: { throwIfNoEntry: false }): DiskStats | undefined;
  readdirSync(path: string, options: { withFileTypes: true }): readonly DiskEntry[];
  realpathSync(path: string): string;
}

const BUNDLED = 'bundled:';

const inBundle = (path: string): boolean => path.startsWith(BUNDLED);

const child = (directory: string, name: string): string =>
  directory.endsWith('/') ? `${directory}${name}` : `${directory}/${name}`;

export function diskFileSystem(fs: DiskFs): FileSystemCallbacks {
  const stats = (path: string): DiskStats | undefined => {
    try {
      return fs.statSync(path, { throwIfNoEntry: false });
    } catch {
      return undefined;
    }
  };
  const entries = (directory: string): FileSystemEntries => {
    const listing: FileSystemEntries = { files: [], directories: [], symlinks: [] };
    let found: readonly DiskEntry[];
    try {
      found = fs.readdirSync(directory, { withFileTypes: true });
    } catch {
      return listing;
    }
    for (const entry of found) {
      const target = entry.isSymbolicLink() ? stats(child(directory, entry.name)) : entry;
      if (target === undefined) continue;
      if (entry.isSymbolicLink()) listing.symlinks!.push(entry.name);
      if (target.isDirectory()) listing.directories.push(entry.name);
      else if (target.isFile()) listing.files.push(entry.name);
    }
    return listing;
  };
  return {
    readFile: (path) => {
      if (inBundle(path)) return serverFS.useOS;
      try {
        return fs.readFileSync(path, 'utf8');
      } catch {
        return undefined;
      }
    },
    fileExists: (path) => (inBundle(path) ? serverFS.useOS : stats(path)?.isFile() === true),
    directoryExists: (path) =>
      inBundle(path) ? serverFS.useOS : stats(path)?.isDirectory() === true,
    getAccessibleEntries: (path) => (inBundle(path) ? serverFS.useOS : entries(path)),
    realpath: (path) => {
      if (inBundle(path)) return serverFS.useOS;
      try {
        return fs.realpathSync(path);
      } catch {
        return path;
      }
    },
    stat: (path): FileSystemStat | undefined | typeof serverFS.useOS => {
      if (inBundle(path)) return serverFS.useOS;
      const found = stats(path);
      return found === undefined
        ? undefined
        : { mode: found.mode, size: found.size, mtime: found.mtime };
    },
    writeFile: serverFS.error,
    removeFile: serverFS.error,
  };
}
