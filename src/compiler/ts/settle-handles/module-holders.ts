import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import {
  isOne,
  joined,
  MANY,
  type HandleName,
  type ModuleHolder,
  type Root,
} from '../lower/canonical-handles/flow.js';
import type { Steps } from '../lower/canonical-handles/parts.js';
import type { Argument, HandleRoots } from '../lower/canonical-handles/resolve.js';
import type { ValueTypes } from './value-types.js';

export type ModuleHolders = ReadonlyMap<string, ModuleHolder>;

export interface Stores {
  readonly rootsIn: (f: FuncDecl) => HandleRoots | undefined;
  readonly argumentOf: (f: FuncDecl, name: string) => Argument | undefined;
}

interface Giving {
  readonly from: FuncDecl;
  readonly call: Expr & { op: 'call' };
}

export function unresolvedHolders({ vars }: ModuleDecl, types: ValueTypes): ModuleHolders {
  const holders = (vars ?? []).filter((v) => types.isHolder(v.type));
  return new Map(holders.map((v) => [v.name, { type: v.type, rootOf: () => undefined }]));
}

export function sameHolders(
  before: ModuleHolders | undefined,
  after: ModuleHolders,
  types: ValueTypes,
): boolean {
  return [...after].every(([name, { type, rootOf }]) => {
    const known = before?.get(name);
    return (
      known !== undefined &&
      types.partsOf(type).every((part) => isOne(known.rootOf(part), rootOf(part)))
    );
  });
}

function callsByCallee(funcs: readonly FuncDecl[]): ReadonlyMap<string, Giving[]> {
  const calls = new Map<string, Giving[]>();
  for (const from of funcs) {
    const read = (e: Expr): void =>
      eachExpr(e, (x) => {
        if (x.op !== 'call') return;
        const known = calls.get(x.fn);
        if (known === undefined) calls.set(x.fn, [{ from, call: x }]);
        else known.push({ from, call: x });
      });
    const visit = (s: Stmt): void => eachStmtExpr(s, read, visit);
    from.body.forEach(visit);
  }
  return calls;
}

export function resolvedHolders(
  { funcs }: ModuleDecl,
  types: ValueTypes,
  holders: ModuleHolders,
  { rootsIn, argumentOf }: Stores,
): ModuleHolders {
  const calls = callsByCallee(funcs);
  const moduleRootOf = (f: FuncDecl, root: Root, seen: ReadonlySet<string>): Root => {
    if (typeof root !== 'object' || root.op !== 'param') return root;
    return givenTo(f, root, seen);
  };
  const givenIn = (f: FuncDecl, value: Expr, part: Steps): Root => {
    const roots = rootsIn(f);
    return roots === undefined ? MANY : roots.givenBy(value, part);
  };
  const givenTo = (f: FuncDecl, { name }: HandleName, seen: ReadonlySet<string>): Root => {
    const key = `${f.name} ${name}`;
    if (seen.has(key)) return undefined;
    const { index, part } = argumentOf(f, name) ?? {
      index: f.params.findIndex((p) => p.name === name),
      part: [],
    };
    return (calls.get(f.name) ?? [])
      .map(({ from, call }) =>
        moduleRootOf(from, givenIn(from, call.args[index]!, part), new Set([...seen, key])),
      )
      .reduce<Root>(joined, undefined);
  };
  return new Map(
    [...holders].map(([name, { type }]) => {
      const roots = new Map(
        types
          .partsOf(type)
          .map((part) => [
            part.join(),
            funcs
              .map((f) => moduleRootOf(f, rootsIn(f)?.storedIn(name, part), new Set()))
              .reduce<Root>(joined, undefined),
          ]),
      );
      return [name, { type, rootOf: (part) => roots.get(part.join()) ?? MANY }];
    }),
  );
}
