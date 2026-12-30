// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).

import type { BuiltIf } from '../uniformity/types.js';
import {
  factsOf,
  localWrites,
  addReads,
  addTextureRead,
  assignedWithoutDeclaration,
  isStorageTexture,
} from './purity.js';
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../ir/nodes.js';
import type { ShaderType } from '../../ir/types.js';
import { rebuild, deepCopy } from './rebuild.js';
import { refuse } from './refusal.js';
import type { Call, TargetPlan, Site, Level, Region, Needs, Tap } from './types.js';
import { sliceRegion, crossingOf, Names, namesOf, duplicable, Renamer } from './slice.js';
import { regionOf } from './chain.js';
import { operandsOf, handleTypes, replacementOf } from './plan.js';
import { EarlyValues } from './reuse.js';

const varref = (name: string, type: ShaderType): Expr => ({ op: 'varref', type, name });

function emitStmt(s: Stmt, r: Renamer, names: Names): Stmt {
  switch (s.s) {
    case 'let': {
      const expr = r.expr(s.expr);
      const name = names.fresh(s.name);
      r.locals.set(s.name, varref(name, s.expr.type));
      return { s: 'let', name, expr };
    }
    case 'var': {
      const init = s.init === undefined ? undefined : r.expr(s.init);
      const name = names.fresh(s.name);
      r.locals.set(s.name, varref(name, s.type));
      return { s: 'var', name, type: s.type, ...(init === undefined ? {} : { init }) };
    }
    case 'assign':
      return { s: 'assign', target: r.expr(s.target), expr: r.expr(s.expr) };
    case 'assignOp':
      return { s: 'assignOp', target: r.expr(s.target), bop: s.bop, expr: r.expr(s.expr) };
    case 'if':
      return {
        s: 'if',
        arms: s.arms.map((a) => ({
          cond: r.expr(a.cond),
          body: emitBlock(a.body, r.scoped(), names),
        })),
        ...(s.elseBody === undefined ? {} : { elseBody: emitBlock(s.elseBody, r.scoped(), names) }),
      };
    case 'switch':
      return {
        s: 'switch',
        scrut: r.expr(s.scrut),
        cases: s.cases.map((c) => ({
          values: c.values,
          body: emitBlock(c.body, r.scoped(), names),
        })),
        ...(s.defaultBody === undefined
          ? {}
          : { defaultBody: emitBlock(s.defaultBody, r.scoped(), names) }),
      };
    case 'for': {
      const inner = r.scoped();
      const init = emitStmt(s.init, inner, names);
      const cond = inner.expr(s.cond);
      const update = emitStmt(s.update, inner, names);
      const body = emitBlock(s.body, inner.scoped(), names);
      const { span: _span, counted, ...rest } = s;
      return {
        ...rest,
        init,
        cond,
        update,
        body,
        ...(counted === undefined
          ? {}
          : {
              counted: {
                ...counted,
                name: init.s === 'var' || init.s === 'let' ? init.name : counted.name,
              },
            }),
      };
    }
    default:
      return s;
  }
}

function emitBlock(stmts: readonly Stmt[], r: Renamer, names: Names): Stmt[] {
  return stmts.map((s) => emitStmt(s, r, names));
}

export function applyRewrite(
  m: ModuleDecl,
  chain: readonly Level[],
  targets: readonly { call: Call; plan: TargetPlan; site: Site }[],
  builtIfs: Map<Stmt, BuiltIf>,
  clones: Set<string>,
  unlikeSlots: ReadonlySet<Expr>,
): ModuleDecl {
  const facts = factsOf(m, unlikeSlots);
  const k = chain.length - 1;
  const lastLevel = chain[k]!;
  const regions = targets.map((t) => regionOf({ ...lastLevel, site: t.site }));
  const longest = regions.reduce((a, b) => (b.items.length > a.items.length ? b : a));
  const taps: Tap[] = targets.map((t, i) => ({
    at: regions[i]!.items.length,
    call: t.call,
    plan: t.plan,
  }));

  const slices: { kept: Map<number, Stmt>; needs: Needs; region: Region }[] = [];
  let paramSeed: Set<string> = new Set();
  let loadedSeed: Set<string> = new Set();
  const above = chain.map((level) => {
    const region = regionOf(level);
    return crossingOf(facts, region, level.call)(region.items.length, true);
  });
  for (let i = k; i >= 0; i--) {
    const level = chain[i]!;
    const region = i === k ? longest : regionOf(level);
    const loaded = loadedSeed;
    const seeds =
      i === k
        ? taps.map((t) => ({
            at: t.at,
            add: (needs: Needs) => {
              for (const o of operandsOf(t.call, t.plan)) addReads(facts, o, needs);
            },
          }))
        : [
            {
              at: region.items.length,
              add: (needs: Needs) => {
                const callee = chain[i + 1]!.fn;
                callee.params.forEach((p, pos) => {
                  if (!paramSeed.has(p.name)) return;
                  if (p.mode === 'inout') refuse({ kind: 'other' });
                  const arg = level.call.args[pos]!;
                  if (isStorageTexture(arg)) addTextureRead(facts, arg, loaded.has(p.name), needs);
                  else addReads(facts, arg, needs);
                });
              },
            },
          ];
    const here = crossingOf(facts, region, level.call);
    const s = sliceRegion(
      facts,
      region,
      seeds,
      (at, seeded) => above.slice(0, i).includes(true) || here(at, seeded),
    );
    if (i > 0 && s.needs.locals.size > 0) refuse({ kind: 'other' });
    slices[i] = { ...s, region };
    paramSeed = s.needs.params;
    loadedSeed = s.needs.loadedTextures;
  }

  const f0 = chain[0]!.fn;
  const names = new Names(namesOf(m, f0));
  const hoisted: Stmt[] = [];
  const handles = new Map<Call, Expr[]>();
  const early = new EarlyValues(facts, f0);
  let renamer = new Renamer(new Map(), new Map());
  for (let i = 0; i <= k; i++) {
    const level = chain[i]!;
    const { kept, needs, region } = slices[i]!;
    if (i === 0) {
      const written = localWrites(facts, [...kept.values()]);
      for (const n of needs.locals) {
        if (!written.has(n)) continue;
        const type = needs.types.get(n)!;
        const name = names.fresh(n);
        hoisted.push({ s: 'var', name, type, init: varref(n, type) });
        renamer.locals.set(n, varref(name, type));
      }
    } else {
      const params = new Map<string, Expr>();
      const into = chain[i - 1]!.call;
      level.fn.params.forEach((p, pos) => {
        if (!needs.params.has(p.name)) return;
        const arg = renamer.expr(into.args[pos]!);
        if (duplicable(arg)) params.set(p.name, arg);
        else {
          const name = names.fresh(p.name);
          hoisted.push({ s: 'let', name, expr: arg });
          params.set(p.name, varref(name, arg.type));
        }
      });
      renamer = new Renamer(new Map(), params);
    }
    for (const [n, type] of assignedWithoutDeclaration([...kept.values()])) {
      if (renamer.locals.has(n)) continue;
      const name = names.fresh(n);
      hoisted.push({ s: 'var', name, type });
      renamer.locals.set(n, varref(name, type));
    }
    for (let p = 0; p <= region.items.length; p++) {
      if (i === k) {
        for (const t of taps)
          if (t.at === p) handles.set(t.call, emitTap(t, renamer, names, hoisted));
      }
      const s = kept.get(p);
      if (s === undefined) continue;
      hoisted.push(emitStmt(s, renamer, names));
      if (i === 0) early.record(s, renamer.locals);
    }
  }

  const hoistStmt = chain[0]!.site.frames[chain[0]!.startFrame]!.block[chain[0]!.startIndex]!;
  const funcs = [...m.funcs];
  if (k === 0) {
    const replace = new Map<Expr, Expr>();
    for (const t of targets)
      replace.set(t.call, replacementOf(t.call, t.plan, handles.get(t.call)!));
    const body = rebuild(
      f0.body,
      { exprs: replace, values: early.byDeclaration },
      hoistStmt,
      hoisted,
      builtIfs,
    );
    funcs[funcs.indexOf(f0)] = { ...f0, body };
    return { ...m, funcs };
  }
  const extras = targets.flatMap((t) => handleTypes(t.call, t.plan).map((h) => ({ ...h, t })));
  let nextCall: { name: string; extraNames: string[] } | undefined;
  const copies: { of: FuncDecl; copy: FuncDecl }[] = [];
  for (let i = k; i >= 1; i--) {
    const fi = chain[i]!.fn;
    const local = new Names(namesOf(m, fi));
    const extraNames = extras.map((e) => local.fresh(e.base));
    const extraParams = extras.map((e, j) => ({ name: extraNames[j]!, type: e.type }));
    const paramRefs: Expr[] = extraParams.map((p) => ({ op: 'param', name: p.name, type: p.type }));
    const replace = new Map<Expr, Expr>();
    if (i === k) {
      let at = 0;
      for (const t of targets) {
        const n = handleTypes(t.call, t.plan).length;
        replace.set(t.call, replacementOf(t.call, t.plan, paramRefs.slice(at, at + n)));
        at += n;
      }
    } else {
      const c = chain[i]!.call;
      replace.set(c, { ...withoutDecl(c), fn: nextCall!.name, args: [...c.args, ...paramRefs] });
    }
    const name = freshFunctionName(m, funcs, fi.name);
    clones.add(name);
    const copy: FuncDecl = {
      ...fi,
      name,
      params: [...fi.params, ...extraParams],
      body: deepCopy(fi.body, replace, builtIfs),
    };
    copies.push({ of: fi, copy });
    nextCall = { name, extraNames };
  }
  const c1 = chain[0]!.call;
  const handleRefs = targets.flatMap((t) => handles.get(t.call)!);
  const replace = new Map<Expr, Expr>([
    [c1, { ...withoutDecl(c1), fn: nextCall!.name, args: [...c1.args, ...handleRefs] }],
  ]);
  funcs[funcs.indexOf(f0)] = {
    ...f0,
    body: rebuild(
      f0.body,
      { exprs: replace, values: early.byDeclaration },
      hoistStmt,
      hoisted,
      builtIfs,
    ),
  };
  for (const { of, copy } of copies) {
    const at = funcs.findIndex((f) => f.name === of.name);
    funcs.splice(at + 1, 0, copy);
  }
  return { ...m, funcs };
}

const withoutDecl = (c: Call): Call => {
  const { declRef: _declRef, ...rest } = c;
  return rest;
};

function freshFunctionName(m: ModuleDecl, funcs: readonly FuncDecl[], base: string): string {
  const used = new Set([...funcs.map((f) => f.name), ...namesOf(m, { ...funcs[0]!, body: [] })]);
  for (let n = 0; ; n++) {
    const name = `${base.replace(/_+$/, '')}_grad${n === 0 ? '' : String(n)}`;
    if (!used.has(name)) return name;
  }
}

function emitTap(t: Tap, r: Renamer, names: Names, out: Stmt[]): Expr[] {
  const bind = (base: string, expr: Expr): Expr => {
    const name = names.fresh(base);
    out.push({ s: 'let', name, expr });
    return varref(name, expr.type);
  };
  switch (t.plan.kind) {
    case 'derivative': {
      const arg = r.expr(t.call.args[0]!);
      return [bind('hoist_d', { op: 'call', type: t.call.type, fn: t.call.fn, args: [arg] })];
    }
    case 'grad': {
      const coord = r.expr(t.call.args[2]!);
      const c = duplicable(coord) ? coord : bind('hoist_c', coord);
      return [
        bind('hoist_gx', { op: 'call', type: coord.type, fn: 'dpdx', args: [c] }),
        bind('hoist_gy', { op: 'call', type: coord.type, fn: 'dpdy', args: [c] }),
      ];
    }
    case 'whole':
      return [
        bind('hoist_r', {
          op: 'call',
          type: t.call.type,
          fn: t.call.fn,
          args: t.call.args.map((a) => r.expr(a)),
        }),
      ];
  }
}
