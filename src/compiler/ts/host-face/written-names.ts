import { writtenStructNames } from '../link/written-structs.js';
import type { LinkedCompile } from '../source-file/program-types.js';
import { isReadBySpelling } from '../type-map/hiding-declarations.js';

const WORDS = /[\p{ID_Start}_$][\p{ID_Continue}$]*/gu;
const SENTENCES: ReadonlySet<string> = new Set([
  'reason',
  'layoutProblem',
  'noCpu',
  'noGpu',
  'noWebgpu',
  'noWebgl2',
]);
const TYPE_TEXTS: ReadonlySet<string> = new Set([...SENTENCES, 's', 'bases']);

export interface WrittenNames {
  inSentences<T>(value: T): T;
  inTypes<T>(value: T): T;
}

function renamesOf(linked: LinkedCompile | undefined): ReadonlyMap<string, string> {
  if (linked === undefined) return new Map();
  const names = [...writtenStructNames(linked)];
  const uses = (text: string): number =>
    names.filter(([emitted, written]) => emitted === text || written === text).length;
  return new Map(
    names.filter(
      ([emitted, written]) =>
        emitted !== written && isReadBySpelling(written) && uses(written) === 1,
    ),
  );
}

export function writtenNamesOf(linked: LinkedCompile | undefined): WrittenNames {
  const renames = renamesOf(linked);
  if (renames.size === 0) return { inSentences: (value) => value, inTypes: (value) => value };
  const written = (text: string): string => text.replace(WORDS, (w) => renames.get(w) ?? w);
  const mapped = (value: unknown, keys: ReadonlySet<string>, named: boolean): unknown => {
    if (typeof value === 'string') return named ? written(value) : value;
    if (Array.isArray(value)) return value.map((v) => mapped(v, keys, named));
    if (value === null || typeof value !== 'object') return value;
    if (Object.getPrototypeOf(value) !== Object.prototype) return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, v]) => [key, mapped(v, keys, keys.has(key))]),
    );
  };
  return {
    inSentences: <T>(value: T) => mapped(value, SENTENCES, false) as T,
    inTypes: <T>(value: T) => mapped(value, TYPE_TEXTS, false) as T,
  };
}
