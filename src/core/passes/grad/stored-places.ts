import type { Expr, ModuleDecl, Stmt } from '../../ir/nodes.js';
import type { ShaderType } from '../../ir/types.js';
import { eachExpr } from '../../ir/visit.js';
import {
  DISCARD_EFFECT,
  EFFECTFUL_INTRINSICS,
  fnStores,
  fnWrites,
  writesOutside,
  type FnWrites,
} from '../effects.js';

type Call = Extract<Expr, { op: 'call' }>;
type Named = Extract<Expr, { op: 'varref' | 'param' }>;

export interface StoredPlace {
  readonly ref: Named;
  readonly ofModule: boolean;
}

export interface Stores {
  readonly calls: readonly string[];
  readonly places: readonly StoredPlace[];
  readonly beyond: readonly string[];
}

const rootRef = (e: Expr): Expr => (e.op === 'member' || e.op === 'index' ? rootRef(e.base) : e);

export class StoredPlaces {
  private readonly writes: FnWrites;
  private readonly params: ReadonlyMap<string, ModuleDecl['funcs'][number]['params']>;
  private readonly privates: ReadonlyMap<string, ShaderType>;
  private readonly originals = new Map<string, string>();

  constructor(m: ModuleDecl) {
    this.writes = fnWrites(m);
    this.params = new Map(m.funcs.map((g) => [g.name, g.params]));
    this.privates = new Map(
      (m.vars ?? []).filter((v) => v.space === 'private').map((v) => [v.name, v.type]),
    );
  }

  derived(name: string, original: string): void {
    this.originals.set(name, original);
  }

  of(e: Expr, own: { has(name: string): boolean }): Stores {
    const calls: string[] = [];
    const places = new Map<string, StoredPlace>();
    const beyond = new Set<string>();
    const store = (name: string, local: Named | undefined): void => {
      const type = this.privates.get(name);
      if (own.has(name)) {
        if (local === undefined) beyond.add(name);
        else places.set(name, { ref: local, ofModule: false });
      } else if (type === undefined) beyond.add(name);
      else places.set(name, { ref: { op: 'varref', type, name }, ofModule: true });
    };
    eachExpr(e, (x) => {
      if (x.op !== 'call' || !this.isStoring(x)) return;
      const fn = this.originals.get(x.fn) ?? x.fn;
      calls.push(fn);
      for (const name of writesOutside(fn, this.writes))
        if (name !== DISCARD_EFFECT) store(name, undefined);
      for (const target of this.targetsOf(x)) {
        const root = rootRef(target);
        if (root.op === 'varref' || root.op === 'param') store(root.name, root);
        else beyond.add(fn);
      }
    });
    return { calls, places: [...places.values()], beyond: [...beyond] };
  }

  private isStoring(x: Call): boolean {
    const fn = this.originals.get(x.fn) ?? x.fn;
    return this.params.has(fn)
      ? fnStores(fn, this.writes) || this.targetsOf(x).length > 0
      : EFFECTFUL_INTRINSICS.has(fn);
  }

  private targetsOf(x: Call): readonly Expr[] {
    const params = this.params.get(this.originals.get(x.fn) ?? x.fn);
    return params === undefined
      ? x.args.slice(0, 1)
      : x.args.filter((_, i) => params[i]?.mode === 'inout');
  }
}

export function setBack(
  { places }: Stores,
  hold: (place: StoredPlace) => string,
): { readonly keep: Stmt[]; readonly restore: Stmt[] } {
  const held = places.map(({ ref }, i) => ({
    ref,
    copy: { op: 'varref', type: ref.type, name: hold(places[i]!) } as const,
  }));
  return {
    keep: held.map(({ ref, copy }) => ({ s: 'assign', target: copy, expr: ref })),
    restore: held.map(({ ref, copy }) => ({ s: 'assign', target: ref, expr: copy })),
  };
}
