import type { ProgramFile } from './types.js';
import { pureAliasSpecifier } from './module-syntax.js';

export interface AliasChain {
  readonly whole: ReadonlySet<ProgramFile>;
  readonly aliasTarget: ProgramFile | undefined;
}

export function followAliases(
  entry: ProgramFile,
  roots: readonly ProgramFile[],
  importedBy: (from: ProgramFile, specifier: string) => ProgramFile | undefined,
): AliasChain {
  const whole = new Set(roots);
  let aliasTarget: ProgramFile | undefined;
  let alias = entry;
  const aliases = new Set<ProgramFile>();
  while (!aliases.has(alias)) {
    aliases.add(alias);
    const specifier = pureAliasSpecifier(alias.sf);
    if (specifier === undefined) {
      if (alias !== entry) {
        aliasTarget = alias;
        whole.add(alias);
      }
      break;
    }
    const target = importedBy(alias, specifier);
    if (target === undefined) break;
    alias = target;
  }
  return { whole, aliasTarget };
}
