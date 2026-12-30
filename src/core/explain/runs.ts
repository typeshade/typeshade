import type { Expr, FuncDecl, Stmt } from '../ir/index.js';
import { eachExpr, eachStmtExpr } from '../ir/visit.js';
import { byPlace, exactly, larger, notKnown, type Count, type Place } from './count.js';
import { placeOf, type Cycle, type MarkedProgram, type Site, type SourceLoop } from './origins.js';
import { countRuns, type RunCounts } from './run-counts.js';

export { CALLS_ITSELF } from './run-counts.js';

export interface FunctionRuns {
  readonly decl: FuncDecl;
  readonly calledAt: readonly Place[];
  readonly atMostInOneRun: Count;
}

export interface LoopRuns {
  readonly key: string;
  readonly inFunction: FuncDecl | undefined;
  readonly depth: number;
  readonly at: readonly Place[];
  readonly byCompiler: boolean;
  readonly turns: Count;
  readonly atMostInOneRun: Count;
}

export interface EntryRuns {
  readonly functions: readonly FunctionRuns[];
  readonly loops: readonly LoopRuns[];
}

type LoopAt = Omit<LoopRuns, 'atMostInOneRun'>;

interface Reached {
  readonly decl: FuncDecl;
  readonly source: FuncDecl;
  readonly sites: Map<string, Site>;
}

function callersFirst(entry: FuncDecl, byName: ReadonlyMap<string, FuncDecl>): readonly FuncDecl[] {
  const seen = new Set<string>();
  const calleesFirst: FuncDecl[] = [];
  const visit = (f: FuncDecl): void => {
    if (seen.has(f.name)) return;
    seen.add(f.name);
    for (const s of f.body)
      eachStmtExpr(s, (e) =>
        eachExpr(e, (x) => {
          const callee = x.op === 'call' ? byName.get(x.fn) : undefined;
          if (callee !== undefined) visit(callee);
        }),
      );
    calleesFirst.push(f);
  };
  visit(entry);
  return calleesFirst.reverse();
}

const byLine = (places: readonly Place[]): readonly Place[] =>
  places.map(({ file, line }) => ({ file, line })).sort(byPlace);

const namePlace = (f: FuncDecl): Place => placeOf((f.nameSpan ?? f.span)!);

class Walk {
  private readonly reached = new Map<string, Reached>();
  private readonly loops = new Map<string, LoopAt>();
  private readonly cycles: ReadonlyMap<FuncDecl, Cycle>;
  private readonly started = new Set<Cycle>();

  constructor(
    private readonly program: MarkedProgram,
    private readonly entry: FuncDecl,
  ) {
    this.cycles = new Map(program.cycles.flatMap((c) => c.members.map((f) => [f, c])));
  }

  result(): EntryRuns {
    const byName = new Map(this.program.written.map((f) => [f.name, f]));
    const order = callersFirst(this.entry, byName);
    for (const decl of order)
      this.reached.set(decl.name, {
        decl,
        source: this.program.originOf(decl)!.fn,
        sites: new Map(),
      });
    for (const f of this.reached.values()) {
      const cycle = this.cycles.get(f.source);
      if (cycle !== undefined && !this.started.has(cycle)) this.start(cycle);
      this.body(f, f.decl.body);
    }
    const counts = countRuns(this.program, this.entry, {
      at: namePlace(this.entry),
      nameOf: (f) => {
        const { source, cycle } = this.withCycle(f);
        return source.span === undefined
          ? (cycle?.places[0] ?? namePlace(this.entry))
          : namePlace(source);
      },
      placeOfLoop: (key) => this.loops.get(key)?.at[0] ?? namePlace(this.entry),
      turnsOfLoop: (key) => this.loops.get(key)!.turns,
    });
    const loops = [...this.loops.values()].map((l) => ({
      ...l,
      atMostInOneRun: counts.ofLoop(l.key),
    }));
    return { functions: this.functions(counts), loops };
  }

  private start(cycle: Cycle): void {
    this.started.add(cycle);
    const place = cycle.places[0] ?? namePlace(this.entry);
    const members = [...this.reached.values()].filter((f) => this.cycles.get(f.source) === cycle);
    const first = members.find((f) => f.source.span !== undefined)?.source;
    this.loop(cycle.loop, cycle.places, place, { inFunction: first, depth: 1 });
  }

  private withCycle(f: FuncDecl): { source: FuncDecl; cycle: Cycle | undefined } {
    const source = this.program.originOf(f)!.fn;
    return { source, cycle: this.cycles.get(source) };
  }

  private body(f: Reached, body: readonly Stmt[], depth = 0): void {
    for (const s of body) this.stmt(f, s, depth);
  }

  private stmt(f: Reached, s: Stmt, depth: number): void {
    if (s.s !== 'for') {
      eachStmtExpr(
        s,
        (e) => this.calls(f, e),
        (b) => this.stmt(f, b, depth),
      );
      return;
    }
    const loop = this.program.loopOf(s)!;
    const callers = byLine([...f.sites.values()]);
    const at =
      loop.at !== undefined ? [loop.at] : callers.length > 0 ? callers : [namePlace(this.entry)];
    const place = at[0]!;
    const inFunction = f.source.span === undefined ? undefined : f.source;
    this.loop(loop, at, place, { inFunction, depth: depth + 1 });
    this.stmt(f, s.init, depth);
    this.calls(f, s.cond);
    this.stmt(f, s.update, depth + 1);
    this.body(f, s.body, depth + 1);
  }

  private loop(
    loop: SourceLoop,
    at: readonly Place[],
    place: Place,
    within: Pick<LoopRuns, 'inFunction' | 'depth'>,
  ): void {
    const turns =
      typeof loop.turns === 'number'
        ? exactly(loop.turns)
        : notKnown({ file: place.file, line: place.line, reason: loop.turns.reason });
    const before = this.loops.get(loop.key);
    this.loops.set(loop.key, {
      key: loop.key,
      ...within,
      at,
      byCompiler: loop.byCompiler,
      turns: before === undefined ? turns : larger(before.turns, turns, place),
    });
  }

  private calls(f: Reached, e: Expr): void {
    eachExpr(e, (x) => {
      const callee = x.op === 'call' ? this.reached.get(x.fn) : undefined;
      if (callee === undefined) return;
      const site = this.program.originOf(x)?.site;
      const from =
        f.source.span === undefined || site === undefined ? [...f.sites.values()] : [site];
      for (const s of from) callee.sites.set(s.key, s);
    });
  }

  private functions(counts: RunCounts): readonly FunctionRuns[] {
    const out = new Map<string, { decl: FuncDecl; sites: Map<string, Site> }>();
    for (const { source, sites } of this.reached.values()) {
      if (source.span === undefined) continue;
      const key = `${source.span.file}:${String(source.span.start)}`;
      const before = out.get(key);
      out.set(key, {
        decl: before?.decl ?? source,
        sites: new Map([...(before?.sites ?? []), ...sites]),
      });
    }
    return [...out.values()].map((f) => ({
      decl: f.decl,
      calledAt: byLine([...f.sites.values()]),
      atMostInOneRun: counts.ofFunction(f.decl),
    }));
  }
}

export const runsOf = (program: MarkedProgram, entry: FuncDecl): EntryRuns =>
  new Walk(program, entry).result();
