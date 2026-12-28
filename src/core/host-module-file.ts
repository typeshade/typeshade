import type { ModuleDecl } from './ir/nodes.js';

const FILES = new WeakMap<object, string>();

export function recordModuleFile(externs: ModuleDecl['externs'], path: string): void {
  if (externs !== undefined) FILES.set(externs, path.slice(path.search(/[^/\\]*$/)));
}

export const moduleFileOf = (m: ModuleDecl): string | undefined =>
  m.externs === undefined ? undefined : FILES.get(m.externs);
