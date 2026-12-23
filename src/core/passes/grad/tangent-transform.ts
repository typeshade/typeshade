import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../ir/nodes.js';
import { plainParam } from './plain-param.js';
import type { ShaderType } from '../../ir/types.js';
import { isKnownIntrinsic } from '../../intrinsics.js';
import { add, bin, call, neg, sub, zero } from './expr-constructors.js';
import { refuse, shown } from './refusal.js';
import { StoredPlaces, moduleNames, refusedSecondWrite, setBack } from './stored-places.js';
import { RULES, collectNames, isDiffType, retarget, rootOf } from './tangent-types.js';

export class GradContext {
  readonly generated: FuncDecl[] = [];
  private readonly funcs: Map<string, FuncDecl>;
  private readonly jvpNames = new Map<string, string>();
  private readonly inProgress = new Set<string>();
  readonly stored: StoredPlaces;
  readonly moduleNames: ReadonlySet<string>;

  constructor(
    m: ModuleDecl,
    private readonly taken: Set<string>,
  ) {
    this.funcs = new Map(m.funcs.map((g) => [g.name, g]));
    this.stored = new StoredPlaces(m);
    this.moduleNames = moduleNames(m);
  }

  transform(f: FuncDecl, env: Map<string, Expr | null>): Stmt[] {
    for (const p of f.params) {
      if (p.mode === 'inout' && env.get(p.name) != null)
        throw refuse(
          `"${f.name}" takes "${p.name}" by reference, which grad cannot differentiate through`,
        );
    }
    const names = new Set<string>(f.params.map((p) => p.name));
    collectNames(f.body, names);
    return new FnTransform(this, f, env, names).stmts(f.body);
  }

  callee(e: Extract<Expr, { op: 'call' }>): FuncDecl | undefined {
    if (e.declRef === undefined && isKnownIntrinsic(e.fn)) return undefined;
    return this.funcs.get(e.fn);
  }

  jvpOf(g: FuncDecl): string {
    const done = this.jvpNames.get(g.name);
    if (done !== undefined) return done;
    if (this.inProgress.has(g.name))
      throw refuse(`"${g.name}" calls itself; grad differentiates non-recursive functions only`);
    if (!isDiffType(g.ret))
      throw refuse(
        `"${g.name}" returns ${shown(g.ret)} and is called with an argument that depends on the parameter; grad differentiates through a function that returns f32, an f32 vector or an f32 matrix`,
      );
    this.inProgress.add(g.name);
    let name = `${g.name}_jvp`;
    for (let i = 2; this.taken.has(name); i++) name = `${g.name}_jvp${i}`;
    this.taken.add(name);
    const params: FuncDecl['params'][number][] = g.params.map(plainParam);
    const env = new Map<string, Expr | null>();
    const used = new Set(g.params.map((p) => p.name));
    collectNames(g.body, used);
    for (const p of g.params) {
      if (!isDiffType(p.type)) {
        env.set(p.name, null);
        continue;
      }
      let t = `d_${p.name}`;
      for (let i = 2; used.has(t) || this.moduleNames.has(t); i++) t = `d_${p.name}${i}`;
      used.add(t);
      params.push({ name: t, type: p.type });
      env.set(p.name, { op: 'param', type: p.type, name: t });
    }
    const body = this.transform(g, env);
    const decl: FuncDecl = {
      name,
      params,
      ret: g.ret,
      body,
      ...(g.allowEarlyReturn !== undefined ? { allowEarlyReturn: g.allowEarlyReturn } : {}),
      ...(g.lintDisable !== undefined ? { lintDisable: g.lintDisable } : {}),
    };
    this.generated.push(decl);
    this.jvpNames.set(g.name, name);
    this.stored.derived(name, g.name);
    this.inProgress.delete(g.name);
    return name;
  }
}

class FnTransform {
  constructor(
    private readonly ctx: GradContext,
    private readonly f: FuncDecl,
    private readonly env: Map<string, Expr | null>,
    private readonly names: Set<string>,
  ) {}

  private fresh(base: string): string {
    let n = `d_${base}`;
    for (let i = 2; this.names.has(n) || this.ctx.moduleNames.has(n); i++) n = `d_${base}${i}`;
    this.names.add(n);
    return n;
  }

  stmts(body: readonly Stmt[]): Stmt[] {
    const out: Stmt[] = [];
    for (const s of body) this.stmt(s, out);
    return out;
  }

  private stmt(s: Stmt, out: Stmt[]): void {
    switch (s.s) {
      case 'let': {
        const t = this.d(s.expr);
        if (t === null) {
          out.push(s);
          this.env.set(s.name, null);
          return;
        }
        const name = this.fresh(s.name);
        out.push(...this.both(s, { s: 'let', name, expr: t }, t, s.expr));
        this.env.set(s.name, { op: 'varref', type: s.expr.type, name });
        return;
      }
      case 'var': {
        if (!isDiffType(s.type)) {
          out.push(s);
          if (s.init !== undefined) this.refuseCarrier(s.init, s.name, s.type);
          this.env.set(s.name, null);
          return;
        }
        const name = this.fresh(s.name);
        const init = s.init !== undefined ? this.d(s.init) : null;
        const tangent: Stmt = { s: 'var', name, type: s.type, init: init ?? zero(s.type) };
        out.push(...this.both(s, tangent, init, s.init));
        this.env.set(s.name, { op: 'varref', type: s.type, name });
        return;
      }
      case 'assign':
      case 'assignOp': {
        this.ctx.stored.refuseInside(this.f.name, s.target, this.names);
        if (s.s === 'assignOp' && this.isApart(s.expr, s.target)) {
          const name = this.fresh('value');
          this.stmt({ s: 'let', name, expr: s.expr }, out);
          this.stmt({ ...s, expr: { op: 'varref', type: s.expr.type, name } }, out);
          return;
        }
        const value: Expr =
          s.s === 'assign'
            ? s.expr
            : { op: 'binop', type: s.target.type, bop: s.bop, a: s.target, b: s.expr };
        const t = this.d(value);
        const root = rootOf(s.target);
        const tangent = root !== undefined ? this.env.get(root) : undefined;
        if (tangent !== undefined && tangent !== null && tangent.op !== 'param') {
          const target = retarget(s.target, tangent);
          const step: Stmt = { s: 'assign', target, expr: t ?? zero(s.target.type) };
          out.push(...(this.setsBack(step, t, value) ?? [step]));
        } else if (t !== null) {
          throw refuse(
            `"${this.f.name}" writes a value that depends on the parameter to ${root !== undefined ? `"${root}"` : 'a location'}, which is ${this.describeCarrier(root)}; grad carries a derivative through f32, float-vector and float-matrix locals only`,
          );
        }
        out.push(s);
        return;
      }
      case 'if':
        out.push({
          ...s,
          arms: s.arms.map((a) => ({ cond: a.cond, body: this.stmts(a.body) })),
          ...(s.elseBody !== undefined ? { elseBody: this.stmts(s.elseBody) } : {}),
        });
        return;
      case 'for': {
        const init = this.stmts([s.init]);
        const update = this.stmts([s.update]);
        if (init.length !== 1 || update.length !== 1)
          throw refuse(
            `"${this.f.name}" has a loop whose counter is a float; grad differentiates a loop over an integer counter — count with an i32 and derive the float from it`,
          );
        out.push({ ...s, init: init[0]!, update: update[0]!, body: this.stmts(s.body) });
        return;
      }
      case 'switch':
        out.push({
          ...s,
          cases: s.cases.map((c) => ({ values: c.values, body: this.stmts(c.body) })),
          ...(s.defaultBody !== undefined ? { defaultBody: this.stmts(s.defaultBody) } : {}),
        });
        return;
      case 'return': {
        if (s.expr === undefined) {
          out.push(s);
          return;
        }
        const t = this.d(s.expr);
        if (t !== null) this.refuseNested(s.expr);
        out.push({ s: 'return', expr: t ?? zero(s.expr.type) });
        return;
      }
      case 'call': {
        const e = s.expr;
        if (
          e.op === 'call' &&
          this.ctx.callee(e) !== undefined &&
          e.args.some((a) => this.d(a) !== null)
        )
          throw refuse(
            `"${this.f.name}" calls "${e.fn}" as a statement with an argument that depends on the parameter; grad differentiates a call's returned value, so use it in an expression`,
          );
        out.push(s);
        return;
      }
      case 'break':
      case 'continue':
      case 'discard':
        out.push(s);
        return;
      case 'raw':
      case 'placeholder':
        throw refuse(`"${this.f.name}" contains a ${s.s} statement, which grad cannot read`);
    }
  }

  private both(primal: Stmt, tangent: Stmt, value: Expr | null, of?: Expr): Stmt[] {
    const first = this.setsBack(tangent, value, of);
    return first === undefined ? [primal, tangent] : [...first, primal];
  }

  private setsBack(tangent: Stmt, value: Expr | null, of?: Expr): Stmt[] | undefined {
    if (value === null || of === undefined) return undefined;
    this.refuseNested(of);
    const stores = this.ctx.stored.of(value, this.names);
    if (stores.calls.length === 0) return undefined;
    if (stores.beyond.length > 0) throw refusedSecondWrite(this.f.name, stores);
    const { held, restore } = setBack(stores, ({ ref }) => this.fresh(`kept_${ref.name}`));
    const kept = held.map(({ ref, copy }): Stmt => ({ s: 'let', name: copy.name, expr: ref }));
    return [...kept, tangent, ...restore];
  }

  private refuseNested(e: Expr): void {
    if (!this.ctx.stored.isWholeCall(e, this.names))
      this.ctx.stored.refuseInside(this.f.name, e, this.names);
  }

  private isApart(e: Expr, target: Expr): boolean {
    const root = rootOf(target);
    return (
      this.ctx.stored.isWholeCall(e, this.names) &&
      this.ctx.stored.of(e, this.names).places.every(({ ref }) => ref.name !== root)
    );
  }

  private describeCarrier(root: string | undefined): string {
    if (root === undefined) return 'not a local';
    if (!this.env.has(root)) return 'a module variable or a binding';
    return 'a struct, an array or a parameter';
  }

  private refuseCarrier(e: Expr, name: string, type: ShaderType): void {
    if (this.d(e) !== null)
      throw refuse(
        `"${this.f.name}" stores a value that depends on the parameter in "${name}", a ${shown(type)}; grad carries a derivative through f32, float-vector and float-matrix values only`,
      );
  }

  d(e: Expr): Expr | null {
    switch (e.op) {
      case 'lit':
      case 'constref':
      case 'overrideref':
      case 'externref':
      case 'compare':
      case 'logical':
        return null;
      case 'param':
      case 'varref':
        return isDiffType(e.type) ? (this.env.get(e.name) ?? null) : null;
      case 'binop':
        return this.binop(e);
      case 'unop': {
        const a = this.d(e.a);
        return a === null ? null : neg(a);
      }
      case 'call':
        return this.call(e);
      case 'member': {
        if (!isDiffType(e.type)) return null;
        const b = this.d(e.base);
        return b === null ? null : { ...e, base: b };
      }
      case 'index': {
        if (!isDiffType(e.type)) return null;
        const b = this.d(e.base);
        return b === null ? null : { ...e, base: b };
      }
      case 'construct': {
        const ts = e.args.map((a) => this.d(a));
        if (ts.every((t) => t === null)) return null;
        if (!isDiffType(e.type))
          throw refuse(
            `"${this.f.name}" builds a ${shown(e.type)} from a value that depends on the parameter; grad carries a derivative through f32, float-vector and float-matrix values only`,
          );
        return { ...e, args: e.args.map((a, i) => ts[i] ?? zero(a.type)) };
      }
      case 'select': {
        const t = this.d(e.ifTrue);
        const f = this.d(e.ifFalse);
        if (t === null && f === null) return null;
        return { ...e, ifTrue: t ?? zero(e.type), ifFalse: f ?? zero(e.type) };
      }
      case 'matchExpr': {
        const cs = e.cases.map(([v, x]) => [v, this.d(x)] as const);
        const dflt = this.d(e.default);
        if (dflt === null && cs.every(([, x]) => x === null)) return null;
        return {
          ...e,
          cases: cs.map(([v, x]) => [v, x ?? zero(e.type)] as const),
          default: dflt ?? zero(e.type),
        };
      }
    }
  }

  private binop(e: Extract<Expr, { op: 'binop' }>): Expr | null {
    if (!isDiffType(e.type)) return null;
    const da = this.d(e.a);
    const db = this.d(e.b);
    if (da === null && db === null) return null;
    const T = e.type;
    switch (e.bop) {
      case '+':
        return add(da, db, T);
      case '-':
        return sub(da, db, T);
      case '*':
        return add(
          da === null ? null : bin('*', da, e.b, T),
          db === null ? null : bin('*', e.a, db, T),
          T,
        );
      case '/':
        return sub(
          da === null ? null : bin('/', da, e.b, T),
          db === null ? null : bin('/', bin('*', e.a, db, T), bin('*', e.b, e.b, e.b.type), T),
          T,
        );
      case '%':
        return sub(
          da,
          db === null ? null : bin('*', db, call('trunc', [bin('/', e.a, e.b, T)], T), T),
          T,
        );
      default:
        return null;
    }
  }

  private call(e: Extract<Expr, { op: 'call' }>): Expr | null {
    const ts = e.args.map((a) => this.d(a));
    if (ts.every((t) => t === null)) return null;
    if (!isDiffType(e.type)) return null;
    const g = this.ctx.callee(e);
    if (g !== undefined) {
      const name = this.ctx.jvpOf(g);
      const tangents = g.params.flatMap((p, i) =>
        isDiffType(p.type) ? [ts[i] ?? zero(p.type)] : [],
      );
      return call(name, [...e.args, ...tangents], e.type);
    }
    const rule = RULES[e.fn];
    if (rule === undefined)
      throw refuse(
        `"${this.f.name}" passes a value that depends on the parameter to ${e.fn}(), which has no derivative rule`,
      );
    return rule(e.args, ts, e.type);
  }
}
