import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../ir/nodes.js';
import { mapChildren } from '../../ir/visit.js';
import { atomicWriteRoot, fnReads, fnWrites, targetRoot } from '../effects.js';
import { DependenceState, type Names } from './dependence-state.js';

type Call = Extract<Expr, { op: 'call' }>;

export interface Dependence {
  readonly returned: Names;
  readonly stored: Names;
}

interface CallResult {
  readonly names: Names;
  readonly stored: Names;
  readonly end: DependenceState;
}

interface Run {
  state: DependenceState;
  readonly left: DependenceState[];
  readonly ended: DependenceState[];
  readonly returned: Set<string>;
  readonly guards: Set<string>;
}

const LEAVES: ReadonlySet<Stmt['s']> = new Set(['return', 'break', 'continue', 'discard']);

const leaves = (body: readonly Stmt[]): boolean =>
  body.some(
    (s) =>
      LEAVES.has(s.s) ||
      (s.s === 'if' && (s.arms.some((a) => leaves(a.body)) || leaves(s.elseBody ?? []))) ||
      (s.s === 'for' && leaves(s.body)) ||
      (s.s === 'switch' && (s.cases.some((c) => leaves(c.body)) || leaves(s.defaultBody ?? []))),
  );

const addAll = (into: Set<string>, names: Names): void => {
  for (const n of names) into.add(n);
};

export class AdjointDependence {
  private readonly privates: Names;
  private readonly fixed: Names;
  private readonly known = new Map<string, Dependence>();
  private readonly results = new Map<string, CallResult>();
  private readonly running = new Set<string>();
  private stored = new Set<string>();

  constructor(
    private readonly m: ModuleDecl,
    private readonly funcs: ReadonlyMap<string, FuncDecl>,
    private readonly generated: readonly FuncDecl[],
  ) {
    const vars = m.vars ?? [];
    this.privates = new Set(vars.filter((v) => v.space === 'private').map((v) => v.name));
    this.fixed = new Set([...m.consts, ...(m.overrides ?? [])].map((c) => c.name));
  }

  of(name: string): Dependence {
    const known = this.known.get(name);
    if (known !== undefined) return known;
    this.stored = new Set();
    const f = this.funcOf(name)!;
    const state = new DependenceState();
    const returned = this.runs(f, new Map(f.params.map((p) => [p.name, new Set<string>()])), state);
    const found = { returned: returned.names, stored: this.stored };
    this.known.set(name, found);
    return found;
  }

  private funcOf(name: string): FuncDecl | undefined {
    return this.funcs.get(name) ?? this.generated.find((g) => g.name === name);
  }

  private runs(
    f: FuncDecl,
    args: Map<string, Names>,
    caller: DependenceState,
    guards: Names = new Set(),
  ): { names: Set<string>; end: DependenceState } {
    const run: Run = {
      state: caller.entering(args),
      left: [],
      ended: [],
      returned: new Set(guards),
      guards: new Set(guards),
    };
    this.running.add(f.name);
    this.block(f.body, run, new Set());
    this.running.delete(f.name);
    for (const s of run.ended) run.state.join(s);
    return { names: run.returned, end: run.state };
  }

  private block(body: readonly Stmt[], run: Run, guards: Names): void {
    for (const s of body) this.stmt(s, run, new Set([...guards, ...run.guards]));
  }

  private arms(
    bodies: readonly (readonly Stmt[])[],
    mayskip: boolean,
    run: Run,
    guards: Names,
  ): void {
    const before = run.state;
    const after = mayskip ? [before.copy()] : [];
    for (const body of bodies) {
      run.state = before.copy();
      this.block(body, run, guards);
      after.push(run.state);
      if (leaves(body)) addAll(run.guards, guards);
    }
    run.state = after[0] ?? before;
    for (const s of after.slice(1)) run.state.join(s);
  }

  private stmt(s: Stmt, run: Run, guards: Names): void {
    switch (s.s) {
      case 'let':
        run.state.declare(s.name, this.withGuards(this.read(s.expr, run, guards), guards));
        return;
      case 'var':
        run.state.declare(
          s.name,
          this.withGuards(
            s.init === undefined ? new Set() : this.read(s.init, run, guards),
            guards,
          ),
        );
        return;
      case 'assign':
      case 'assignOp': {
        const value = this.read(s.expr, run, guards);
        if (s.s === 'assignOp') addAll(value, this.read(s.target, run, guards));
        this.write(s.target, value, run, guards);
        return;
      }
      case 'call':
        this.read(s.expr, run, guards);
        return;
      case 'return':
        if (s.expr !== undefined) addAll(run.returned, this.read(s.expr, run, guards));
        addAll(run.returned, guards);
        run.ended.push(run.state.copy());
        return;
      case 'if': {
        const inside = new Set(guards);
        for (const a of s.arms) addAll(inside, this.read(a.cond, run, guards));
        const bodies = s.arms.map((a) => a.body);
        if (s.elseBody !== undefined) bodies.push(s.elseBody);
        this.arms(bodies, s.elseBody === undefined, run, inside);
        return;
      }
      case 'switch': {
        const inside = this.withGuards(this.read(s.scrut, run, guards), guards);
        const from = run.left.length;
        const bodies = s.cases.map((c) => c.body);
        if (s.defaultBody !== undefined) bodies.push(s.defaultBody);
        this.arms(bodies, s.defaultBody === undefined, run, inside);
        for (const left of run.left.slice(from)) run.state.join(left);
        return;
      }
      case 'for':
        this.loop(s, run, guards);
        return;
      case 'break':
      case 'continue':
        run.left.push(run.state.copy());
        return;
      case 'discard':
        return;
      default:
        for (const name of this.everyBinding()) run.returned.add(name);
    }
  }

  private loop(s: Extract<Stmt, { s: 'for' }>, run: Run, guards: Names): void {
    this.stmt(s.init, run, guards);
    const from = run.left.length;
    for (let before = ''; before !== run.state.key();) {
      before = run.state.key();
      const start = run.state.copy();
      const inside = this.withGuards(this.read(s.cond, run, guards), guards);
      if (leaves(s.body)) addAll(run.guards, inside);
      this.block(s.body, run, inside);
      for (const left of run.left.slice(from)) run.state.join(left);
      this.stmt(s.update, run, new Set([...inside, ...run.guards]));
      run.state.join(start);
    }
  }

  private withGuards(names: Names, guards: Names): Set<string> {
    return new Set([...names, ...guards]);
  }

  private everyBinding(): string[] {
    return this.m.bindings.map((b) => b.name);
  }

  private outside(name: string, run: Run): boolean {
    return !run.state.owns(name) && !this.privates.has(name);
  }

  private read(e: Expr, run: Run, guards: Names): Set<string> {
    if (e.op === 'param' || e.op === 'varref') {
      if (this.fixed.has(e.name) && !run.state.owns(e.name)) return new Set();
      return this.outside(e.name, run)
        ? run.state.ofBinding(e.name)
        : new Set(run.state.ofVariable(e.name));
    }
    if (e.op === 'externref') return new Set([e.name]);
    if (e.op === 'member' || e.op === 'index') {
      const root = targetRoot(e);
      const exact =
        (root.op === 'varref' || root.op === 'param') && this.outside(root.name, run)
          ? run.state.ofPlace(e)
          : undefined;
      if (exact !== undefined) return new Set(exact);
    }
    if (e.op === 'call') return this.call(e, run, guards);
    const names = new Set<string>();
    mapChildren(e, (child) => {
      addAll(names, this.read(child, run, guards));
      return child;
    });
    return names;
  }

  private call(e: Call, run: Run, guards: Names): Set<string> {
    const args = e.args.map((a) => this.read(a, run, guards));
    const all = new Set<string>();
    for (const a of args) addAll(all, a);
    const f = this.funcOf(e.fn);
    if (f === undefined) {
      const target = atomicWriteRoot(e) === undefined ? undefined : e.args[0];
      if (target !== undefined) this.write(target, all, run, guards, false);
      return all;
    }
    if (this.isOfItsArguments(f)) return all;
    if (this.running.has(f.name)) {
      addAll(all, new Set(this.everyBinding()));
      return all;
    }
    const given = new Map(f.params.map((p, i) => [p.name, args[i] ?? new Set<string>()]));
    const { names, end } = this.result(f, given, run.state, guards);
    run.state = run.state.leaving(end);
    f.params.forEach((p, i) => {
      if (p.mode === 'inout' || p.mode === 'out')
        this.write(e.args[i]!, new Set(end.ofVariable(p.name)), run, guards, false);
    });
    return new Set(names);
  }

  private result(
    f: FuncDecl,
    args: Map<string, Names>,
    caller: DependenceState,
    guards: Names,
  ): CallResult {
    const key = `${f.name}(${[...guards].sort().join()})${caller.entering(args).key()}`;
    let result = this.results.get(key);
    if (result === undefined) {
      const outer = this.stored;
      this.stored = new Set();
      result = { ...this.runs(f, args, caller, guards), stored: this.stored };
      this.stored = outer;
      this.results.set(key, result);
    }
    addAll(this.stored, result.stored);
    return result;
  }

  private isOfItsArguments(f: FuncDecl): boolean {
    const reads = fnReads(this.m).get(f.name);
    const writes = fnWrites(this.m).get(f.name);
    return (
      reads !== undefined &&
      writes !== undefined &&
      writes.size === 0 &&
      [...reads].every((n) => this.fixed.has(n))
    );
  }

  private write(target: Expr, value: Names, run: Run, guards: Names, whole = true): void {
    const names = this.withGuards(value, guards);
    for (let t = target; t.op === 'member' || t.op === 'index'; t = t.base)
      if (t.op === 'index') addAll(names, this.read(t.idx, run, guards));
    const root = targetRoot(target);
    if (root.op !== 'varref' && root.op !== 'param') return;
    if (!this.outside(root.name, run)) {
      run.state.assign(root.name, names, whole && root === target);
      return;
    }
    for (const n of names) if (n !== root.name) this.stored.add(n);
    run.state.store(target, root.name, names, whole);
  }
}
