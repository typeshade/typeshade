import type { LinkedCompile } from '../source-file/program-types.js';

export function writtenStructNames(linked: LinkedCompile): ReadonlyMap<string, string> {
  const names = new Map<string, string>();
  for (const { kind, name, start, length } of linked.symbols) {
    if (kind !== 'struct') continue;
    const at = linked.linked.map(start, start + length);
    if (at === undefined) continue;
    const emitted = linked.sourceFile.text.slice(start, start + length);
    names.set(name, name.replace(emitted, at.file.sourceFile.text.slice(at.start, at.end)));
  }
  return names;
}
