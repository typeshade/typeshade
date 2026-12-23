import type { PlainLibrary } from './library.js';
import type { PlainFile } from './plain-file.js';

export type Found =
  | { readonly kind: 'local'; readonly file: PlainFile; readonly name: string }
  | { readonly kind: 'namespace'; readonly file: PlainFile }
  | { readonly kind: 'type' }
  | { readonly kind: 'missing' }
  | { readonly kind: 'hidden'; readonly specifier: string }
  | {
      readonly kind: 'unreadable';
      readonly specifier: string;
      readonly shader: boolean;
    };

export function moduleAt(
  library: PlainLibrary,
  from: PlainFile,
  specifier: string,
): PlainFile | Extract<Found, { kind: 'unreadable' }> {
  const target = library.resolve(from.name, specifier);
  const file = target === undefined ? undefined : library.load(target);
  if (file === undefined || file === 'shader') {
    return { kind: 'unreadable', specifier, shader: file === 'shader' };
  }
  return file;
}

export function resolveExport(
  library: PlainLibrary,
  file: PlainFile,
  name: string,
  seen = new Set<string>(),
): Found {
  const visit = `${file.name}\0${name}`;
  if (seen.has(visit)) return { kind: 'missing' };
  seen.add(visit);
  const exported = file.exports.get(name);
  if (exported !== undefined) {
    if ('type' in exported) return { kind: 'type' };
    if ('local' in exported) return { kind: 'local', file, name: exported.local };
    const target = moduleAt(library, file, exported.from);
    if ('kind' in target) return target;
    return exported.name === '*'
      ? { kind: 'namespace', file: target }
      : resolveExport(library, target, exported.name, seen);
  }
  if (name === 'default') return { kind: 'missing' };
  const commonJs = commonJsStar(library, file);
  if (commonJs !== undefined) return { kind: 'hidden', specifier: commonJs };
  let unreadable: Found | undefined;
  let only: Found | undefined;
  for (const specifier of file.stars) {
    const target = moduleAt(library, file, specifier);
    if ('kind' in target) unreadable = target;
    else {
      const found = resolveExport(library, target, name, new Set(seen));
      if (found.kind === 'missing') continue;
      if (only !== undefined && !isSameExport(only, found)) return { kind: 'missing' };
      only = found;
    }
  }
  return only ?? unreadable ?? { kind: 'missing' };
}

function commonJsStar(
  library: PlainLibrary,
  file: PlainFile,
  seen = new Set<PlainFile>(),
): string | undefined {
  if (seen.has(file)) return undefined;
  seen.add(file);
  for (const specifier of file.stars) {
    const target = moduleAt(library, file, specifier);
    if ('kind' in target) continue;
    const found = target.commonJs ? specifier : commonJsStar(library, target, seen);
    if (found !== undefined) return found;
  }
  return undefined;
}

function isSameExport(a: Found, b: Found): boolean {
  if (a.kind === 'local') return b.kind === 'local' && a.file === b.file && a.name === b.name;
  if (a.kind === 'namespace') return b.kind === 'namespace' && a.file === b.file;
  return a.kind === b.kind;
}

export function exportedNames(
  library: PlainLibrary,
  file: PlainFile,
  seen = new Set<string>(),
): string[] {
  if (seen.has(file.name)) return [];
  seen.add(file.name);
  const names = new Set(file.exports.keys());
  for (const specifier of file.stars) {
    const target = moduleAt(library, file, specifier);
    if ('kind' in target) continue;
    for (const name of exportedNames(library, target, seen)) {
      if (name !== 'default') names.add(name);
    }
  }
  return [...names];
}
