import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../ir/nodes.js';
import type { ShaderType } from '../ir/types.js';
import { isKnownIntrinsic } from '../intrinsics.js';
import { gradReverse } from './grad-reverse.js';
import { add, bin, call, lit, neg, sub, zero } from './grad/expr-constructors.js';
import { refuse, shown } from './grad/refusal.js';
import { RULES, collectNames, isDiffType, retarget, rootOf } from './grad/tangent-types.js';

export { refuse };

/** Options for {@link grad}.
 *
 *  Exported from `typeshade`. */
export interface GradOptions {
  /** The name of the generated function. Defaults to `<fn>_d_<param>` in forward mode and
   *  `<fn>_vjp` in reverse mode. */
  readonly name?: string;
  /** The direction to differentiate along when the parameter is a vector: the generated
   *  function returns the directional derivative, the Jacobian times this vector. Required
   *  for a vector parameter in forward mode, refused for a scalar one and in reverse mode. */
  readonly direction?: readonly number[];
  /** `'forward'` (the default) adds the derivative along one parameter, the Jacobian times a
   *  tangent. `'reverse'` adds the vector-Jacobian product with respect to every name of
   *  `wrt` at once: a function of the primal parameters and a seed `dy` of the result's type,
   *  which returns a struct with one field for each name. */
  readonly mode?: 'forward' | 'reverse';
  /** Reverse mode: the number of checkpoint slots `C` each loop keeps in function memory.
   *  Defaults to 32. A loop of `N` iterations is saved every `ceil(N / C)` iterations, and
   *  for `N` up to `C²` its body runs about three times forward and once backward. */
  readonly checkpoints?: number;
  /** Reverse mode: author-written adjoints, by function. `{ g: 'g_adjoint' }` makes every
   *  call to `g` take its adjoint from `g_adjoint(g's parameters…, dy)`, which returns a struct
   *  with a field of the same name and type for each float parameter of `g`. It is the escape
   *  hatch for a recurrence the author can invert. {@link gradCheck} holds it as it holds a
   *  generated adjoint. */
  readonly custom?: Readonly<Record<string, string>>;
}

/** What {@link grad} returns: the module with the derivative function added, and its name.
 *
 *  Exported from `typeshade`. */
export interface GradResult {
  /** The input module plus the derivative function and the helpers it calls. */
  readonly module: ModuleDecl;
  /** The name of the derivative function in {@link GradResult.module}. */
  readonly name: string;
  /** Reverse mode only: for each name of `wrt`, the field of the returned struct that holds
   *  its adjoint. */
  readonly adjoints?: Readonly<Record<string, string>>;
  /** Reverse mode only: the bytes of function memory the derivative's tape takes in one
   *  invocation, its tape slots, branch records, loop counters and checkpoint slots, with
   *  the deepest chain of helpers it calls. No other memory is allocated for it. */
  readonly tapeBytes?: number;
}

/** Differentiate a function of a module and add the derivative as a new function.
 *
 *  In forward mode (the default) the new function takes the same parameters as `fn` and
 *  returns `d fn / d param` at them, with the type of `fn`'s result. In reverse mode
 *  (`opts.mode: 'reverse'`) `wrt` is a list of names, and the new function takes the same
 *  parameters followed by a seed `dy` of the result's type. It returns a struct with one field
 *  for each name `x` of `wrt`, holding `dy · d fn / d x`, so one call gives the gradient with
 *  respect to every name. A loop runs under a checkpoint schedule in function memory
 *  (`opts.checkpoints`), and `tapeBytes` reports its size.
 *
 *  Both modes differentiate `f32`, float-vector and float-matrix arithmetic, the
 *  component-wise builtins (`sin`, `exp`, `pow`, `mix`, `smoothstep`, `dot`, `length`,
 *  `normalize` and the rest), `if`, `switch` and `for`, and calls to other functions of the module. `floor`, `ceil`, `round`, `trunc`, `sign` and
 *  `step` have a zero derivative. A construct with no derivative rule, a texture sample or a
 *  derivative builtin among them, is refused by name when the parameter reaches it, never
 *  given a zero derivative.
 *
 *  Exported from `typeshade`.
 *
 *  @param m - the module holding `fn`.
 *  @param fn - the name of the function to differentiate. It must return `f32`, an `f32`
 *    vector or an `f32` matrix.
 *  @param wrt - in forward mode, the name of the parameter to differentiate with respect to:
 *    an `f32`, or an `f32` vector with `opts.direction`. In reverse mode, one name or a list
 *    of names of `f32`, `f32` vector or `f32` matrix parameters.
 *  @param opts - the mode, the generated name and, for a vector parameter in forward mode,
 *    the direction.
 *  @returns the module with the derivative added, the derivative's name and, in reverse
 *    mode, the field of each adjoint.
 *  @throws `SD0118` when the function, the parameter or a construct the parameter reaches
 *    cannot be differentiated; the message names it.
 *
 *  @example
 *  ```ts
 *  import { compile, compileModule, grad } from 'typeshade'
 *
 *  const { module } = compile(`"use typeshade"
 *  export function f(x: f32, k: f32): f32 {
 *    return sin(k * x) * k
 *  }`)
 *  const d = grad(module, 'f', 'k')
 *  compileModule(d.module).fns[d.name]!(0.5, 2) // cos(1) * 0.5 * 2 + sin(1)
 *
 *  const r = grad(module, 'f', ['x', 'k'], { mode: 'reverse' })
 *  compileModule(r.module).fns[r.name]!(0.5, 2, 1) // { x: …, k: … }, the gradient
 *  ```
 */
export function grad(
  m: ModuleDecl,
  fn: string,
  wrt: string | readonly string[],
  opts?: GradOptions,
): GradResult {
  if (opts?.mode === 'reverse') {
    if (opts.direction !== undefined)
      throw refuse(
        'reverse mode takes no direction: it returns the adjoint of every name of wrt for the seed dy',
      );
    return gradReverse(
      m,
      fn,
      typeof wrt === 'string' ? [wrt] : wrt,
      opts.name,
      opts.checkpoints,
      opts.custom,
    );
  }
  if (typeof wrt !== 'string') {
    if (wrt.length !== 1)
      throw refuse(
        `forward mode differentiates with respect to one parameter; pass { mode: 'reverse' } to differentiate with respect to ${wrt.length} at once`,
      );
  }
  const param = typeof wrt === 'string' ? wrt : wrt[0]!;
  const f = m.funcs.find((g) => g.name === fn);
  if (f === undefined) throw refuse(`no function "${fn}" in the module`);
  if (!isDiffType(f.ret))
    throw refuse(
      `"${fn}" returns ${shown(f.ret)}; grad differentiates a function that returns f32, an f32 vector or an f32 matrix`,
    );
  const p = f.params.find((q) => q.name === param);
  if (p === undefined)
    throw refuse(
      `"${fn}" has no parameter "${param}"; it takes ${f.params.map((q) => q.name).join(', ') || 'none'}`,
    );
  const seed = seedFor(fn, param, p.type, opts?.direction);
  const name = opts?.name ?? `${fn}_d_${param}`;
  const taken = new Set(m.funcs.map((g) => g.name));
  if (taken.has(name))
    throw refuse(`the module already has a function "${name}"; pass another name as opts.name`);
  taken.add(name);

  const ctx = new GradContext(m, taken);
  const env = new Map<string, Expr | null>();
  for (const q of f.params) env.set(q.name, q.name === param ? seed : null);
  const body = ctx.transform(f, env);
  const out: FuncDecl = {
    name,
    params: f.params.map(({ name: n, type }) => ({ name: n, type })),
    ret: f.ret,
    body,
    ...(f.allowEarlyReturn !== undefined ? { allowEarlyReturn: f.allowEarlyReturn } : {}),
    ...(f.lintDisable !== undefined ? { lintDisable: f.lintDisable } : {}),
  };
  return { module: { ...m, funcs: [...m.funcs, ...ctx.generated, out] }, name };
}

class GradContext {
  readonly generated: FuncDecl[] = [];
  private readonly funcs: Map<string, FuncDecl>;
  private readonly jvpNames = new Map<string, string>();
  private readonly inProgress = new Set<string>();

  constructor(
    m: ModuleDecl,
    private readonly taken: Set<string>,
  ) {
    this.funcs = new Map(m.funcs.map((g) => [g.name, g]));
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
    const params: { name: string; type: ShaderType }[] = g.params.map(({ name: n, type }) => ({
      name: n,
      type,
    }));
    const env = new Map<string, Expr | null>();
    const used = new Set(g.params.map((p) => p.name));
    collectNames(g.body, used);
    for (const p of g.params) {
      if (!isDiffType(p.type)) {
        env.set(p.name, null);
        continue;
      }
      let t = `d_${p.name}`;
      for (let i = 2; used.has(t); i++) t = `d_${p.name}${i}`;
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
    for (let i = 2; this.names.has(n); i++) n = `d_${base}${i}`;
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
        out.push(s);
        const t = this.d(s.expr);
        if (t === null) {
          this.env.set(s.name, null);
          return;
        }
        const name = this.fresh(s.name);
        out.push({ s: 'let', name, expr: t });
        this.env.set(s.name, { op: 'varref', type: s.expr.type, name });
        return;
      }
      case 'var': {
        out.push(s);
        if (!isDiffType(s.type)) {
          if (s.init !== undefined) this.refuseCarrier(s.init, s.name, s.type);
          this.env.set(s.name, null);
          return;
        }
        const name = this.fresh(s.name);
        const init = s.init !== undefined ? this.d(s.init) : null;
        out.push({ s: 'var', name, type: s.type, init: init ?? zero(s.type) });
        this.env.set(s.name, { op: 'varref', type: s.type, name });
        return;
      }
      case 'assign':
      case 'assignOp': {
        const value: Expr =
          s.s === 'assign'
            ? s.expr
            : { op: 'binop', type: s.target.type, bop: s.bop, a: s.target, b: s.expr };
        const t = this.d(value);
        const root = rootOf(s.target);
        const tangent = root !== undefined ? this.env.get(root) : undefined;
        if (tangent !== undefined && tangent !== null && tangent.op !== 'param') {
          out.push({
            s: 'assign',
            target: retarget(s.target, tangent),
            expr: t ?? zero(s.target.type),
          });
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
      case 'return':
        if (s.expr === undefined) {
          out.push(s);
          return;
        }
        out.push({ s: 'return', expr: this.d(s.expr) ?? zero(s.expr.type) });
        return;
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

function seedFor(
  fn: string,
  param: string,
  type: ShaderType,
  direction: readonly number[] | undefined,
): Expr {
  if (type.kind === 'scalar' && type.scalar === 'f32') {
    if (direction !== undefined)
      throw refuse(`"${param}" of "${fn}" is an f32; a direction applies to a vector parameter`);
    return lit(1);
  }
  if (type.kind === 'vec' && type.elem === 'f32') {
    if (direction === undefined || direction.length !== type.n)
      throw refuse(
        `"${param}" of "${fn}" is ${shown(type)}; pass opts.direction with ${type.n} numbers, the direction to differentiate along`,
      );
    return { op: 'construct', type, args: direction.map(lit) };
  }
  throw refuse(
    `"${param}" of "${fn}" is ${shown(type)}; grad differentiates with respect to an f32 or an f32 vector`,
  );
}
