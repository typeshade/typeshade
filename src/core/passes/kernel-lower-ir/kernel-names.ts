// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { authoredOf } from '../../host-spelling.js';
import type { ModuleDecl } from '../../ir/nodes.js';
import { unspellable } from '../../reserved-words.js';
import { ownNames } from '../fresh-names.js';
import { declaredNames } from './names.js';

export type KernelName = (wanted: string, role?: string) => string;

const moduleNames = (m: ModuleDecl): string[] => [
  ...declaredNames(m),
  ...(m.externs ?? []).map((x) => authoredOf(x.name)),
];

export function kernelNames(
  m: ModuleDecl,
  target: 'wgsl' | 'glsl',
  reserved: Iterable<string> = [],
): KernelName {
  const own = ownNames([...moduleNames(m), ...reserved], (name) => unspellable(target, name));
  const made = new Map<string, string>();
  return (wanted, role = wanted) => {
    let name = made.get(role);
    if (name === undefined) made.set(role, (name = own(wanted)));
    return name;
  };
}

export function hostFunctionNames(
  m: ModuleDecl,
  earlier: Iterable<string> = [],
): (wanted: string) => string {
  return ownNames([...moduleNames(m), ...earlier]);
}
