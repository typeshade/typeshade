import type { ModuleDecl } from './ir/index.js';

export interface HostDefinitions {
  readonly module: ModuleDecl;
  readonly functions: ReadonlyMap<string, string>;
  readonly values: ReadonlyMap<string, string>;
}

export const definedNames = (d: HostDefinitions | undefined): ReadonlySet<string> =>
  new Set(d === undefined ? [] : [...d.functions.keys(), ...d.values.keys()]);
