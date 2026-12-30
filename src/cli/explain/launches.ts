import { plural } from '../../compiler/explain/text-cells.js';
import type { LinkResult } from './page.js';

export type Launch =
  | { readonly answers: readonly LinkResult[]; readonly lost?: string }
  | { readonly nothing: string }
  | { readonly never: string };

export type Outcome = { readonly link: LinkResult } | { readonly why: string };

export interface Start<P> {
  readonly programs: readonly P[];
  readonly how: string;
}

export function linkAll<P>(
  programs: readonly P[],
  nameOf: (program: P) => string,
  launch: (start: Start<P>) => Launch,
): ReadonlyMap<P, Outcome> {
  const found = new Map<P, Outcome>();
  const give = (some: readonly P[], why: string): void => {
    for (const p of some) found.set(p, { why });
  };
  const run = (some: readonly P[], how: string) => {
    const ran = launch({ programs: some, how });
    const answers = 'answers' in ran ? ran.answers : [];
    answers.forEach((link, i) => found.set(some[i]!, { link }));
    return { ran, left: some.filter((p) => !found.has(p)), some: answers.length > 0 };
  };

  let rest = programs;
  let alone: readonly P[] = [];
  let silent = false;
  for (let n = 0; rest.length > 0; n++) {
    const often = n === 0 ? 'once' : 'again';
    const { ran, left, some } = run(rest, `${often} for ${plural(rest.length, 'program')}`);
    if ('never' in ran) {
      give(left, ran.never);
      return found;
    }
    const why = 'nothing' in ran ? ran.nothing : ran.lost;
    if (why !== undefined || !some) {
      if (rest.length === 1) give(left, why ?? NO_ANSWER);
      else alone = left;
      silent = n === 0 && !some;
      break;
    }
    rest = left;
  }

  for (const [i, program] of alone.entries()) {
    if (found.has(program)) continue;
    const { ran, left } = run([program], `again for "${nameOf(program)}" alone`);
    if ('never' in ran) {
      give(
        alone.filter((p) => !found.has(p)),
        ran.never,
      );
      return found;
    }
    const why = ('nothing' in ran ? ran.nothing : ran.lost) ?? NO_ANSWER;
    give(left, why);
    if (i === 0 && silent && left.length > 0)
      give(
        alone.filter((p) => !found.has(p)),
        why,
      );
  }
  return found;
}

const NO_ANSWER = 'the browser gave no answer for this program';
