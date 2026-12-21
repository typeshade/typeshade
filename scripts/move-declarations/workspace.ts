import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { dirname } from 'node:path';
import { formatText } from '../format-text.js';
import { readTexts, trackedPaths } from '../move-purity/git-range.js';

export interface Workspace {
  readonly root: string;
  readonly base: ReadonlyMap<string, string>;
  readWorking(path: string): string | undefined;
  format(path: string, text: string): string;
}

export function gitWorkspace(root: string): Workspace {
  return {
    root,
    base: readTexts(root, 'HEAD', trackedPaths(root, 'HEAD')),
    readWorking: (path) => {
      const full = join(root, path);
      return existsSync(full) ? readFileSync(full, 'utf8') : undefined;
    },
    format: (path, text) => {
      let directory = dirname(join(root, path));
      while (!existsSync(directory)) directory = dirname(directory);
      return formatText(text, join(directory, basename(path)));
    },
  };
}
