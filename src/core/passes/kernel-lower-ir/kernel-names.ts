// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { hostSpellingsOf } from '../../host-spelling.js';
import type { ModuleDecl } from '../../ir/nodes.js';
import { ownNames } from '../fresh-names.js';
import { declaredNames } from './names.js';

export type KernelName = (wanted: string, role?: string) => string;

export function kernelNames(m: ModuleDecl, more: Iterable<string> = []): KernelName {
  const own = ownNames([
    ...declaredNames(m),
    ...hostSpellingsOf(m, 'wgsl'),
    ...hostSpellingsOf(m, 'glsl'),
    ...(m.externs ?? []).map((x) => x.name),
    ...more,
  ]);
  const made = new Map<string, string>();
  return (wanted, role = wanted) => {
    let name = made.get(role);
    if (name === undefined) made.set(role, (name = own(wanted)));
    return name;
  };
}
