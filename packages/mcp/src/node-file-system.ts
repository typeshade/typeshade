import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { McpFileSystem } from '../../../src/mcp/file-system.js';

export const nodeFileSystem: McpFileSystem = {
  paths: {
    sep,
    resolve: (base, path) => resolve(base, path),
    relative: (from, to) => relative(from, to),
    join: (directory, name) => join(directory, name),
    isAbsolute: (path) => isAbsolute(path),
  },
  realPath: (path) => realpathSync.native(resolve(path)),
  kind: (path) => {
    try {
      const found = statSync(path);
      return found.isDirectory() ? 'directory' : found.isFile() ? 'file' : undefined;
    } catch {
      return undefined;
    }
  },
  readFile: (path) => {
    try {
      return readFileSync(path, 'utf8');
    } catch {
      return undefined;
    }
  },
  list: (directory) => {
    try {
      return readdirSync(directory, { withFileTypes: true }).map((entry) => ({
        name: entry.name,
        kind: entry.isDirectory() ? 'directory' : entry.isFile() ? 'file' : undefined,
      }));
    } catch {
      return [];
    }
  },
  hash: (text) => createHash('sha1').update(text).digest('hex'),
};
