// Implements: Rule 6.12

import type { Node, SourceFile } from 'typescript/ast';
import type { Binding } from '../binding-model.js';
import { declaresHostGlobal } from './global-declaration.js';
import { hostKey } from './registry.js';

const DECLARED = new WeakMap<SourceFile, Map<string, boolean>>();

function isHostGlobalName(sourceFile: SourceFile, name: string): boolean {
  const known = DECLARED.get(sourceFile) ?? new Map<string, boolean>();
  DECLARED.set(sourceFile, known);
  const answer = known.get(name) ?? declaresHostGlobal(sourceFile, name);
  known.set(name, answer);
  return answer;
}

export const scopeKey = ({ kind, name }: Binding): string =>
  kind === 'extern' ? hostKey(name) : name;

export function valueNamed(
  moduleFrame: ReadonlyMap<string, Binding>,
  site: Node | undefined,
  name: string,
  declared: string | undefined,
): Binding | undefined {
  if (declared !== name) return declared === undefined ? undefined : moduleFrame.get(declared);
  const host = moduleFrame.get(hostKey(name));
  if (host !== undefined) return host;
  if (site !== undefined && isHostGlobalName(site.getSourceFile(), name)) return undefined;
  return moduleFrame.get(name);
}
