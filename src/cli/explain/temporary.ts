import type { CliHost } from '../run.js';
import type { SystemHost } from './system.js';

const NOT_REMOVED = (folder: string): string =>
  `typeshade explain: could not remove the temporary folder ${folder}. Delete it by hand.\n`;

function remove(host: CliHost, system: SystemHost, work: string): void {
  let gone = false;
  try {
    system.removeFolder(work);
    gone = host.kind(work) === undefined;
  } catch {
    gone = false;
  }
  if (!gone) host.stderr(NOT_REMOVED(work));
}

export function inTemporaryFolder<T extends object>(
  host: CliHost,
  system: SystemHost,
  act: (work: string) => T,
): T | string {
  let work: string | undefined;
  try {
    work = system.newTemporaryFolder();
    return act(work);
  } catch (e) {
    return `the command could not ask FXC: ${e instanceof Error ? e.message : String(e)}`;
  } finally {
    if (work !== undefined) remove(host, system, work);
  }
}
