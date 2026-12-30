// Implements: Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { Expression } from 'typescript/ast';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';
import { mustRunOnce } from '../../../core/passes/runs-once.js';
import { TS_CODES } from '../codes.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { absentLiteral } from '../optional.js';
import { isHelper } from '../optional/helpers.js';
import { isPlainValue } from '../sequence/late-defaults.js';
import { deferRefusal } from './deferred-refusals.js';
import { hasEffect, writesDirectly } from './hoist-order.js';
import type { Filling } from './optional-arguments.js';
import { peeking } from './peek.js';
import { pushDiag } from './push-diag.js';

export function holdsOp(x: Expr, ops: ReadonlySet<Expr['op']>): boolean {
  let found = false;
  eachExpr(x, (e) => {
    if (ops.has(e.op)) found = true;
  });
  return found;
}

const STATE_OPS: ReadonlySet<Expr['op']> = new Set(['call', 'varref', 'member', 'index', 'param']);

function isOwnName(name: string, scope: LoweringScope): boolean {
  const held = scope.resolveIr(name);
  return held !== undefined && (held.kind === 'local' || held.kind === 'param' || !held.mutable);
}

function readsChangeable(e: Expr, scope: LoweringScope): boolean {
  if (e.op === 'varref' || e.op === 'param') return !isOwnName(e.name, scope);
  if ((e.op === 'member' || e.op === 'index') && !isPlainValue(e.base.type)) return true;
  if (e.op === 'call' && e.declRef !== undefined && (!isHelper(e.declRef) || e.args.length === 0))
    return true;
  let found = false;
  mapChildren(e, (c) => {
    found ||= readsChangeable(c, scope);
    return c;
  });
  return found;
}

function bodyReads(body: readonly Stmt[], scope: LoweringScope): boolean {
  let found = false;
  for (const s of body)
    eachStmtExpr(s, (e) => {
      found ||= readsChangeable(e, scope);
    });
  return found;
}

function assigns(e: Expr, name: string, funcs: readonly FuncDecl[], seen: Set<FuncDecl>): boolean {
  let found = false;
  const inExpr = (x: Expr): void =>
    eachExpr(x, (c) => {
      if (c.op !== 'call') return;
      const callee = c.declRef ?? funcs.find((f) => f.name === c.fn);
      if (callee === undefined || seen.has(callee)) return;
      seen.add(callee);
      for (const s of callee.body) inStmt(s);
    });
  const inStmt = (s: Stmt): void => {
    found ||= s.s === 'assign' && s.target.op === 'varref' && s.target.name === name;
    eachStmtExpr(s, inExpr, inStmt);
  };
  inExpr(e);
  return found;
}

function bareObject(body: readonly Stmt[]): string | undefined {
  const [only, ...rest] = body;
  if (rest.length > 0 || only?.s !== 'return') return undefined;
  const value = only.expr;
  return value?.op === 'varref' && !isPlainValue(value.type) ? value.name : undefined;
}

const ANY_OBJECT = '';

function objectsMadeIn(callee: FuncDecl): ReadonlySet<string> {
  const names = new Set<string>();
  const inStmt = (s: Stmt): void => {
    if (s.s === 'var' && !isPlainValue(s.type)) names.add(s.name);
    if (s.s === 'let' && !isPlainValue(s.expr.type)) names.add(s.name);
    eachStmtExpr(s, () => undefined, inStmt);
  };
  callee.body.forEach(inStmt);
  return names;
}

function placesOf(e: Expr, funcs: readonly FuncDecl[]): ReadonlySet<string> {
  const places = new Set<string>();
  const seen = new Set<FuncDecl>();
  const inExpr = (x: Expr, own: ReadonlySet<string>): void =>
    eachExpr(x, (c) => {
      if ((c.op === 'varref' || c.op === 'param') && !own.has(c.name))
        places.add(isPlainValue(c.type) ? c.name : ANY_OBJECT);
      if (c.op !== 'call') return;
      const callee = c.declRef ?? funcs.find((f) => f.name === c.fn);
      if (callee === undefined || seen.has(callee)) return;
      seen.add(callee);
      const made = objectsMadeIn(callee);
      for (const s of callee.body) inStmt(s, made);
    });
  const inStmt = (s: Stmt, own: ReadonlySet<string>): void => {
    if (s.s === 'assign') inExpr(s.target, own);
    eachStmtExpr(
      s,
      (x) => inExpr(x, own),
      (inner) => inStmt(inner, own),
    );
  };
  inExpr(e, new Set());
  return places;
}

interface Later {
  readonly node: Expression;
  readonly lowered: FuncDecl | undefined;
  readonly reads: boolean;
  readonly object?: string | undefined;
}

function lowerLater(node: Expression, index: number, at: Filling): Later {
  const { scope, sourceFile } = at;
  const want = at.decl.params[index]?.type;
  const seen = peeking(scope, (unsaid) =>
    scope.withHoisting(true, () => {
      const mark = scope.hoistMark();
      const value = scope.lower.expression(node, sourceFile, scope, unsaid, want);
      if (value === undefined) return undefined;
      const body: Stmt[] = [...scope.takeHoisted(mark), { s: 'return', expr: value }];
      const lowered: FuncDecl = { name: '_later', params: [], ret: value.type, body };
      const reads = bodyReads(body, scope);
      return { node, lowered, reads, object: reads ? bareObject(body) : undefined };
    }),
  );
  return seen ?? { node, lowered: undefined, reads: hasEffect(node) };
}

const callOf = (decl: FuncDecl): Expr => ({
  op: 'call',
  type: decl.ret,
  fn: decl.name,
  args: [],
  declRef: decl,
});

function changes({ node, lowered }: Later, funcs: readonly FuncDecl[]): boolean {
  if (lowered === undefined) return hasEffect(node);
  return writesDirectly(node) || mustRunOnce(callOf(lowered), funcs);
}

export function refuseEarlyRead(at: Filling, fallback: Expr): void {
  if (!holdsOp(fallback, STATE_OPS) || at.later.length === 0) return;
  const later = at.later.map((node, i) => lowerLater(node, at.index + 1 + i, at));
  const runsAfter = at.decl.params.every((p) => isPlainValue(p.type));
  const literal = absentLiteral(at.arg) !== undefined;
  const name = at.decl.params[at.index]!.name;
  const text = (x: Expression): string => `"${x.getText(at.sourceFile)}"`;
  deferRefusal(at.sourceFile, at.arg, (funcs) => {
    const defaultChanges = !runsAfter && mustRunOnce(fallback, funcs);
    const sees = (l: Later): boolean =>
      l.object === undefined ? l.reads : assigns(fallback, l.object, funcs, new Set());
    const places = placesOf(fallback, funcs);
    const meets = ({ lowered }: Later): boolean =>
      lowered === undefined || [...placesOf(callOf(lowered), funcs)].some((p) => places.has(p));
    const unsafe = later.filter(
      (l) =>
        meets(l) &&
        ((defaultChanges && sees(l)) || ((!runsAfter || hasEffect(l.node)) && changes(l, funcs))),
    );
    if (unsafe.length === 0) return [];
    const first = literal ? [] : [at.arg];
    const moved = [...first, ...unsafe.map((l) => l.node)].map(text).join(' and ');
    const refusal: TsCompilerDiagnostic[] = [];
    pushDiag(
      refusal,
      at.sourceFile,
      at.arg,
      `The default of "${name}" of "${at.shown}" reads a value that a later argument may change, ` +
        `and it would be read before that argument runs: that is not supported yet (change 0162). ` +
        `Take ${moved} in a const first, in the written order.`,
      TS_CODES.UNSUPPORTED,
    );
    return refusal;
  });
}
