import { isRelativeSpecifier, normalizeSourcePath, resolveSpecifier } from '../../specifier.js';
import type { ReadDocument } from '../../specifier.js';
import type { ImportHooks } from '../types.js';
import { beginsWithDirective } from '../module-syntax.js';
import { parsePlainFile } from './plain-file.js';
import type { PlainFile } from './plain-file.js';

export interface PlainLibrary {
  readonly names: () => readonly string[];
  load(name: string): PlainFile | 'shader' | undefined;
  resolve(from: string, specifier: string): string | undefined;
}

export function writtenTarget(
  target: string,
  specifier: string,
  read: ReadDocument | undefined,
): string {
  const script = /\.(m?js)$/.exec(specifier)?.[1];
  if (script === undefined || !target.endsWith('.ts') || read?.(target) !== undefined) {
    return target;
  }
  const written = `${target.slice(0, -'ts'.length)}${script}`;
  const text = read?.(written);
  return text === undefined || beginsWithDirective(written, text) ? target : written;
}

export function plainLibraryOf(hooks: ImportHooks, read: ReadDocument | undefined): PlainLibrary {
  const files = new Map<string, PlainFile | 'shader' | undefined>();
  return {
    names: () => [...files].flatMap(([name, file]) => (file === undefined ? [] : [name])),
    load(name) {
      if (!files.has(name)) {
        const text = read?.(name);
        files.set(
          name,
          text === undefined
            ? undefined
            : beginsWithDirective(name, text)
              ? 'shader'
              : parsePlainFile(name, text),
        );
      }
      return files.get(name);
    },
    resolve(from, specifier) {
      let target = hooks.resolveImport?.(from, specifier);
      if (hooks.resolveImport === undefined) {
        const resolution = resolveSpecifier(from, specifier, read);
        target = resolution.kind === 'file' ? resolution.file : undefined;
      }
      if (target === undefined) return undefined;
      return writtenTarget(normalizeSourcePath(target), specifier, read);
    },
  };
}

export function reaches(library: PlainLibrary, from: string, to: string): boolean {
  const seen = new Set<string>();
  const visit = (name: string): boolean => {
    if (seen.has(name)) return false;
    seen.add(name);
    return requestsOf(library, name).some((next) => next === to || visit(next));
  };
  return visit(from);
}

function requestsOf(library: PlainLibrary, name: string): string[] {
  const file = library.load(name);
  if (file === undefined || file === 'shader') return [];
  return file.requests
    .filter(isRelativeSpecifier)
    .flatMap((specifier) => library.resolve(name, specifier) ?? []);
}

export function evaluationOrder(library: PlainLibrary, entry: string): readonly string[] {
  const seen = new Set<string>();
  const order: string[] = [];
  const visit = (name: string): void => {
    if (seen.has(name)) return;
    seen.add(name);
    for (const next of requestsOf(library, name)) visit(next);
    order.push(name);
  };
  visit(entry);
  return order;
}
