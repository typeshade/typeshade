import { resolvePath } from '../paths.js';
import type { CliHost } from '../run.js';
import type { SavedResults } from './saved-results.js';

export function savedHostLine(cli: CliHost, { name, host }: SavedResults): string {
  const path = resolvePath(cli.cwd, host!.name);
  const now = cli.kind(path) === 'file' ? cli.readFile(path) : undefined;
  if (now === host!.text) return '';
  const what = now === undefined ? `was not found at ${path}` : 'has another text now';
  return `${host!.name} ${what}: this comparison uses the text saved in ${name}\n\n`;
}
