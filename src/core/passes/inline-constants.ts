import type { ConstDecl, Expr, ModuleDecl, ShaderType, Stmt } from '../ir/index.js';
import { eachExpr, eachStmtExpr, mapChildren } from '../ir/visit.js';
import { typingOperands } from './abstract-type.js';
import { isSettledRight, settledRight } from '../backends/glsl-int.js';
import { mapExpr, mapStmt } from './opt/ir-transform.js';
import { attributeNames, isReadOutside } from './drop-unread-constants.js';
import { declaredNamesDeep } from './inline-linear.js';

export interface ConstantSpelling {
  readonly wgsl: boolean;
  readonly aliasedTypes: boolean;
  readonly literal: (value: number | boolean, type: ShaderType) => string;
}

interface Written {
  readonly value: number | boolean;
  readonly type: ShaderType;
  readonly scalar: 'bool' | 'i32' | 'u32' | 'f32';
  readonly abstract: boolean;
}

const GLSL_NAMES = {
  bool: 'bool',
  i32: 'int',
  u32: 'uint',
  f32: 'float',
} as const;

const I32_MIN = -2147483648;

function writtenValue(c: ConstDecl): Written | undefined {
  if (c.type.kind !== 'scalar') return undefined;
  const { scalar } = c.type;
  if (scalar !== 'bool' && scalar !== 'i32' && scalar !== 'u32' && scalar !== 'f32')
    return undefined;
  const e = c.valueExpr;
  let value: number | boolean | undefined;
  if (e === undefined) value = c.wgslValue;
  else if (e.op === 'lit') value = e.value;
  else if (e.op === 'unop' && e.a.op === 'lit' && typeof e.a.value === 'number') value = -e.a.value;
  if (value === undefined || value === I32_MIN) return undefined;
  return {
    value,
    type: c.type,
    scalar,
    abstract: scalar === 'i32' || scalar === 'f32',
  };
}

function namesReadOutsideBodies(m: ModuleDecl): Set<string> {
  const out = new Set(attributeNames(m));
  const visit = (e: Expr): void =>
    eachExpr(e, (part) => {
      if (part.op === 'constref' || part.op === 'varref') out.add(part.name);
    });
  for (const c of m.consts) if (c.valueExpr !== undefined) visit(c.valueExpr);
  for (const v of m.vars ?? []) if (v.init !== undefined) visit(v.init);
  return out;
}

function computedFrom(e: Expr, userFns: ReadonlySet<string>): readonly Expr[] | undefined {
  switch (e.op) {
    case 'compare':
      return [e.a, e.b];
    case 'call':
      return userFns.has(e.fn) ? undefined : e.args;
    case 'select':
      return [e.ifFalse, e.ifTrue];
    default:
      return typingOperands(e);
  }
}

function isAbstract(
  e: Expr,
  values: ReadonlyMap<string, Written>,
  userFns: ReadonlySet<string>,
): boolean {
  if (e.op === 'constref') return values.get(e.name)?.abstract === true;
  if (e.op === 'lit')
    return e.type.kind === 'scalar' && (e.type.scalar === 'i32' || e.type.scalar === 'f32');
  return computedFrom(e, userFns)?.every((a) => isAbstract(a, values, userFns)) ?? false;
}

function typedByItsConstants(
  m: ModuleDecl,
  values: ReadonlyMap<string, Written>,
): ReadonlySet<string> {
  const userFns = new Set(m.funcs.map((f) => f.name));
  const out = new Set<string>();
  const judge = (e: Expr): void =>
    eachExpr(e, (part) => {
      const operands = part.op === 'unop' ? undefined : computedFrom(part, userFns);
      if (operands === undefined || !operands.every((a) => isAbstract(a, values, userFns))) return;
      for (const operand of operands)
        eachExpr(operand, (x) => {
          if (x.op === 'constref') out.add(x.name);
        });
    });
  for (const f of m.funcs) for (const s of f.body) eachStmtExpr(s, judge);
  return out;
}

const isFloatType = (t: ShaderType): boolean =>
  (t.kind === 'scalar' && t.scalar === 'f32') || (t.kind === 'vec' && t.elem === 'f32');

function operandCopies(e: Expr, wgsl: boolean): number {
  if (e.op === 'call' && e.fn === 'mod' && e.declRef === undefined) return wgsl ? 2 : 1;
  if (wgsl) return 1;
  if (e.op === 'binop' && e.bop === '%' && isFloatType(e.a.type)) return 2;
  if (e.op === 'select' && e.type.kind === 'vec' && e.type.elem !== 'f32') return e.type.n;
  return 1;
}

function assignCopies(
  s: Extract<Stmt, { readonly s: 'assignOp' }>,
  wgsl: boolean,
): { readonly target: number; readonly expr: number } {
  if (wgsl) return { target: 1, expr: 1 };
  if (s.bop === '%' && isFloatType(s.target.type)) return { target: 3, expr: 2 };
  const helped = s.bop === '/' || s.bop === '%' || s.bop === '<<' || s.bop === '>>';
  return { target: helped ? 2 : 1, expr: 1 };
}

function printedReads(
  m: ModuleDecl,
  wgsl: boolean,
): {
  uses: Map<string, number>;
  otherReads: Set<string>;
} {
  const uses = new Map<string, number>();
  const otherReads = new Set<string>();
  for (const f of m.funcs) {
    const local = declaredNamesDeep(f.body);
    for (const p of f.params) local.add(p.name);
    const read = (e: Expr, times: number): void => {
      if (e.op === 'constref') uses.set(e.name, (uses.get(e.name) ?? 0) + times);
      else if ((e.op === 'varref' || e.op === 'param') && !local.has(e.name))
        otherReads.add(e.name);
      const each = times * operandCopies(e, wgsl);
      mapChildren(e, (child) => {
        read(child, each);
        return child;
      });
    };
    const walk = (s: Stmt): void => {
      if (s.s !== 'assignOp') return eachStmtExpr(s, (e) => read(e, 1), walk);
      const copies = assignCopies(s, wgsl);
      read(s.target, copies.target);
      read(s.expr, copies.expr);
    };
    for (const s of f.body) walk(s);
  }
  return { uses, otherReads };
}

function isShorterWritten(
  name: string,
  w: Written,
  uses: number,
  spelling: ConstantSpelling,
): boolean {
  const literal = spelling.literal(w.value, w.type);
  const type = spelling.aliasedTypes ? 'T' : spelling.wgsl ? w.scalar : GLSL_NAMES[w.scalar];
  const declaration = spelling.wgsl
    ? `const ${name}:${type}=${literal};`
    : `const ${type} ${name}=${literal};`;
  const atUse = literal.length + (literal.startsWith('-') ? 2 : 0);
  return uses * atUse < declaration.length + uses * name.length;
}

function holdsPlaceholder(m: ModuleDecl): boolean {
  let found = false;
  const walk = (s: Stmt): void => {
    if (s.s === 'placeholder') found = true;
    else eachStmtExpr(s, () => undefined, walk);
  };
  for (const f of m.funcs) for (const s of f.body) walk(s);
  return found;
}

export function writeShortConstants(m: ModuleDecl, spelling: ConstantSpelling): ModuleDecl {
  if (m.consts.length === 0 || isReadOutside(m) || holdsPlaceholder(m)) return m;
  const values = new Map<string, Written>();
  const kept = namesReadOutsideBodies(m);
  const { uses, otherReads } = printedReads(m, spelling.wgsl);
  for (const c of m.consts) {
    const w = writtenValue(c);
    const count = uses.get(c.name) ?? 0;
    if (w === undefined || count === 0 || kept.has(c.name) || otherReads.has(c.name)) continue;
    if (isShorterWritten(c.name, w, count, spelling)) values.set(c.name, w);
  }
  if (spelling.wgsl) for (const name of typedByItsConstants(m, values)) values.delete(name);
  if (values.size === 0) return m;
  const write = (e: Expr): Expr => {
    const w = e.op === 'constref' ? values.get(e.name) : undefined;
    if (w === undefined) return e;
    const literal: Expr = { op: 'lit', type: w.type, value: w.value };
    return isSettledRight(e) ? settledRight(literal) : literal;
  };
  return {
    ...m,
    consts: m.consts.filter((c) => !values.has(c.name)),
    funcs: m.funcs.map((f) => ({
      ...f,
      body: f.body.map((s) => mapStmt(s, (e) => mapExpr(e, write))),
    })),
  };
}
