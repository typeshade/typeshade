import type { Expr, ModuleDecl, Stmt } from '../../ir/nodes.js';
import type { ShaderType } from '../../ir/types.js';
import { refuse } from './refusal.js';
import { eachExpr } from '../../ir/visit.js';
import {
  DISCARD_EFFECT,
  SYNC_WRITE,
  atomicWriteRoot,
  fnWrites,
  targetRoot,
  fnEffectsOf,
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
  readonly synchronizes: boolean;
}

interface Names {
  has(name: string): boolean;
}

export const refusedSecondWrite = (fn: string, { calls, beyond }: Stores) =>
  refuse(
    `"${fn}" calls "${calls[0]}", which writes "${beyond[0]}", in a value that depends on the parameter; the derivative would make that write twice, so make that write in a call that the parameter does not reach`,
  );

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

  privateType(name: string): ShaderType | undefined {
    return this.privates.get(name);
  }

  derived(name: string, original: string): void {
    this.originals.set(name, original);
  }

  of(e: Expr, own: Names): Stores {
    const calls: string[] = [];
    const places = new Map<string, StoredPlace>();
    const beyond = new Set<string>();
    let synchronizes = false;
    const store = (name: string, local: Named | undefined): void => {
      const type = this.privates.get(name);
      if (own.has(name)) {
        if (local === undefined) beyond.add(name);
        else places.set(name, { ref: local, ofModule: false });
      } else if (type === undefined) beyond.add(name);
      else places.set(name, { ref: { op: 'varref', type, name }, ofModule: true });
    };
    eachExpr(e, (x) => {
      if (x.op !== 'call') return;
      const fn = this.originals.get(x.fn) ?? x.fn;
      const written = fnEffectsOf(fn, this.writes).outside;
      if (written.has(SYNC_WRITE)) synchronizes = true;
      const outside = [...written].filter((n) => n !== DISCARD_EFFECT && n !== SYNC_WRITE);
      if (outside.length === 0 && this.targetsOf(x).length === 0) return;
      calls.push(fn);
      for (const name of outside) store(name, undefined);
      for (const target of this.targetsOf(x)) {
        const root = targetRoot(target);
        if (root.op === 'varref' || root.op === 'param') store(root.name, root);
        else beyond.add(fn);
      }
    });
    return { calls, places: [...places.values()], beyond: [...beyond], synchronizes };
  }

  isWholeCall(e: Expr, own: Names): boolean {
    return (
      e.op === 'call' &&
      this.of(e, own).calls.length === 1 &&
      e.args.every((a) => this.of(a, own).calls.length === 0)
    );
  }

  refuseInside(fn: string, e: Expr, own: Names): void {
    const [callee] = this.of(e, own).calls;
    if (callee !== undefined)
      throw refuse(
        `"${fn}" calls "${callee}", which writes a variable, inside an expression that depends on the parameter; store the result of the call in a variable first`,
      );
  }

  private targetsOf(x: Call): readonly Expr[] {
    const params = this.params.get(this.originals.get(x.fn) ?? x.fn);
    return params === undefined
      ? x.args.slice(0, atomicWriteRoot(x) === undefined ? 0 : 1)
      : x.args.filter((_, i) => params[i]?.mode === 'inout');
  }
}

export function setBack({ places }: Stores, slotOf: (place: StoredPlace) => string) {
  const held = places.map((place) => ({
    ref: place.ref,
    copy: { op: 'varref', type: place.ref.type, name: slotOf(place) } as const,
  }));
  const assigned = (target: Expr, expr: Expr): Stmt => ({ s: 'assign', target, expr });
  return {
    held,
    keep: held.map(({ ref, copy }) => assigned(copy, ref)),
    restore: held.map(({ ref, copy }) => assigned(ref, copy)),
  };
}

export const moduleNames = (m: ModuleDecl): ReadonlySet<string> =>
  new Set(
    [
      ...m.consts,
      ...m.structs,
      ...m.bindings,
      ...m.funcs,
      ...(m.vars ?? []),
      ...(m.externs ?? []),
      ...(m.overrides ?? []),
    ].map(({ name }) => name),
  );
