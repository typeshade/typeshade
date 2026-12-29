import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../../../core/ir/visit.js';
import { isMemoryName } from '../../../../core/passes/caller-memory.js';

export type HandleName = Expr & { op: 'varref' | 'param' | 'constref' };
export type FieldsOf = (t: ShaderType) => readonly string[] | undefined;

const isName = (e: Expr): e is HandleName =>
  e.op === 'varref' || e.op === 'param' || e.op === 'constref';

const isPart = (e: Expr): e is Expr & { op: 'member' | 'index' } =>
  e.op === 'member' || e.op === 'index';

const holdsCall = (e: Expr): boolean => {
  let found = false;
  eachExpr(e, (x) => {
    found ||= x.op === 'call';
  });
  return found;
};

export class HandleRoots {
  private readonly values = new Map<string, Expr[]>();
  private readonly fixed = new Set<string>();
  private readonly changed = new Set<string>();

  constructor(
    f: FuncDecl,
    private readonly fieldsOf: FieldsOf,
  ) {
    f.body.forEach((s) => this.collect(s));
  }

  isLocal(name: string): boolean {
    return this.values.has(name) || this.fixed.has(name);
  }

  rootOf(e: Expr, open: ReadonlySet<string> = new Set()): HandleName | undefined {
    if (isPart(e)) {
      const part = this.partOf(e);
      return part && this.rootOf(part, open);
    }
    if (e.op === 'call') return this.returnedBy(e, open);
    if (!isName(e)) return undefined;
    if (!this.isLocal(e.name)) return this.changed.has(e.name) ? undefined : e;
    if (this.fixed.has(e.name)) return undefined;
    const inner = new Set(open).add(e.name);
    const given = this.values.get(e.name)!.filter((v) => !(isName(v) && inner.has(v.name)));
    const [first, ...rest] = given.map((v) => this.rootOf(v, inner));
    return rest.every((r) => r?.name === first?.name) ? first : undefined;
  }

  private collect(s: Stmt, isHeader = false): void {
    if (s.s === 'let') this.give(s.name, s.expr, isHeader);
    if (s.s === 'var') this.give(s.name, s.init, isHeader);
    if (s.s === 'assign' || s.s === 'assignOp') {
      const root = this.assigned(s.target);
      if (root !== undefined) this.changed.add(root);
      if (s.target.op === 'varref' && isMemoryName(s.target.type))
        this.give(s.target.name, s.expr, isHeader);
    }
    const headers = s.s === 'for' ? [s.init, s.update] : [];
    eachStmtExpr(
      s,
      () => {},
      (inner) => this.collect(inner, headers.includes(inner)),
    );
  }

  private give(name: string, value: Expr | undefined, isHeader: boolean): void {
    if (isHeader) this.fixed.add(name);
    const values = this.values.get(name) ?? [];
    this.values.set(name, value === undefined ? values : [...values, value]);
  }

  private assigned(target: Expr): string | undefined {
    if (isPart(target)) return this.assigned(target.base);
    return isName(target) ? target.name : undefined;
  }

  private partOf(e: Expr & { op: 'member' | 'index' }): Expr | undefined {
    const base = isPart(e.base) ? this.partOf(e.base) : e.base;
    const holder = base && this.holderOf(base);
    if (holder?.op !== 'construct') return undefined;
    if (e.op === 'member') return holder.args[this.fieldsOf(holder.type)?.indexOf(e.field) ?? -1];
    const isElement = holder.type.kind === 'array' && e.idx.op === 'lit';
    return isElement ? holder.args[Number(e.idx.value)] : undefined;
  }

  private holderOf(e: Expr): Expr | undefined {
    if (e.op !== 'varref') return e;
    const values = this.values.get(e.name);
    const isOne = values?.length === 1 && !this.changed.has(e.name) && !this.fixed.has(e.name);
    return isOne ? this.holderOf(values[0]!) : undefined;
  }

  private returnedBy(x: Expr & { op: 'call' }, open: ReadonlySet<string>): HandleName | undefined {
    const [only, ...more] = x.declRef?.body ?? [];
    if (only?.s !== 'return' || more.length > 0 || x.args.some(holdsCall)) return undefined;
    const given = only.expr;
    if (given === undefined || !isName(given)) return undefined;
    const at = x.declRef!.params.findIndex((p) => p.name === given.name);
    if (at < 0) return given;
    return x.args[at] && this.rootOf(x.args[at], open);
  }
}
