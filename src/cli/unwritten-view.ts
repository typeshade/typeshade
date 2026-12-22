import { linkedViewRefusal } from '../compiler/ts/host-face/view-link.js';
import type { CliHost } from './run.js';

export function unwrittenView(
  host: CliHost,
  path: string,
  shown: string,
  check: boolean,
): string | undefined {
  if (host.isSymbolicLink(path)) return `tshc: ${linkedViewRefusal(shown)}\n`;
  if (!check) return undefined;
  return `${shown} is ${host.kind(path) === 'file' ? 'stale' : 'missing'}; run tshc sync.\n`;
}
