// Implements: Rule 1.3 (docs/language-design.md; traced in reqs/).
// Implements: Rule 11.27 (docs/language-design.md; traced in reqs/).

import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../ir/nodes.js';
import type { ShaderType } from '../../ir/types.js';
import { eachExpr, mapChildren, mapStmtExpr } from '../../ir/visit.js';
import { isPlaceholder } from '../../host-spelling.js';
import { constValue, type Env } from '../../passes/const-value.js';
import { comesFromModuleConstant } from '../../passes/constant-literals.js';
import { declaredNames } from '../../passes/kernel-lower-ir/names.js';
import { keyOf } from '../../passes/opt/expr-utils/key.js';

type Reader = 'rounds' | 'compares' | 'i32' | 'u32';

const LARGEST_CONVERTED: Readonly<Record<Reader, number>> = {
  rounds: Infinity,
  compares: Infinity,
  i32: 2147483520,
  u32: 4294967040,
};

const NO_CONSTS: Env['consts'] = new Map();
const RUN_TIME: ReadonlySet<Expr['op']> = new Set(['param', 'varref', 'externref', 'overrideref']);
const isF32 = (t: ShaderType): boolean => t.kind === 'scalar' && t.scalar === 'f32';

function isConstant(e: Expr): boolean {
  let constant = true;
  eachExpr(e, (x) => {
    constant &&=
      !RUN_TIME.has(x.op) && !(x.op === 'call' && (x.declRef !== undefined || isPlaceholder(x.fn)));
  });
  return constant;
}

function isAbstractFloat(e: Expr): boolean {
  if (!isF32(e.type)) return false;
  switch (e.op) {
    case 'lit':
      return true;
    case 'unop':
      return isAbstractFloat(e.a);
    case 'binop':
      return isAbstractFloat(e.a) && isAbstractFloat(e.b);
    case 'call':
      return (
        e.declRef === undefined &&
        e.fn !== 'f32' &&
        e.args.length > 0 &&
        isAbstractFloat(e.args[0]!) &&
        e.args.every((a) => (isF32(a.type) ? isAbstractFloat(a) : isConstant(a)))
      );
    case 'select':
      return isConstant(e.cond) && isAbstractFloat(e.ifTrue) && isAbstractFloat(e.ifFalse);
    default:
      return false;
  }
}

const holdsF32 = (e: Expr): boolean =>
  e.op !== 'lit' || !isF32(e.type) || Math.fround(e.value as number) === e.value;

const roundsOnce = (e: Expr): boolean =>
  e.op === 'call' && e.args.every((a) => a.op === 'lit' && holdsF32(a));

function hasOneValue(e: Expr, reader: Reader): boolean {
  const [wide, narrow] = [Number, Math.fround].map(
    (round) => constValue(e, { consts: NO_CONSTS, round })?.[0],
  );
  if (wide === undefined || narrow === undefined || wide !== wide)
    return reader === 'rounds' && roundsOnce(e);
  const held = Math.fround(narrow);
  if (reader === 'rounds') return Object.is(Math.fround(wide), held);
  return Object.is(wide, held) && held <= LARGEST_CONVERTED[reader];
}

function readerOf(e: Expr): Reader {
  if (e.op === 'compare' && isAbstractFloat(e.a) && isAbstractFloat(e.b)) return 'compares';
  const converts = e.op === 'call' && e.declRef === undefined && e.args.length === 1;
  return converts && (e.fn === 'i32' || e.fn === 'u32') ? e.fn : 'rounds';
}

type Bind = (literal: Expr) => Expr;

function settle(e: Expr, reader: Reader, bind: Bind): Expr {
  const roundsEachArm = e.op === 'select' && reader === 'rounds';
  if (isAbstractFloat(e) && !roundsEachArm)
    return comesFromModuleConstant(e) || hasOneValue(e, reader) ? e : atRunTime(e, bind);
  const child = readerOf(e);
  return mapChildren(e, (c) => settle(c, child, bind));
}

function atRunTime(e: Expr, bind: Bind): Expr {
  if (e.op === 'lit') return bind(e);
  let runs = false;
  mapChildren(e, (c) => {
    runs ||= isF32(c.type) && c.op !== 'lit';
    return c;
  });
  return mapChildren(e, (c) => {
    if (!isF32(c.type)) return settle(c, 'rounds', bind);
    if (c.op !== 'lit') return atRunTime(c, bind);
    if (runs) return c;
    runs = true;
    return bind(c);
  });
}

function typedFunction(f: FuncDecl, declared: ReadonlySet<string>): FuncDecl {
  const lets: Stmt[] = [];
  const bound = new Map<string, Expr>();
  let next = f.body.length;
  const bind: Bind = (literal) => {
    const known = bound.get(keyOf(literal));
    if (known !== undefined) return known;
    let name: string;
    do name = `_c${String(next++)}`;
    while (declared.has(name));
    lets.push({ s: 'let', name, expr: literal });
    const read: Expr = { op: 'varref', type: literal.type, name };
    bound.set(keyOf(literal), read);
    return read;
  };
  const stmt = (s: Stmt): Stmt => mapStmtExpr(s, (e) => settle(e, 'rounds', bind), stmt);
  const body = f.body.map(stmt);
  return lets.length === 0 ? f : { ...f, body: [...lets, ...body] };
}

export function typeConstantFloats(m: ModuleDecl): ModuleDecl {
  const declared = declaredNames(m);
  return { ...m, funcs: m.funcs.map((f) => typedFunction(f, declared)) };
}
