import type { FuncDecl, ModuleDecl } from '../../core/ir/index.js';
import type { Named } from '../../core/results/facts.js';
import { shownNameOf } from '../../core/ir/shown-name.js';
import { fileSaid, plainName, rootOf } from './linked-names.js';

const RECEIVER = 'self_';

function unique(names: readonly string[]): readonly string[] {
  const seen = new Map<string, number>();
  return names.map((name) => {
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    return n === 1 ? name : `${name} (${String(n)})`;
  });
}

export interface WrittenNames extends Named {
  readonly decl: (f: FuncDecl) => FuncDecl;
  readonly emitted: (written: string) => string;
  readonly display: (label: string) => string;
}

export function writtenNames(
  m: ModuleDecl,
  declaresReceiver: (f: FuncDecl) => boolean,
  keyOf: (emitted: string) => string,
): WrittenNames {
  const shared = [...m.bindings, ...(m.vars ?? [])];
  const keys = shared.map((d) => keyOf(shownNameOf(d)));
  const declared = new Map<string, number>();
  for (const k of keys) declared.set(plainName(k), (declared.get(plainName(k)) ?? 0) + 1);
  const written = unique(
    keys.map((k, i) =>
      i < m.bindings.length && declared.get(plainName(k)) === 1 ? plainName(k) : k,
    ),
  );
  const toWritten = new Map(shared.map((d, i) => [d.name, written[i]!]));
  const toEmitted = new Map(shared.map((d, i) => [written[i]!, d.name]));
  const plain = new Map<string, number>();
  for (const w of written) plain.set(plainName(w), (plain.get(plainName(w)) ?? 0) + 1);
  for (const [i, d] of shared.entries()) {
    const short = plainName(written[i]!);
    if (plain.get(short) === 1) toEmitted.set(short, d.name);
  }
  const decls = new Map<FuncDecl, FuncDecl>();
  const decl = (f: FuncDecl): FuncDecl => {
    let found = decls.get(f);
    if (found === undefined) {
      const names = unique(
        f.params.map((p) =>
          p.name === RECEIVER && !declaresReceiver(f) ? 'this' : shownNameOf(p),
        ),
      );
      found = {
        ...f,
        params: f.params.map((p, i) => ({ ...p, name: names[i]! })),
      };
      decls.set(f, found);
    }
    return found;
  };
  return {
    decl,
    shared: (name) => toWritten.get(name) ?? name,
    emitted: (name) => toEmitted.get(name) ?? name,
    display: (label) => {
      return plain.get(plainName(rootOf(label))) === 1 ? plainName(label) : fileSaid(label);
    },
    param: (f, index) => decl(f).params[index]!.name,
  };
}
