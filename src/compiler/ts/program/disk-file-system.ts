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
  readFileSync(path: string): Uint8Array;
  statSync(path: string, options: { throwIfNoEntry: false }): DiskStats | undefined;
  readdirSync(path: string, options: { withFileTypes: true }): readonly DiskEntry[];
  realpathSync(path: string): string;
}

export interface TextDecoding {
  decode(input: Uint8Array): string;
}

export type TextDecoderClass = new (
  label: string,
  options?: { readonly ignoreBOM?: boolean },
) => TextDecoding;

export interface NodeUtil {
  readonly TextDecoder: TextDecoderClass;
}

const BUNDLED = 'bundled:';

const UTF8_BOM = [0xef, 0xbb, 0xbf];
const UTF16_LE_BOM = [0xff, 0xfe];
const UTF16_BE_BOM = [0xfe, 0xff];

const startsWith = (bytes: Uint8Array, mark: readonly number[]): boolean =>
  mark.every((byte, at) => bytes[at] === byte);

export function decodeText(bytes: Uint8Array, Decoder: TextDecoderClass): string {
  if (startsWith(bytes, UTF16_LE_BOM)) return new Decoder('utf-16le').decode(bytes.subarray(2));
  if (startsWith(bytes, UTF16_BE_BOM)) return new Decoder('utf-16be').decode(bytes.subarray(2));
  const body = startsWith(bytes, UTF8_BOM) ? bytes.subarray(3) : bytes;
  return new Decoder('utf-8', { ignoreBOM: true }).decode(body);
}

const swapCase = (path: string): string =>
  path.replace(/\w/g, (letter) =>
    letter === letter.toUpperCase() ? letter.toLowerCase() : letter.toUpperCase(),
  );

export function caseSensitiveFileNames(
  fs: Pick<DiskFs, 'statSync'>,
  platform: string,
  probe: string,
): boolean {
  if (platform === 'win32') return false;
  const swapped = swapCase(probe);
  if (swapped === probe) return true;
  try {
    return fs.statSync(swapped, { throwIfNoEntry: false }) === undefined;
  } catch {
    return true;
  }
}

const inBundle = (path: string): boolean => path.startsWith(BUNDLED);

const child = (directory: string, name: string): string =>
  directory.endsWith('/') ? `${directory}${name}` : `${directory}/${name}`;

export function diskFileSystem(fs: DiskFs, Decoder: TextDecoderClass): FileSystemCallbacks {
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
        return decodeText(fs.readFileSync(path), Decoder);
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
