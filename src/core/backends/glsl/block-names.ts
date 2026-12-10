import type { ModuleDecl } from '../../ir/index.js';
import { glslCannotSpell } from '../../reserved-words.js';
import { glslSafeStem } from './fresh-local.js';
import { takenGlslNames } from './taken-names.js';

export function uniformBlockNames(m: ModuleDecl): ReadonlyMap<string, string> {
  const taken = takenGlslNames(m);
  const claimed = new Set<string>();
  const names = new Map<string, string>();
  const blocks = m.bindings.filter((b) => b.space === 'uniform' && b.type.kind === 'struct');
  const hostFirst = [
    ...blocks.filter((b) => b.owner === 'host'),
    ...blocks.filter((b) => b.owner !== 'host'),
  ];
  for (const b of hostFirst) {
    if (b.type.kind !== 'struct') continue;
    const struct = b.type.name;
    if (b.owner === 'host' || !claimed.has(struct)) {
      claimed.add(struct);
      names.set(b.name, struct);
      continue;
    }
    const base = glslSafeStem(struct.endsWith('_') ? `${struct}${b.name}` : `${struct}_${b.name}`);
    let name = base;
    for (let i = 1; taken.has(name) || claimed.has(name) || glslCannotSpell(name); i++)
      name = `${base}_${String(i)}`;
    claimed.add(name);
    names.set(b.name, name);
  }
  return names;
}
