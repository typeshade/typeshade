import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../ir/nodes.js';
import { isF64, isMat64, isVec64, type ShaderType } from '../../ir/types.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import { isKnownIntrinsic } from '../../intrinsics.js';
import { refuse, shown } from './refusal.js';
import { collectNames, hasZeroDerivative, isDiffType, rootOf } from './tangent-types.js';

type Call = Extract<Expr, { op: 'call' }>;

interface Write {
  readonly to: string | undefined;
  readonly value: Expr;
}

const isDouble = (t: ShaderType): boolean => isF64(t) || isVec64(t) || isMat64(t);

const carries = (t: ShaderType): boolean =>
  isDiffType(t) || isDouble(t) || t.kind === 'struct' || t.kind === 'array';

function carriedOperands(e: Expr): readonly Expr[] {
  if (!carries(e.type)) return [];
  switch (e.op) {
    case 'binop':
      return [e.a, e.b];
    case 'unop':
      return [e.a];
    case 'call':
      return e.declRef === undefined && hasZeroDerivative(e.fn) ? [] : e.args;
    case 'member':
    case 'index':
      return [e.base];
    case 'construct':
      return e.args;
    case 'select':
      return [e.ifTrue, e.ifFalse];
    case 'matchExpr':
      return [...e.cases.map(([, x]) => x), e.default];
    default:
      return [];
  }
}

function writesOf(body: readonly Stmt[]): readonly Write[] {
  const writes: Write[] = [];
  const read = (s: Stmt): void => {
    if (s.s === 'let') writes.push({ to: s.name, value: s.expr });
    else if (s.s === 'var' && s.init !== undefined) writes.push({ to: s.name, value: s.init });
    else if (s.s === 'assign' || s.s === 'assignOp')
      writes.push({ to: rootOf(s.target), value: s.expr });
    else if (s.s === 'return' && s.expr !== undefined)
      writes.push({ to: undefined, value: s.expr });
    eachStmtExpr(s, () => {}, read);
  };
  body.forEach(read);
  return writes;
}

class Names {
  readonly dependent = new Set<string>();
  readonly demanded = new Set<string>();
}

class Activation extends Names {
  readonly own: ReadonlySet<string>;
  readonly writes: readonly Write[];
  readonly calls: readonly (readonly [Call, FuncDecl])[];
  resultDepends = false;
  resultDemanded = false;

  constructor(
    readonly f: FuncDecl,
    calleeOf: (e: Expr) => FuncDecl | undefined,
  ) {
    super();
    const own = new Set(f.params.map((p) => p.name));
    collectNames(f.body, own);
    this.own = own;
    this.writes = writesOf(f.body);
    const calls: [Call, FuncDecl][] = [];
    for (const s of f.body)
      eachStmtExpr(s, (slot) =>
        eachExpr(slot, (e) => {
          const callee = calleeOf(e);
          if (callee !== undefined) calls.push([e as Call, callee]);
        }),
      );
    this.calls = calls;
  }
}

class DoubleFlow {
  private readonly activations = new Map<string, Activation>();
  private readonly shared = new Names();
  private growth = 0;

  constructor(
    private readonly funcs: ReadonlyMap<string, FuncDecl>,
    private readonly ownAdjoint: ReadonlySet<string>,
  ) {}

  refuseLoss(f: FuncDecl, wrt: readonly string[]): void {
    const outer = this.activate(f, wrt);
    outer.resultDemanded = true;
    this.untilStable((a) => this.spreadDependence(a));
    this.untilStable((a) => this.spreadDemand(a));
    for (const a of this.activations.values()) this.refuseLossIn(a);
  }

  private readonly calleeOf = (e: Expr): FuncDecl | undefined =>
    e.op === 'call' &&
    !(e.declRef === undefined && isKnownIntrinsic(e.fn)) &&
    !this.ownAdjoint.has(e.fn)
      ? this.funcs.get(e.fn)
      : undefined;

  private activate(f: FuncDecl, dependent: readonly string[]): Activation {
    const key = `${f.name}(${dependent.join()})`;
    let a = this.activations.get(key);
    if (a === undefined) {
      a = new Activation(f, this.calleeOf);
      for (const name of dependent) a.dependent.add(name);
      this.activations.set(key, a);
      this.growth++;
    }
    return a;
  }

  private activationOf(a: Activation, [call, callee]: readonly [Call, FuncDecl]): Activation {
    const dependent = callee.params.filter((_, i) => this.depends(a, call.args[i]!));
    return this.activate(
      callee,
      dependent.map((p) => p.name),
    );
  }

  private untilStable(step: (a: Activation) => void): void {
    let before: number;
    do {
      before = this.growth;
      for (const a of this.activations.values()) step(a);
    } while (this.growth !== before);
  }

  private mark(names: Set<string>, name: string): void {
    if (names.has(name)) return;
    names.add(name);
    this.growth++;
  }

  private namesOf(a: Activation, name: string): Names {
    return a.own.has(name) ? a : this.shared;
  }

  private depends(a: Activation, e: Expr): boolean {
    if (e.op === 'param' || e.op === 'varref') return this.namesOf(a, e.name).dependent.has(e.name);
    const callee = this.calleeOf(e);
    return callee === undefined
      ? carriedOperands(e).some((x) => this.depends(a, x))
      : carries(e.type) && this.activationOf(a, [e as Call, callee]).resultDepends;
  }

  private spreadDependence(a: Activation): void {
    for (const { to, value } of a.writes) {
      if (!this.depends(a, value)) continue;
      if (to !== undefined) this.mark(this.namesOf(a, to).dependent, to);
      else if (!a.resultDepends) {
        a.resultDepends = true;
        this.growth++;
      }
    }
    for (const call of a.calls) {
      const inner = this.activationOf(a, call);
      call[1].params.forEach((p, i) => {
        const root = rootOf(call[0].args[i]!);
        if (p.mode === 'inout' && root !== undefined && inner.dependent.has(p.name))
          this.mark(this.namesOf(a, root).dependent, root);
      });
    }
  }

  private isDemanded(a: Activation, to: string | undefined): boolean {
    return to === undefined ? a.resultDemanded : this.namesOf(a, to).demanded.has(to);
  }

  private demand(a: Activation, e: Expr): void {
    if (e.op === 'param' || e.op === 'varref')
      return this.mark(this.namesOf(a, e.name).demanded, e.name);
    const callee = this.calleeOf(e);
    if (callee === undefined) return carriedOperands(e).forEach((x) => this.demand(a, x));
    const inner = this.activationOf(a, [e as Call, callee]);
    if (!carries(e.type) || inner.resultDemanded) return;
    inner.resultDemanded = true;
    this.growth++;
  }

  private spreadDemand(a: Activation): void {
    for (const { to, value } of a.writes) if (this.isDemanded(a, to)) this.demand(a, value);
    for (const call of a.calls) {
      const inner = this.activationOf(a, call);
      call[1].params.forEach((p, i) => {
        const argument = call[0].args[i]!;
        const root = rootOf(argument);
        if (p.mode === 'inout' && root !== undefined && this.isDemanded(a, root))
          this.mark(inner.demanded, p.name);
        if (inner.demanded.has(p.name)) this.demand(a, argument);
      });
    }
  }

  private refuseLossIn(a: Activation): void {
    const read = (e: Expr): void => {
      if (this.calleeOf(e) !== undefined) return;
      for (const x of carriedOperands(e)) {
        if (isDiffType(e.type) && isDouble(x.type) && this.depends(a, x))
          throw refuse(
            `"${a.f.name}" converts a value that depends on the parameter from ${shown(x.type)} to ${shown(e.type)}; grad carries a derivative through f32, float-vector and float-matrix values only`,
          );
        read(x);
      }
    };
    for (const { to, value } of a.writes) if (this.isDemanded(a, to)) read(value);
    for (const call of a.calls) {
      const inner = this.activationOf(a, call);
      call[1].params.forEach((p, i) => {
        if (inner.demanded.has(p.name)) read(call[0].args[i]!);
      });
    }
  }
}

export function refuseDoubleFlow(
  m: ModuleDecl,
  fn: string,
  wrt: readonly string[],
  ownAdjoint: readonly string[],
): void {
  const f = m.funcs.find((g) => g.name === fn);
  const typeOf = new Map(f?.params.map((p) => [p.name, p.type]));
  if (f === undefined || !isDiffType(f.ret)) return;
  if (!wrt.every((name) => typeOf.has(name) && isDiffType(typeOf.get(name)!))) return;
  new DoubleFlow(new Map(m.funcs.map((g) => [g.name, g])), new Set(ownAdjoint)).refuseLoss(f, wrt);
}
