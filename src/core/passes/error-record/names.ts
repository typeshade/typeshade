import type { ModuleDecl } from '../../ir/index.js';
import { namesInModule } from '../fresh-names.js';
import { freshSpelling } from '../variable-names.js';
import { unspellable } from '../../reserved-words.js';
import { plannedNames, spellingsOf, type SpellTarget } from '../../spelling-plan.js';

export const ERROR_NAMES = {
  binding: '_err',
  struct: '_Err',
  stop: '_err_stop',
  word: '_err_word',
  out: '_err_out',
  outValue: '_err_out_value',
} as const;

export type ErrorNames = Readonly<Record<keyof typeof ERROR_NAMES, string>>;

export interface FreeNames {
  readonly of: ErrorNames;
  readonly fresh: (wanted: string) => string;
}

export function freeErrorNames(m: ModuleDecl, target: SpellTarget): FreeNames {
  const taken = new Set([...namesInModule(m), ...plannedNames(spellingsOf(m)[target])]);
  const fresh = (wanted: string): string => {
    const name = taken.has(wanted)
      ? freshSpelling(
          wanted,
          (c) => taken.has(c),
          (c) => unspellable(target, c),
        )
      : wanted;
    taken.add(name);
    return name;
  };
  const chosen = Object.entries(ERROR_NAMES).map(([key, wanted]) => [key, fresh(wanted)]);
  return { of: Object.fromEntries(chosen) as ErrorNames, fresh };
}

export const ERROR_CODE_SHIFT = 16777216;

export const ERROR_SITE_LIMIT = ERROR_CODE_SHIFT;
