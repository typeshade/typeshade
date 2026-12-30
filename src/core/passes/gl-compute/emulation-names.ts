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
import { sealHostSymbols } from '../host-lowering.js';
import { hostSpelling } from '../../host-spelling.js';
import { UnsupportedFeatureError } from '../../backend.js';
import { isHandle } from './textures.js';
import type { GlComputeProgram } from './constants.js';
import { spellModule } from '../spell-names.js';
import { mapStmtExpr } from '../../ir/visit.js';
import { mapExpr } from '../opt/ir-transform.js';
import { deepMap } from './legalize.js';
import { clearOfEmulation, takesEmulationName } from './emulation-prefix.js';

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

const NAMED = new Set<unknown>(['varref', 'param']);
const DECLARED = new Set<unknown>(['let', 'var']);

function clearFunctionNames(
  m: ModuleDecl,
  fresh: (names: Iterable<string>) => Map<string, string>,
) {
  const funcs = m.funcs.map((f) => {
    const own = f.params.map((p) => p.name);
    deepMap(f.body, (o) => {
      if (DECLARED.has(o['s'])) own.push(o['name'] as string);
      return o;
    });
    const renamed = fresh(own);
    if (renamed.size === 0) return f;
    const to = (name: string): string => renamed.get(name) ?? name;
    const body = deepMap(f.body, (o) =>
      DECLARED.has(o['s']) || NAMED.has(o['op']) ? { ...o, name: to(o['name'] as string) } : o,
    ) as Stmt[];
    return { ...f, params: f.params.map((p) => ({ ...p, name: to(p.name) })), body };
  });
  return funcs.every((f, i) => f === m.funcs[i]) ? m : { ...m, funcs };
}

export interface ClearedModule {
  readonly module: ModuleDecl;
  readonly authoredBindings: ReadonlyMap<string, string>;
}

export function clearEmulationNames(m: ModuleDecl): ClearedModule {
  if ((m.externs ?? []).some((x) => takesEmulationName(hostSpelling(x, 'glsl'))))
    throw new UnsupportedFeatureError(
      'glsl: a host symbol with a name the compute emulation declares itself is not supported yet',
    );
  const authored = spellingsOf(m).glsl;
  const { overrides } = authored;
  const taken = new Set([...namesInModule(m), ...overrides.values()]);
  const fresh = (names: Iterable<string>): Map<string, string> => {
    const out = new Map<string, string>();
    for (const name of new Set(names)) {
      if (!takesEmulationName(name)) continue;
      const spelling = freshSpelling(
        clearOfEmulation(name),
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
      .filter((b) => b.owner !== 'host' && (isHandle(b.type) || b.space === 'uniform'))
      .map((b) => b.name),
  );
  const renames: TargetSpellings = {
    ...authored,
    funcs: fresh(m.funcs.filter((f) => stageOf(f) === undefined).map((f) => f.name)),
    entries: new Map(),
    consts: fresh(m.consts.map((c) => c.name)),
    vars: fresh((m.vars ?? []).map((v) => v.name)),
    bindings,
    overrides,
    structs: fresh(m.structs.filter((s) => !authored.hostStructs.has(s.name)).map((s) => s.name)),
    members: new Map(),
    uniformBlocks: new Map(),
  };
  const authoredBindings = new Map([...bindings].map(([from, to]) => [to, from] as const));
  const module = spellsNothing(renames)
    ? m
    : spellModule(bindNamedCalls(m, renames.funcs), renames, 'glsl', 'some names');
  return { module: sealHostSymbols(clearFunctionNames(module, fresh), 'glsl'), authoredBindings };
}

export function restoreAuthoredNames(
  program: GlComputeProgram,
  authoredBindings: ReadonlyMap<string, string>,
): GlComputeProgram {
  if (authoredBindings.size === 0) return program;
  const back = (name: string): string => authoredBindings.get(name) ?? name;
  return {
    ...program,
    roots: program.roots.map((r) => ({ ...r, name: back(r.name) })),
    lengthWords: Object.fromEntries(
      Object.entries(program.lengthWords).map(([name, word]) => [back(name), word]),
    ),
    uniforms: program.uniforms.map((u) => ({ ...u, name: back(u.name) })),
    ...(program.textures === undefined
      ? {}
      : {
          textures: program.textures.map((t) => ({
            ...t,
            name: back(t.name),
            sampler: t.sampler === null ? null : back(t.sampler),
          })),
        }),
    ...(program.storageTextures === undefined
      ? {}
      : { storageTextures: program.storageTextures.map((t) => ({ ...t, name: back(t.name) })) }),
  };
}
