import type { FuncDecl } from '../../core/ir/nodes.js';
import type { FileFunctions } from './file-functions.js';

const askers = new WeakMap<FuncDecl, Set<FuncDecl | undefined>>();

export function askedBy<T extends FuncDecl | undefined>(made: T, asker: FuncDecl | undefined): T {
  if (made === undefined) return made;
  const known = askers.get(made);
  if (known === undefined) askers.set(made, new Set([asker]));
  else known.add(asker);
  return made;
}

export const askersOf = (made: FuncDecl): readonly FuncDecl[] =>
  [...(askers.get(made) ?? [])].filter((asker) => asker !== undefined);

const refusedCalls = new WeakMap<FuncDecl, Set<FuncDecl>>();

export function callRefused(caller: FuncDecl | undefined, callee: FuncDecl): void {
  if (caller === undefined) return;
  refusedCalls.set(caller, (refusedCalls.get(caller) ?? new Set()).add(callee));
}

export const refusedCallsOf = (caller: FuncDecl): readonly FuncDecl[] => [
  ...(refusedCalls.get(caller) ?? []),
];

export function askedByNone(made: FuncDecl): void {
  if (!askers.has(made)) askers.set(made, new Set());
}

export function askersWithin(
  made: FuncDecl,
  functions: ReadonlySet<FuncDecl>,
): readonly FuncDecl[] | undefined {
  const known = [...(askers.get(made) ?? [undefined])];
  return known.every((asker) => asker !== undefined && functions.has(asker))
    ? (known as FuncDecl[])
    : undefined;
}

export function recordAskers(fns: FileFunctions, filling: () => FuncDecl | undefined): void {
  const { instantiate, instantiateMember, lift, build } = fns;
  if (instantiate !== undefined)
    fns.instantiate = (...args) => askedBy(instantiate(...args), args[5].owner());
  if (instantiateMember !== undefined)
    fns.instantiateMember = (...args) => {
      const made = instantiateMember(...args);
      askedBy(made?.decl, args[6].owner());
      return made;
    };
  if (lift !== undefined) fns.lift = (...args) => askedBy(lift(...args), args[3].owner());
  if (build !== undefined) fns.build = (...args) => askedBy(build(...args), filling());
}
