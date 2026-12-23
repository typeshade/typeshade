import type { Expr, FuncDecl, Stmt } from '../../../ir/nodes.js';
import type { ShaderType } from '../../../ir/types.js';
import { holdsF64 } from '../../fp64-lower/usage.js';
import { targetRoot } from '../../opt/expr-utils/roots.js';
import { shown } from '../refusal.js';
import { collectNames, hasZeroDerivative, isDiffType, isLanewise } from '../tangent-types.js';
import {
  joined,
  levelsOf,
  lossesOf,
  lost,
  partAt,
  partsOf,
  whole,
  withPart,
  type Flow,
} from './flow.js';
import { copied, merged, type Names } from './names.js';
import type { Outcome } from './outcome.js';
import { isVector, type Shapes } from './shapes.js';

type Call = Extract<Expr, { op: 'call' }>;

export interface Program {
  readonly shapes: Shapes;
  readonly moduleNames: ReadonlySet<string>;
  readonly ownAdjoint: ReadonlySet<string>;
  calleeOf(e: Call): FuncDecl | undefined;
  outcomeOf(f: FuncDecl, names: Names): Outcome | undefined;
}

const SHARED = '@';
const isShared = (name: string): boolean => name.startsWith(SHARED);

const carries = (t: ShaderType): boolean =>
  isDiffType(t) || holdsF64(t) || t.kind === 'struct' || t.kind === 'array';

const isProduct = (e: Extract<Expr, { op: 'binop' }>): boolean =>
  e.bop === '*' &&
  (e.a.type.kind === 'mat' || e.b.type.kind === 'mat') &&
  [e.a.type, e.b.type].every((t) => t.kind === 'mat' || isVector(t));

export class Walk {
  private readonly own: ReadonlySet<string>;
  private readonly alsoOfTheModule: ReadonlySet<string>;
  private names: Names | undefined;
  private result: Flow = 'none';
  private readonly ends: Names[] = [];
  private breaks: Names[] = [];
  private continues: Names[] = [];

  constructor(
    private readonly program: Program,
    private readonly f: FuncDecl,
    names: Names,
  ) {
    const locals = new Set<string>();
    collectNames(f.body, locals);
    this.own = new Set([...f.params.map((p) => p.name), ...locals]);
    this.alsoOfTheModule = new Set([...locals].filter((name) => program.moduleNames.has(name)));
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

  private keysOf(name: string): readonly string[] {
    const shared = `${SHARED}${name}`;
    if (this.alsoOfTheModule.has(name)) return [name, shared];
    return [this.own.has(name) ? name : shared];
  }

  private get(name: string): Flow {
    return this.keysOf(name)
      .map((key) => this.names?.get(key) ?? 'none')
      .reduce(joined);
  }

  private set(name: string, flow: Flow): void {
    const after = this.alsoOfTheModule.has(name) ? joined(this.get(name), flow) : flow;
    for (const key of this.keysOf(name)) this.names?.set(key, after);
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
      case 'assign': {
        const beforeTheTarget = this.held(s.expr);
        this.read(s.target);
        this.assign(s.target, joined(beforeTheTarget, this.read(s.expr)));
        return;
      }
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
      const count = shapes.countOf(target.base.type);
      const base = withPart(this.held(target.base), count, shapes.placesOf(target), flow);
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

  private held(place: Expr): Flow {
    const before = copied(this.names);
    const flow = this.read(place);
    this.names = before;
    return flow;
  }

  private flowOf(e: Expr): Flow {
    switch (e.op) {
      case 'param':
      case 'varref':
        return this.get(e.name);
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
        return partAt(this.read(e.base), this.program.shapes.placesOf(e));
      case 'index': {
        const value = targetRoot(e.base) === undefined ? this.read(e.base) : undefined;
        this.read(e.idx);
        return partAt(value ?? this.read(e.base), this.program.shapes.placesOf(e));
      }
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
    if (callee !== undefined)
      return this.program.ownAdjoint.has(e.fn)
        ? this.throughOwnAdjoint(callee, e, args)
        : this.enter(callee, e, args);
    const given = args.map((flow, i) => this.converted(e.args[i]!, flow, e.type));
    if (e.declRef !== undefined) return whole(given);
    if (hasZeroDerivative(e.fn)) return 'none';
    return isLanewise(e.fn) ? given.reduce(joined, 'none') : whole(given);
  }

  private throughOwnAdjoint(callee: FuncDecl, call: Call, args: readonly Flow[]): Flow {
    const hasAdjoint = callee.params.map((p) => isDiffType(p.type) && p.mode === undefined);
    const before = copied(this.names);
    const withoutAdjoint = this.enter(
      callee,
      call,
      args.map((flow, i) => (hasAdjoint[i] ? lossesOf(flow) : flow)),
    );
    this.names = before;
    this.enter(callee, call, args);
    const depends = args.some((flow, i) => hasAdjoint[i] && whole(flow) !== 'none');
    return joined(withoutAdjoint, depends ? 'kept' : 'none');
  }

  private enter(callee: FuncDecl, call: Call, args: readonly Flow[]): Flow {
    if (this.names === undefined) return 'none';
    const places = callee.params.map((p, i) =>
      p.mode === 'inout' ? this.held(call.args[i]!) : 'none',
    );
    const given = callee.params.map((p, i) => [p.name, joined(args[i]!, places[i]!)] as const);
    const names = new Map([...[...this.names].filter(([name]) => isShared(name)), ...given]);
    const outcome = this.program.outcomeOf(callee, names);
    if (outcome === undefined) {
      this.names = undefined;
      return 'none';
    }
    const left = new Map(outcome.names);
    for (const [name, flow] of left) if (isShared(name)) this.names.set(name, flow);
    callee.params.forEach((p, i) => {
      const after = left.get(p.name) ?? 'none';
      if (p.mode === 'inout' && levelsOf([after]) !== levelsOf([places[i]]))
        this.assign(call.args[i]!, after);
    });
    return outcome.result;
  }
}
