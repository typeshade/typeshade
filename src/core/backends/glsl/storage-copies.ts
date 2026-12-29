import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../ir/index.js';
import { u32T } from '../../ir/index.js';
import { mapChildren, mapStmtExpr } from '../../ir/visit.js';
import { freshLocal } from './fresh-local.js';
import { glslDeclaredNames } from './moved-locals.js';
import { markMade } from '../../ir/made.js';

type ArrayBinding = ModuleDecl['bindings'][number] & {
  readonly type: { readonly kind: 'array'; readonly size: number };
};

const isCopyable = (b: ModuleDecl['bindings'][number]): b is ArrayBinding =>
  b.space === 'storage' &&
  b.access !== 'read_write' &&
  b.type.kind === 'array' &&
  b.type.size !== undefined &&
  b.type.sizeOverride === undefined;

function copyFunction(b: ArrayBinding, name: string): FuncDecl {
  const counter = freshLocal('i', [b.name]);
  const result = freshLocal('xs', [b.name]);
  const i: Expr = { op: 'varref', type: u32T, name: counter };
  const u32 = (value: number): Expr => ({ op: 'lit', type: u32T, value });
  const copy: Expr = { op: 'varref', type: b.type, name: result };
  const source: Expr = { op: 'varref', type: b.type, name: b.name };
  const at = (base: Expr): Expr => ({ op: 'index', type: b.type.elem, base, idx: i });
  return {
    name,
    params: [],
    ret: b.type,
    body: [
      { s: 'var', name: result, type: b.type },
      {
        s: 'for',
        init: { s: 'var', name: counter, type: u32T, init: u32(0) },
        cond: {
          op: 'compare',
          type: { kind: 'scalar', scalar: 'bool' },
          cop: '<',
          a: i,
          b: u32(b.type.size),
        },
        update: { s: 'assignOp', target: i, bop: '+', expr: u32(1) },
        body: [{ s: 'assign', target: at(copy), expr: at(source) }],
      },
      { s: 'return', expr: copy },
    ],
  };
}

export function copyStorageByElement(m: ModuleDecl): ModuleDecl {
  const copyable = new Map(m.bindings.filter(isCopyable).map((b) => [b.name, b]));
  if (copyable.size === 0) return m;
  const taken = [...glslDeclaredNames(m)];
  const made = new Map<string, FuncDecl>();
  const copyOf = (b: ArrayBinding): FuncDecl => {
    const known = made.get(b.name);
    if (known !== undefined) return known;
    const name = freshLocal(`${b.name}_copy`, taken);
    taken.push(name);
    const fn = markMade(copyFunction(b, name));
    made.set(b.name, fn);
    return fn;
  };
  const place = (e: Expr): Expr => {
    if (e.op === 'index') return { ...e, base: place(e.base), idx: value(e.idx) };
    if (e.op === 'member') return { ...e, base: place(e.base) };
    return e.op === 'varref' ? e : value(e);
  };
  const value = (e: Expr): Expr => {
    if (e.op === 'index' || e.op === 'member') return place(e);
    const b = e.op === 'varref' && e.type.kind === 'array' ? copyable.get(e.name) : undefined;
    if (b === undefined) return mapChildren(e, value);
    const fn = copyOf(b);
    return { op: 'call', type: b.type, fn: fn.name, args: [], declRef: fn };
  };
  const stmt = (s: Stmt): Stmt => mapStmtExpr(s, value, stmt);
  const funcs = m.funcs.map((f) => ({ ...f, body: f.body.map(stmt) }));
  return made.size === 0 ? m : { ...m, funcs: [...made.values(), ...funcs] };
}
