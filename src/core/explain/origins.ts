import { hasBreakOrContinueOfThisLoop } from '../passes/opt/unroll/body.js';
import type { Expr, FuncDecl, ModuleDecl, SourceSpan, Stmt } from '../ir/index.js';
import { mapChildren, mapStmtExpr } from '../ir/visit.js';
import { fnWrites } from '../passes/effects.js';
import { cycleOf, hasMachineShape, writtenLoopOf } from '../passes/recursion.js';
import { intConsts } from '../passes/opt/unroll.js';
import { inheritSpellings } from '../spelling-plan.js';
import type { Place } from './count.js';
import { RECURSION, turnsOf, type ForStmt, type Turns } from './turns.js';

export interface Site extends Place {
  readonly key: string;
}

export interface SourceLoop {
  readonly key: string;
  readonly at: Place | undefined;
  readonly byCompiler: boolean;
  readonly skipsTurns: boolean;
  readonly turns: Turns;
}

export interface Origin {
  readonly fn: FuncDecl;
  readonly loops: readonly SourceLoop[];
  readonly site: Site | undefined;
  readonly writtenIn: SourceSpan | undefined;
}

export type Marked = Stmt | Expr | FuncDecl;

export interface Cycle {
  readonly members: readonly FuncDecl[];
  readonly places: readonly Place[];
  readonly loop: SourceLoop;
}

export interface MarkedProgram {
  readonly module: ModuleDecl;
  readonly written: readonly FuncDecl[];
  readonly cycles: readonly Cycle[];
  readonly cycleAround: (loop: string) => string | undefined;
  readonly originOf: (node: Marked) => Origin | undefined;
  readonly loopOf: (node: Stmt) => SourceLoop | undefined;
}

export const LOST_RECURSION =
  'internal error of typeshade explain: a copy of the program lost the functions of a recursion ' +
  'as written, so the report would be wrong. Nothing is reported.';

const NO_PLACE: SourceSpan = {
  file: '',
  start: 0,
  length: 0,
  line: 0,
  character: 0,
  endLine: 0,
  endCharacter: 0,
};

const spanIn = (node: Marked): SourceSpan | undefined =>
  (node as { readonly span?: SourceSpan }).span;

export const keyOf = (span: SourceSpan): string => `${span.file}:${String(span.start)}`;

export const placeOf = (span: SourceSpan): Place => ({ file: span.file, line: span.line + 1 });

const bodiesOf = (s: Stmt): readonly (readonly Stmt[])[] => {
  if (s.s === 'for') return [s.body];
  if (s.s === 'if') return [...s.arms.map((a) => a.body), s.elseBody ?? []];
  if (s.s === 'switch') return [...s.cases.map((c) => c.body), s.defaultBody ?? []];
  return [];
};

function spansOfTheNextStatement(
  body: readonly Stmt[],
  out = new Map<Stmt, SourceSpan>(),
): ReadonlyMap<Stmt, SourceSpan> {
  let next: SourceSpan | undefined;
  for (const s of [...body].reverse()) {
    const own = spanIn(s);
    if (own !== undefined) next = own;
    else if (next !== undefined) out.set(s, next);
    for (const inner of bodiesOf(s)) spansOfTheNextStatement(inner, out);
  }
  return out;
}

function numbered(): (key: string) => string {
  const seen = new Map<string, number>();
  return (key) => {
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    return `${key}#${String(n)}`;
  };
}

class Marker {
  private readonly origins = new Map<SourceSpan, Origin>();
  private readonly loops = new Map<SourceSpan, SourceLoop>();
  private readonly written = new Map<ForStmt, SourceLoop>();
  private readonly loopsWrittenIn = new Map<FuncDecl, SourceLoop[]>();
  private readonly kept = new Set<string>();

  constructor(
    private readonly turns: (loop: ForStmt) => Turns,
    private readonly cycles: ReadonlyMap<FuncDecl, Cycle>,
  ) {}

  readonly originOf = (node: Marked): Origin | undefined => this.at(this.origins, node);
  readonly loopOf = (node: Stmt): SourceLoop | undefined => this.at(this.loops, node);

  private at<T>(table: ReadonlyMap<SourceSpan, T>, node: Marked): T | undefined {
    const span = spanIn(node);
    return span === undefined ? undefined : table.get(span);
  }

  stepsOf(cycle: Cycle): readonly SourceLoop[] {
    return cycle.members
      .flatMap((f) => this.loopsWrittenIn.get(f) ?? [])
      .filter((l) => !this.kept.has(l.key));
  }

  private keptFrom(s: ForStmt): SourceLoop | undefined {
    const from = writtenLoopOf(s);
    const loop = from === undefined ? undefined : this.written.get(from);
    if (loop !== undefined) this.kept.add(loop.key);
    return loop;
  }

  func(fn: FuncDecl): FuncDecl {
    const own: SourceLoop[] = [];
    this.loopsWrittenIn.set(fn, own);
    const loopKey = numbered();
    const siteKey = numbered();
    const next = spansOfTheNextStatement(fn.body);
    const mark = (
      own: SourceSpan | undefined,
      around: SourceSpan | undefined,
      loops: readonly SourceLoop[],
      writtenIn: SourceSpan | undefined,
    ): SourceSpan => {
      const from = own ?? around;
      const fresh = { ...(from ?? NO_PLACE) };
      const site =
        from === undefined
          ? undefined
          : { ...placeOf(from), key: own === undefined ? siteKey(keyOf(from)) : keyOf(own) };
      this.origins.set(fresh, { fn, loops, site, writtenIn });
      return fresh;
    };
    const expr = (
      e: Expr,
      around: SourceSpan | undefined,
      loops: readonly SourceLoop[],
      writtenIn: SourceSpan | undefined,
    ): Expr => {
      const own = spanIn(e);
      const written = own ?? writtenIn;
      const inside = mapChildren(e, (c) => expr(c, own ?? around, loops, written));
      return { ...inside, span: mark(own, around, loops, written) } as Expr;
    };
    const stmt = (s: Stmt, around: SourceSpan | undefined, loops: readonly SourceLoop[]): Stmt => {
      const written = spanIn(s);
      const here = written ?? next.get(s) ?? around;
      const e = (x: Expr): Expr => expr(x, here, loops, written);
      const inner = (b: Stmt): Stmt => stmt(b, here, loops);
      const span = mark(undefined, here, loops, written);
      if (s.s !== 'for') return { ...mapStmtExpr(s, e, inner), span };
      const kept = this.keptFrom(s);
      const cycle = this.cycles.get(fn)?.loop;
      if (kept === undefined && cycle !== undefined && own.includes(cycle))
        throw new Error(LOST_RECURSION);
      const loop: SourceLoop = kept ??
        cycle ?? {
          key: loopKey(written === undefined ? `in ${fn.name}` : keyOf(written)),
          at: here === undefined ? undefined : placeOf(here),
          byCompiler: written === undefined,
          skipsTurns: hasBreakOrContinueOfThisLoop(s.body),
          turns: this.turns(s),
        };
      this.loops.set(span, loop);
      this.written.set(s, loop);
      own.push(loop);
      return {
        ...s,
        span,
        init: inner(s.init),
        cond: e(s.cond),
        update: inner(s.update),
        body: s.body.map((b) => stmt(b, here, [...loops, loop])),
      };
    };
    const span = mark(fn.span, undefined, [], fn.span);
    return { ...fn, span, body: fn.body.map((s) => stmt(s, fn.span, [])) };
  }
}

const placesOf = (members: readonly FuncDecl[]): readonly Place[] =>
  members.flatMap(({ nameSpan, span }) => {
    const at = nameSpan ?? span;
    return at === undefined ? [] : [placeOf(at)];
  });

function cyclesIn(funcs: readonly FuncDecl[]): ReadonlyMap<FuncDecl, Cycle> {
  return new Map(
    funcs.flatMap((machine) => {
      const members = cycleOf(machine);
      if (members === undefined && hasMachineShape(machine)) throw new Error(LOST_RECURSION);
      if (members === undefined) return [];
      const places = placesOf(members);
      const key = members.map((f) => (f.span === undefined ? f.name : keyOf(f.span))).join();
      const loop = {
        key: `runs ${key}`,
        at: places[0],
        byCompiler: true,
        skipsTurns: false,
        turns: { reason: RECURSION },
      };
      return [[machine, { members, places, loop }] as const];
    }),
  );
}

export function markOrigins(authored: ModuleDecl): MarkedProgram {
  const cycles = cyclesIn(authored.funcs);
  const members = new Map([...cycles.values()].flatMap((c) => c.members.map((f) => [f.name, f])));
  const asWritten = authored.funcs
    .filter((f) => !cycles.has(f))
    .map((f) => members.get(f.name) ?? f);
  const writes = fnWrites({ ...authored, funcs: asWritten });
  const consts = intConsts(authored);
  const marker = new Marker((loop) => turnsOf(loop, writes, consts), cycles);
  const written = asWritten.map((f) => marker.func(f));
  const funcs = authored.funcs.map((f) => marker.func(f));
  const all = [...cycles.values()];
  const steps = new Map(all.flatMap((c) => marker.stepsOf(c).map((l) => [l.key, c.loop.key])));
  return {
    module: inheritSpellings({ ...authored, funcs }, authored),
    written,
    cycles: all,
    cycleAround: (loop) => steps.get(loop),
    originOf: marker.originOf,
    loopOf: marker.loopOf,
  };
}
