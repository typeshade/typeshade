import { fileSaid, rootOf } from './linked-names.js';
import type { FileResults, FunctionRecord } from './record.js';

const PARAM = 'param:';

function prefixes(label: string): readonly string[] {
  const path = label
    .split(' texel ')[0]!
    .replace(/#(member|absent)$/, '')
    .replace(/\[\d+\]/g, '[]');
  const out = [path];
  for (let i = path.length - 1; i > 0; i--)
    if (path[i] === '.' || path[i] === '[') out.push(path.slice(0, i));
  return out;
}

function writtenPaths(f: FunctionRecord, file: FileResults): ReadonlySet<string> {
  const found = new Set<string>();
  for (const run of f.runs)
    for (const label of Object.keys(run?.w ?? {}))
      for (const path of prefixes(label))
        if (Object.hasOwn(path.startsWith(PARAM) ? f.declared : file.declared, path))
          found.add(path);
  return found;
}

export function changedInput(
  before: FunctionRecord,
  beforeFile: FileResults,
  after: FunctionRecord,
  afterFile: FileResults,
): string | undefined {
  const shape = (f: FunctionRecord): string =>
    JSON.stringify(f.params.map(([n, t]) => `${n}: ${t}`).sort());
  if (shape(before) !== shape(after)) return 'its parameters changed';
  const changed = (path: string): string =>
    `the type or the name of ${fileSaid(path.replace(PARAM, ''))} changed`;
  const declaredIn = (f: FunctionRecord, file: FileResults, path: string): string | undefined =>
    (path.startsWith(PARAM) ? f.declared : file.declared)[path];
  for (const [path, type] of Object.entries(after.reads))
    if (declaredIn(before, beforeFile, path) !== type) return changed(path);
  const lost = [...writtenPaths(before, beforeFile)].find(
    (path) => declaredIn(after, afterFile, path) === undefined,
  );
  for (const path of writtenPaths(after, afterFile)) {
    const was = declaredIn(before, beforeFile, path);
    if (was === undefined) {
      if (lost !== undefined) return changed(rootOf(lost));
    } else if (was !== declaredIn(after, afterFile, path)) return changed(rootOf(path));
  }
  return undefined;
}
