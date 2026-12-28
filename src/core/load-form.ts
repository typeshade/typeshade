// Implements: Rule 11.10 (docs/language-design.md; traced in reqs/).
import { LOAD_GL, type GlTables } from './gl-tables.js';
import type { Pack } from './manifest-types.js';

type LeftOut = Pick<Pack, 'gl' | 'glsl'>;

const fillers = new WeakMap<object, (fields: LeftOut) => void>();

export function loadForm<P extends object>(
  manifest: P,
  file: string,
  importGl?: () => Promise<{ readonly default: GlTables }>,
): P {
  let whole: LeftOut | undefined;
  let loaded: Promise<GlTables> | undefined;
  const loadGl =
    importGl &&
    (() =>
      (loaded ??= importGl().then(
        (m) => m.default,
        (error: unknown) => {
          loaded = undefined;
          throw error;
        },
      )));
  for (const field of ['gl', 'glsl'] as const)
    if (field in manifest)
      Object.defineProperty(manifest, field, {
        get() {
          if (whole !== undefined) return whole[field];
          throw Object.defineProperty(
            new TypeError(
              `"${field}" of ${file} is not in this page: each file that imports the program only loads it. To keep it, write the word "manifest" in the code of such a file, for example in a list of strings.`,
            ),
            LOAD_GL,
            { value: loadGl },
          );
        },
        set(this: object, value: unknown) {
          Object.defineProperty(this, field, {
            value,
            writable: true,
            enumerable: true,
            configurable: true,
          });
        },
      });
  fillers.set(manifest, (fields) => {
    whole = fields;
  });
  return manifest;
}

export function wholeForm<P extends object>(manifest: P, fields: LeftOut): P {
  fillers.get(manifest)!(fields);
  return manifest;
}
