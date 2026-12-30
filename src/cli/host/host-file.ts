import type { ModuleDecl } from '../../core/ir/nodes.js';
import { relativeTo } from '../paths.js';
import type { CliHost } from '../run.js';
import { declarationsOf } from './declarations.js';
import { matchHost, type Match } from './match.js';
import { readHost, type HostText, type ReadHost } from './read-host.js';

export interface HostFile extends ReadHost {
  match(path: string, compiled: ModuleDecl): Match;
  notes(): readonly string[];
}

export function openHost(
  cli: CliHost,
  given: string | HostText,
  savedIn?: string,
): HostFile | string {
  const host = readHost(cli, given, savedIn);
  if (typeof host === 'string') return host;
  const declared = new Set<string>();
  const read = (path: string): string | undefined =>
    cli.kind(path) === 'file' ? cli.readFile(path) : undefined;
  return {
    ...host,
    match(path, compiled) {
      const declarations = declarationsOf(path, compiled, read);
      for (const d of declarations) declared.add(d.name);
      return matchHost(host, declarations, (at) => relativeTo(cli.cwd, at));
    },
    notes() {
      const { exported, kept } = host.definitions;
      const unused = [...exported.keys()]
        .filter((name) => !declared.has(name))
        .map((name) => `no shader of this call declares "${name}" of ${host.name}`);
      const hidden = [...declared]
        .filter((name) => !exported.has(name) && kept.has(name))
        .map((name) => `"${name}" of ${host.name} is not exported, so it defines nothing`);
      return [...unused, ...hidden];
    },
  };
}
