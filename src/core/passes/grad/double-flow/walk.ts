import type { Expr, FuncDecl, Stmt } from '../../../ir/nodes.js';
import type { ShaderType } from '../../../ir/types.js';
import { holdsF64 } from '../../fp64-lower/usage.js';
import { atomicWriteRoot } from '../../effects.js';
import { targetRoot } from '../../opt/expr-utils/roots.js';
import { collectNames, hasZeroDerivative, isDiffType, isLanewise } from '../tangent-types.js';
import { constantIn, type constantsOf } from './constants.js';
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
import { bitsOfBinop, bitsOfCall, holdsInteger, inInteger, mixedBits } from './integer-bits.js';
import {
  lostByReference,
  lostInArgument,
  lostInBits,
  lostInConversion,
  lostInHolder,
  lostInSharedVariable,
} from './losses.js';
import { copied, merged, type Names } from './names.js';
import type { Outcome } from './outcome.js';
import { holdsParts, isProduct, isVector, type Part, type Shapes } from './shapes.js';

type Call = Extract<Expr, { op: 'call' }>;

export interface Program {
  readonly shapes: Shapes;
  readonly moduleNames: ReadonlySet<string>;
  readonly constants: ReturnType<typeof constantsOf>;
  readonly ownAdjoint: ReadonlySet<string>;
  calleeOf(e: Call): FuncDecl | undefined;
  outcomeOf(f: FuncDecl, names: Names): Outcome | undefined;
}

const SHARED = '@';
const isShared = (name: string): boolean => name.startsWith(SHARED);

const carries = (t: ShaderType): boolean => isDiffType(t) || holdsF64(t) || holdsParts(t);

export class Walk {
  private readonly own: ReadonlySet<string>;
  private readonly alsoOfTheModule: ReadonlySet<string>;
  private readonly constantOf: (e: Expr) => number | undefined;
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
    this.constantOf = constantIn(f, program.constants);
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
      case 'raw':
      case 'placeholder':
        this.mixAll();
        return;
      case 'discard':
        return;
    }
  }

  private mixAll(): void {
    if (this.names === undefined) return;
    const all = whole([...this.names.values()]);
    this.result = joined(this.result, all);
    for (const name of this.names.keys()) this.names.set(name, all);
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
    if (holdsInteger(e.type)) return inInteger(flow);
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
        return this.own.has(e.name) || !isDiffType(e.type)
          ? this.get(e.name)
          : lost(this.get(e.name), lostInSharedVariable(this.f.name, e.name));
      case 'unop':
        return holdsInteger(e.type) ? mixedBits(this.read(e.a)) : this.read(e.a);
      case 'binop': {
        const [a, b] = [this.read(e.a), this.read(e.b)];
        if (holdsInteger(e.type)) return bitsOfBinop(e, a, b, this.constantOf);
        return isProduct(e) ? whole([a, b]) : joined(a, b);
      }
      case 'compare':
        return joined(this.read(e.a), this.read(e.b));
      case 'logical':
        return joined(this.read(e.a), this.maybe(e.b));
      case 'member':
        return this.partOf(e, this.read(e.base));
      case 'index': {
        const value = targetRoot(e.base) === undefined ? this.read(e.base) : undefined;
        this.read(e.idx);
        return this.partOf(e, value ?? this.read(e.base));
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

  private partOf(e: Part, base: Flow): Flow {
    const { shapes } = this.program;
    const counted = shapes.countOf(e.base.type) !== undefined;
    const part = counted ? partAt(base, shapes.placesOf(e)) : base;
    if (!isDiffType(e.type) || !holdsParts(e.base.type)) return part;
    const root = targetRoot(e.base);
    return lost(
      part,
      root === undefined || this.own.has(root)
        ? lostInHolder(this.f.name, e.base.type)
        : lostInSharedVariable(this.f.name, root),
    );
  }

  private converted(x: Expr, flow: Flow, to: ShaderType): Flow {
    if (holdsInteger(to) && !holdsInteger(x.type)) return 'none';
    return isDiffType(to) && holdsF64(x.type)
      ? lost(flow, lostInConversion(this.f.name, x.type, to))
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
    const count = this.program.shapes.countOf(e.type);
    if (count === undefined) return parts.reduce(joined, 'none');
    return parts.length === count ? parts : whole(parts);
  }

  private call(e: Call): Flow {
    const args = e.args.map((x) => this.read(x));
    const callee = this.program.calleeOf(e);
    if (callee !== undefined)
      return this.program.ownAdjoint.has(e.fn)
        ? this.throughOwnAdjoint(callee, e, args)
        : this.enter(callee, e, args);
    const given = args.map((flow, i) => this.givenTo(e, e.args[i]!, flow));
    if (atomicWriteRoot(e) !== undefined)
      this.assign(e.args[0]!, joined(this.held(e.args[0]!), mixedBits(whole(args.slice(1)))));
    if (e.declRef !== undefined) return whole(given);
    if (holdsInteger(e.type))
      return bitsOfCall(e, args, (reader) => lostInBits(this.f.name, reader));
    if (hasZeroDerivative(e.fn)) return 'none';
    return isLanewise(e.fn) ? given.reduce(joined, 'none') : whole(given);
  }

  private givenTo(e: Call, x: Expr, flow: Flow): Flow {
    if (e.fn.startsWith('texture') && holdsInteger(x.type)) return 'none';
    return isDiffType(e.type) && holdsParts(x.type)
      ? lost(flow, lostInArgument(this.f.name, e.fn, x.type))
      : this.converted(x, flow, e.type);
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
    const byReference = (p: FuncDecl['params'][number], flow: Flow): Flow =>
      p.mode === 'inout' && isDiffType(p.type)
        ? lost(flow, lostByReference(this.f.name, callee.name, p.name))
        : flow;
    const given = callee.params.map(
      (p, i) => [p.name, byReference(p, joined(args[i]!, places[i]!))] as const,
    );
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
      if (p.mode === 'inout' && isDiffType(p.type)) {
        const flow = byReference(p, joined(places[i]!, after));
        if (whole(flow) !== 'none') this.assign(call.args[i]!, flow);
      } else if (p.mode === 'inout' && levelsOf([after]) !== levelsOf([places[i]]))
        this.assign(call.args[i]!, after);
    });
    return outcome.result;
  }
}
