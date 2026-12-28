import type { Expr, ModuleDecl, Stmt } from '../ir/index.js';
import { isExternFn, type ExternDecl } from '../ir/host-functions.js';
import { eachStmtExpr, mapChildren, mapStmtExpr } from '../ir/visit.js';
import { UnsupportedFeatureError } from '../backend.js';
import {
  authoredOf,
  hostSpelling,
  isIdentifierShaped,
  isPlaceholder,
  placeholder,
  type HostTarget,
} from '../host-spelling.js';
import { GLSL_WRITER_OWNED, unspellable } from '../reserved-words.js';
import { inheritSpellings } from '../spelling-plan.js';

function assertSpellable(externs: readonly ExternDecl[], target: HostTarget): void {
  const bySpelling = new Map<string, string>();
  for (const x of externs) {
    const name = authoredOf(x.name);
    const spelled = hostSpelling(x, target);
    const derived = x.spelling?.[target] === undefined && isIdentifierShaped(spelled);
    if (derived && unspellable(target, spelled)) {
      throw new UnsupportedFeatureError(
        `${target}: the host symbol "${name}" has a name this target cannot spell, also with "_" after it`,
      );
    }
    if (target === 'glsl' && GLSL_WRITER_OWNED.has(spelled)) {
      throw new UnsupportedFeatureError(
        `glsl: the host symbol "${name}" has a name the GLSL writer declares itself, which is not supported yet`,
      );
    }
    const other = bySpelling.get(spelled);
    if (other !== undefined && other !== name) {
      throw new UnsupportedFeatureError(
        `${target}: host symbols "${other}" and "${name}" are both spelled "${spelled}"; rename one of them`,
      );
    }
    bySpelling.set(spelled, name);
  }
}

function renamer(
  fns: ReadonlyMap<string, string>,
  vars: ReadonlyMap<string, string>,
): (e: Expr) => Expr {
  const done = new Map<Expr, Expr>();
  const rename = (e: Expr): Expr => {
    const seen = done.get(e);
    if (seen !== undefined) return seen;
    let changed = false;
    const kids = mapChildren(e, (c) => {
      const next = rename(c);
      changed ||= next !== c;
      return next;
    });
    let out = changed ? kids : e;
    if (out.op === 'call' && out.host === true && fns.has(out.fn))
      out = { ...out, fn: fns.get(out.fn)! };
    else if (out.op === 'externref' && vars.has(out.name))
      out = { ...out, name: vars.get(out.name)! };
    done.set(e, out);
    return out;
  };
  return rename;
}

export function isolateHostSymbols(m: ModuleDecl, target?: HostTarget): ModuleDecl {
  const externs = m.externs ?? [];
  if (externs.every((x) => isPlaceholder(x.name))) return m;
  if (target !== undefined) assertSpellable(externs, target);
  const fns = new Map<string, string>();
  const vars = new Map<string, string>();
  const next = externs.map((x): ExternDecl => {
    const spelling = {
      wgsl: hostSpelling(x, 'wgsl'),
      glsl: hostSpelling(x, 'glsl'),
    };
    const name = placeholder(x.name, target === undefined ? undefined : spelling[target]);
    (isExternFn(x) ? fns : vars).set(x.name, name);
    return { ...x, name, spelling };
  });
  const rename = renamer(fns, vars);
  const stmt = (s: Stmt): Stmt => mapStmtExpr(s, rename, stmt);
  return inheritSpellings(
    {
      ...m,
      externs: next,
      consts: m.consts.map((c) =>
        c.valueExpr === undefined ? c : { ...c, valueExpr: rename(c.valueExpr) },
      ),
      ...(m.vars === undefined
        ? {}
        : {
            vars: m.vars.map((v) => (v.init === undefined ? v : { ...v, init: rename(v.init) })),
          }),
      funcs: m.funcs.map((f) => ({ ...f, body: f.body.map(stmt) })),
    },
    m,
  );
}

export function hostUses(funcs: ModuleDecl['funcs']): ReadonlySet<string> {
  const used = new Set<string>();
  const visit = (e: Expr): Expr => {
    if (e.op === 'call' && isPlaceholder(e.fn)) used.add(e.fn);
    if (e.op === 'externref' && isPlaceholder(e.name)) used.add(e.name);
    return mapChildren(e, visit);
  };
  for (const f of funcs) for (const s of f.body) eachStmtExpr(s, visit);
  return used;
}
