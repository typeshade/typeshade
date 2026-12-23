import type { Expr, FuncDecl, Stmt } from '../../../ir/nodes.js';
import type { ShaderType } from '../../../ir/types.js';
import { holdsF64 } from '../../fp64-lower/usage.js';
import { shown } from '../refusal.js';
import { collectNames, hasZeroDerivative, isDiffType, isLanewise } from '../tangent-types.js';
import { joined, levelsOf, lost, partAt, partsOf, whole, withPart, type Flow } from './flow.js';
import { isVector, type Part, type Shapes } from './shapes.js';

type Call = Extract<Expr, { op: 'call' }>;
type Names = Map<string, Flow>;

export interface Outcome {
  readonly result: Flow;
  readonly names: readonly (readonly [string, Flow])[];
}

export interface Program {
  readonly shapes: Shapes;
  readonly ownAdjoint: ReadonlySet<string>;
  calleeOf(e: Call): FuncDecl | undefined;
  outcomeOf(f: FuncDecl, names: ReadonlyMap<string, Flow>): Outcome | undefined;
}

const SHARED = '@';
const isShared = (name: string): boolean => name.startsWith(SHARED);

const carries = (t: ShaderType): boolean =>
  isDiffType(t) || holdsF64(t) || t.kind === 'struct' || t.kind === 'array';

const isProduct = (e: Extract<Expr, { op: 'binop' }>): boolean =>
  e.bop === '*' &&
  (e.a.type.kind === 'mat' || e.b.type.kind === 'mat') &&
  [e.a.type, e.b.type].every((t) => t.kind === 'mat' || isVector(t));

const copied = (names: Names | undefined): Names | undefined => names && new Map(names);

function merged(states: readonly (Names | undefined)[]): Names | undefined {
  const [first, ...others] = states.filter((names) => names !== undefined);
  if (first === undefined) return undefined;
  const all = new Map(first);
  for (const names of others)
    for (const [name, flow] of names) all.set(name, joined(all.get(name) ?? 'none', flow));
  return all;
}

export class Walk {
  private readonly own: ReadonlySet<string>;
  private names: Names | undefined;
  private result: Flow = 'none';
  private readonly ends: Names[] = [];
  private breaks: Names[] = [];
  private continues: Names[] = [];

  constructor(
    private readonly program: Program,
    private readonly f: FuncDecl,
    names: ReadonlyMap<string, Flow>,
  ) {
    const own = new Set(f.params.map((p) => p.name));
    collectNames(f.body, own);
    this.own = own;
    this.names = new Map(names);
  }

  outcome(): Outcome | undefined {
    this.walk(this.f.body);
    const names = merged([...this.ends, this.names]);
    const params = new Set(this.f.params.map((p) => p.name));
    return (
      names && {
        result: this.result,
        names: [...names].filter(([name]) => isShared(name) || params.has(name)),
      }
    );
  }

  private keyOf(name: string): string {
    return this.own.has(name) ? name : `${SHARED}${name}`;
  }

  private set(name: string, flow: Flow): void {
    this.names?.set(this.keyOf(name), flow);
  }

  private walk(body: readonly Stmt[]): void {
    for (const s of body) if (this.names !== undefined) this.step(s);
  }

  private step(s: Stmt): void {
    switch (s.s) {
      case 'let':
        this.set(s.name, this.read(s.expr));
        return;
      case 'var':
        this.set(s.name, s.init === undefined ? 'none' : this.read(s.init));
        return;
      case 'assign':
        this.assign(s.target, this.read(s.expr));
        return;
      case 'assignOp': {
        const { target, bop, expr } = s;
        this.assign(target, this.read({ op: 'binop', type: target.type, bop, a: target, b: expr }));
        return;
      }
      case 'if':
        this.names = this.branches(s);
        return;
      case 'switch':
        this.names = this.cases(s);
        return;
      case 'for':
        this.names = this.loop(s);
        return;
      case 'return':
        if (s.expr !== undefined) this.result = joined(this.result, this.read(s.expr));
        this.leaveTo(this.ends);
        return;
      case 'break':
        this.leaveTo(this.breaks);
        return;
      case 'continue':
        this.leaveTo(this.continues);
        return;
      case 'call':
        this.read(s.expr);
        return;
      case 'discard':
      case 'raw':
      case 'placeholder':
        return;
    }
  }

  private leaveTo(exits: Names[]): void {
    if (this.names !== undefined) exits.push(this.names);
    this.names = undefined;
  }

  private after(names: Names | undefined, body: readonly Stmt[]): Names | undefined {
    this.names = copied(names);
    this.walk(body);
    return this.names;
  }

  private branches(s: Extract<Stmt, { s: 'if' }>): Names | undefined {
    const ends: (Names | undefined)[] = [];
    for (const arm of s.arms) {
      this.read(arm.cond);
      const before = this.names;
      ends.push(this.after(before, arm.body));
      this.names = before;
    }
    return merged([...ends, this.after(this.names, s.elseBody ?? [])]);
  }

  private cases(s: Extract<Stmt, { s: 'switch' }>): Names | undefined {
    this.read(s.scrut);
    const { names, breaks } = this;
    this.breaks = [];
    const ends = [...s.cases.map((c) => c.body), s.defaultBody ?? []].map((body) =>
      this.after(names, body),
    );
    ends.push(...this.breaks);
    this.breaks = breaks;
    return merged(ends);
  }

  private loop(s: Extract<Stmt, { s: 'for' }>): Names | undefined {
    this.step(s.init);
    const { breaks, continues } = this;
    const endless = s.cond.op === 'lit' && s.cond.value === true;
    let left: Names | undefined;
    let head = this.names;
    let before = '';
    while (head !== undefined && levelsOf([...head]) !== before) {
      before = levelsOf([...head]);
      this.breaks = [];
      this.continues = [];
      this.names = copied(head);
      this.read(s.cond);
      const ended = endless ? undefined : copied(this.names);
      this.walk(s.body);
      this.names = merged([this.names, ...this.continues]);
      this.walk([s.update]);
      left = merged([ended, ...this.breaks]);
      head = merged([head, this.names]);
    }
    this.breaks = breaks;
    this.continues = continues;
    return left;
  }

  private assign(target: Expr, flow: Flow): void {
    if (target.op === 'param' || target.op === 'varref') {
      this.set(target.name, flow);
    } else if (target.op === 'member' || target.op === 'index') {
      const { shapes } = this.program;
      if (target.op === 'index') this.read(target.idx);
      const count = shapes.countOf(target.base.type);
      const base = withPart(this.read(target.base), count, shapes.placesOf(target), flow);
      this.assign(target.base, base);
    }
  }

  private read(e: Expr): Flow {
    const flow = this.flowOf(e);
    return carries(e.type) ? flow : 'none';
  }

  private maybe(e: Expr): Flow {
    const before = copied(this.names);
    const flow = this.read(e);
    this.names = merged([this.names, before]);
    return flow;
  }

  private flowOf(e: Expr): Flow {
    switch (e.op) {
      case 'param':
      case 'varref':
        return this.names?.get(this.keyOf(e.name)) ?? 'none';
      case 'unop':
        return this.read(e.a);
      case 'binop': {
        const [a, b] = [this.read(e.a), this.read(e.b)];
        return isProduct(e) ? whole([a, b]) : joined(a, b);
      }
      case 'compare':
        return joined(this.read(e.a), this.read(e.b));
      case 'logical':
        return joined(this.read(e.a), this.maybe(e.b));
      case 'member':
        return this.part(e);
      case 'index':
        this.read(e.idx);
        return this.part(e);
      case 'construct':
        return this.construct(e);
      case 'select':
        this.read(e.cond);
        return joined(this.maybe(e.ifTrue), this.maybe(e.ifFalse));
      case 'matchExpr':
        this.read(e.scrutinee);
        return [...e.cases.map(([, x]) => x), e.default]
          .map((x) => this.maybe(x))
          .reduce(joined, 'none');
      case 'call':
        return this.call(e);
      default:
        return 'none';
    }
  }

  private part(e: Part): Flow {
    return partAt(this.read(e.base), this.program.shapes.placesOf(e));
  }

  private converted(x: Expr, flow: Flow, to: ShaderType): Flow {
    return isDiffType(to) && holdsF64(x.type)
      ? lost(
          flow,
          `"${this.f.name}" converts a value that depends on the parameter from ${shown(x.type)} to ${shown(to)}`,
        )
      : flow;
  }

  private construct(e: Extract<Expr, { op: 'construct' }>): Flow {
    const parts = e.args.flatMap((x) => {
      const flow = this.converted(x, this.read(x), e.type);
      const spreads = isVector(e.type)
        ? isVector(x.type)
        : e.type.kind === 'mat' && x.type.kind === 'mat';
      return spreads ? partsOf(flow, this.program.shapes.countOf(x.type)!) : [flow];
    });
    return parts.length === this.program.shapes.countOf(e.type) ? parts : whole(parts);
  }

  private call(e: Call): Flow {
    const args = e.args.map((x) => this.read(x));
    const callee = this.program.calleeOf(e);
    const result = callee && this.enter(callee, e, args);
    if (result !== undefined && !this.program.ownAdjoint.has(e.fn)) return result;
    const given = args.map((flow, i) => this.converted(e.args[i]!, flow, e.type));
    if (e.declRef !== undefined || callee !== undefined) return whole(given);
    if (hasZeroDerivative(e.fn)) return 'none';
    return isLanewise(e.fn) ? given.reduce(joined, 'none') : whole(given);
  }

  private enter(callee: FuncDecl, call: Call, args: readonly Flow[]): Flow {
    if (this.names === undefined) return 'none';
    const given = callee.params.map((p, i): readonly [string, Flow] => [
      p.name,
      p.mode === 'inout' ? this.read(call.args[i]!) : args[i]!,
    ]);
    const names = new Map([...[...this.names].filter(([name]) => isShared(name)), ...given]);
    const outcome = this.program.outcomeOf(callee, names);
    if (outcome === undefined) {
      this.names = undefined;
      return 'none';
    }
    const left = new Map(outcome.names);
    for (const [name, flow] of left) if (isShared(name)) this.names.set(name, flow);
    callee.params.forEach((p, i) => {
      if (p.mode === 'inout') this.assign(call.args[i]!, left.get(p.name) ?? 'none');
    });
    return outcome.result;
  }
}
