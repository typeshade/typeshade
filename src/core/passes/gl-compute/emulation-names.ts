// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { stageOf } from '../../ir/index.js';
import type { Expr, ModuleDecl, Stmt } from '../../ir/nodes.js';
import {
  freshSpelling,
  spellingsOf,
  spellsNothing,
  type TargetSpellings,
} from '../../spelling-plan.js';
import { namesInModule } from '../fresh-names.js';
import { isHandle } from './textures.js';
import { spellModule } from '../spell-names.js';
import { mapStmtExpr } from '../../ir/visit.js';
import { mapExpr } from '../opt/ir-transform.js';

const EMULATION_PREFIX = /^_(?:ph|Ph)/u;

export const takesEmulationName = (name: string): boolean => EMULATION_PREFIX.test(name);

function bindNamedCalls(m: ModuleDecl, renamed: ReadonlyMap<string, string>): ModuleDecl {
  if (renamed.size === 0) return m;
  const own = new Map(m.funcs.map((f) => [f.name, f] as const));
  const bind = (e: Expr): Expr =>
    e.op === 'call' && e.declRef === undefined && renamed.has(e.fn) && own.has(e.fn)
      ? { ...e, declRef: own.get(e.fn)! }
      : e;
  const visit = (s: Stmt): Stmt => mapStmtExpr(s, (e) => mapExpr(e, bind), visit);
  return { ...m, funcs: m.funcs.map((f) => ({ ...f, body: f.body.map(visit) })) };
}

export interface ClearedModule {
  readonly module: ModuleDecl;
  readonly authoredUniforms: ReadonlyMap<string, string>;
}

export function clearEmulationNames(m: ModuleDecl): ClearedModule {
  const authored = spellingsOf(m).glsl;
  const taken = namesInModule(m);
  const fresh = (names: Iterable<string>): Map<string, string> => {
    const out = new Map<string, string>();
    for (const name of new Set(names)) {
      if (!takesEmulationName(name)) continue;
      const spelling = freshSpelling(
        `ts${name}`,
        (c) => taken.has(c),
        () => false,
      );
      taken.add(spelling);
      out.set(name, spelling);
    }
    return out;
  };
  const bindings = fresh(
    m.bindings
      .filter((b) => b.space === 'uniform' && b.owner !== 'host' && !isHandle(b.type))
      .map((b) => b.name),
  );
  const renames: TargetSpellings = {
    ...authored,
    funcs: fresh(m.funcs.filter((f) => stageOf(f) === undefined).map((f) => f.name)),
    entries: new Map(),
    consts: fresh(m.consts.map((c) => c.name)),
    vars: fresh((m.vars ?? []).map((v) => v.name)),
    bindings,
    overrides: new Map(),
    structs: fresh(m.structs.filter((s) => !authored.hostStructs.has(s.name)).map((s) => s.name)),
    members: new Map(),
    uniformBlocks: new Map(),
  };
  const authoredUniforms = new Map([...bindings].map(([from, to]) => [to, from] as const));
  const module = spellsNothing(renames)
    ? m
    : spellModule(bindNamedCalls(m, renames.funcs), renames, 'glsl');
  return { module, authoredUniforms };
}
