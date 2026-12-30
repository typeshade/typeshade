import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import type { SourceSpan } from '../../../core/ir/span.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { fnEffectsOf, atomicWriteRoot, fnWrites } from '../../../core/passes/effects.js';
import { collectLocals } from '../../../core/passes/opt/expr-utils.js';
import { isObjectOrList } from '../object-type.js';

interface Argument {
  readonly root: Expr;
  readonly callee: FuncDecl | undefined;
  readonly parameter: string;
}

export interface Write {
  readonly variable: string;
  readonly span: SourceSpan | undefined;
  readonly in: FuncDecl;
  readonly step: Step;
  readonly argument: Argument | undefined;
}

export interface Step {
  readonly reads: Set<string>;
  readonly readAt: Map<Expr, string>;
  readonly calls: Map<FuncDecl, SourceSpan | undefined>;
}

export interface Uses {
  readonly writes: Write[];
  readonly steps: Step[];
}

const parameterKey = (name: string): string => `param ${name}`;

const isObject = ({ type }: FuncDecl['params'][number]): boolean => isObjectOrList(type);

const rootOf = (e: Expr): Expr => (e.op === 'index' || e.op === 'member' ? rootOf(e.base) : e);

interface Handed {
  readonly step: Step;
  readonly root: Expr;
  readonly variable: string;
  readonly callee: FuncDecl;
  readonly parameter: string;
}

function dropHandedOn(uses: ReadonlyMap<FuncDecl, Uses>, handed: readonly Handed[]): void {
  const roots = new Set(handed.map((h) => h.root));
  const reading = new Map<FuncDecl, Set<string>>();
  for (const [fn, { steps }] of uses)
    reading.set(
      fn,
      new Set(
        steps.flatMap((s) => [...s.readAt].flatMap(([e, key]) => (roots.has(e) ? [] : [key]))),
      ),
    );
  const holder = new Map(
    [...uses].flatMap(([fn, { steps }]) => steps.map((s) => [s, fn] as const)),
  );
  const isRead = (h: Handed): boolean =>
    reading.get(h.callee)?.has(parameterKey(h.parameter)) !== false;
  let changed = true;
  while (changed) {
    changed = false;
    for (const h of handed) {
      const own = reading.get(holder.get(h.step)!)!;
      if (own.has(h.variable) || !isRead(h)) continue;
      own.add(h.variable);
      changed = true;
    }
  }
  for (const h of handed) if (!isRead(h)) h.step.readAt.delete(h.root);
}

export function usesOf(
  funcs: readonly FuncDecl[],
  vars: ReadonlySet<string>,
): ReadonlyMap<FuncDecl, Uses> {
  const byName = new Map(funcs.map((f) => [f.name, f]));
  const paramWrites = fnWrites({
    consts: [],
    structs: [],
    bindings: [],
    funcs: [...funcs],
  });
  const out = new Map<FuncDecl, Uses>();
  const handed: Handed[] = [];
  for (const fn of funcs) {
    const owned = new Set(fn.params.map((p) => p.name));
    collectLocals(fn.body, owned);
    const shared = new Set(
      fn.params.filter((p) => p.mode === 'inout' || isObject(p)).map((p) => p.name),
    );
    const keyOf = (e: Expr): string | undefined => {
      if (e.op !== 'varref' && e.op !== 'param') return undefined;
      if (shared.has(e.name)) return parameterKey(e.name);
      return e.op === 'varref' && vars.has(e.name) && !owned.has(e.name) ? e.name : undefined;
    };
    const uses: Uses = { writes: [], steps: [] };
    const walk = (stmt: Stmt): void => {
      const step: Step = {
        reads: new Set(),
        readAt: new Map(),
        calls: new Map(),
      };
      uses.steps.push(step);
      let overwritten = stmt.s === 'assign' ? rootOf(stmt.target) : undefined;
      const write = (
        target: Expr | undefined,
        span: SourceSpan | undefined,
        through?: Omit<Argument, 'root'>,
      ): void => {
        if (target === undefined) return;
        const root = rootOf(target);
        const variable = keyOf(root);
        if (variable === undefined) return;
        const argument = through === undefined ? undefined : { ...through, root };
        uses.writes.push({ variable, span, in: fn, step, argument });
      };
      const handOn = (given: Expr | undefined, callee: FuncDecl, parameter: string): void => {
        if (given === undefined) return;
        const root = rootOf(given);
        const variable = keyOf(root);
        if (variable !== undefined) handed.push({ step, root, variable, callee, parameter });
      };
      if (stmt.s === 'assign' || stmt.s === 'assignOp') write(stmt.target, stmt.span);
      eachStmtExpr(
        stmt,
        (expr) =>
          eachExpr(expr, (e) => {
            const key = keyOf(e);
            if (e === overwritten) overwritten = undefined;
            else if (key !== undefined) {
              step.readAt.set(e, key);
            }
            if (e.op !== 'call') return;
            const callee = byName.get(e.fn) ?? e.declRef;
            if (callee === undefined) {
              const root = atomicWriteRoot(e);
              if (root !== undefined)
                write(e.args[0], e.span ?? stmt.span, { callee, parameter: '' });
              return;
            }
            if (!step.calls.has(callee)) step.calls.set(callee, e.span ?? stmt.span);
            callee.params.forEach((p, i) => {
              if (p.mode === 'inout' || isObject(p)) handOn(e.args[i], callee, p.name);
              if (p.mode === 'inout' && fnEffectsOf(callee.name, paramWrites).params.has(i))
                write(e.args[i], e.span ?? stmt.span, { callee, parameter: p.name });
            });
          }),
        walk,
      );
    };
    for (const stmt of fn.body) walk(stmt);
    out.set(fn, uses);
  }
  dropHandedOn(out, handed);
  for (const { steps } of out.values())
    for (const step of steps) for (const key of step.readAt.values()) step.reads.add(key);
  return out;
}

export function ignoresObject(
  fn: FuncDecl,
  index: number,
  uses: ReadonlyMap<FuncDecl, Uses>,
): boolean {
  const parameter = fn.params[index];
  return (
    parameter !== undefined &&
    isObject(parameter) &&
    uses.get(fn)?.steps.every((step) => !step.reads.has(parameterKey(parameter.name))) === true
  );
}

export function reachedFrom(
  entry: FuncDecl,
  uses: ReadonlyMap<FuncDecl, Uses>,
): ReadonlySet<FuncDecl> {
  const seen = new Set<FuncDecl>([entry]);
  for (const fn of seen)
    for (const step of uses.get(fn)?.steps ?? [])
      for (const callee of step.calls.keys()) seen.add(callee);
  return seen;
}

export const readsReached = (
  from: ReadonlySet<FuncDecl>,
  uses: ReadonlyMap<FuncDecl, Uses>,
  variable: string,
): boolean => [...from].some((f) => uses.get(f)?.steps.some((step) => step.reads.has(variable)));

interface Caller {
  readonly caller: FuncDecl;
  readonly step: Step;
}

export function callersIn(
  uses: ReadonlyMap<FuncDecl, Uses>,
): ReadonlyMap<FuncDecl, readonly Caller[]> {
  const callers = new Map<FuncDecl, Caller[]>();
  for (const [caller, { steps }] of uses)
    for (const step of steps)
      for (const callee of step.calls.keys()) {
        const known = callers.get(callee);
        if (known === undefined) callers.set(callee, [{ caller, step }]);
        else known.push({ caller, step });
      }
  return callers;
}

export function reaching(
  targets: Iterable<FuncDecl>,
  callers: ReadonlyMap<FuncDecl, readonly Caller[]>,
  skipped?: Step,
): ReadonlySet<FuncDecl> {
  const seen = new Set(targets);
  for (const fn of seen)
    for (const { caller, step } of callers.get(fn) ?? []) if (step !== skipped) seen.add(caller);
  return seen;
}

export const readersOf = (
  uses: ReadonlyMap<FuncDecl, Uses>,
  variable: string,
  skipped: Step,
): readonly FuncDecl[] =>
  [...uses]
    .filter(([, { steps }]) => steps.some((s) => s !== skipped && s.reads.has(variable)))
    .map(([fn]) => fn);

export function writtenAt(write: Write, uses: ReadonlyMap<FuncDecl, Uses>): readonly Write[] {
  if (write.span !== undefined) return [write];
  const callers = [...uses].flatMap(([caller, { steps }]) =>
    steps.flatMap((step) => {
      const span = step.calls.get(write.in);
      return span === undefined ? [] : [{ ...write, span, in: caller, step }];
    }),
  );
  return callers.length === 0 ? [write] : callers;
}

const readsBeside = (w: Write): boolean =>
  [...w.step.readAt].some(([e, key]) => e !== w.argument?.root && key === w.variable);

function observesParameter(
  callee: FuncDecl,
  parameter: string,
  uses: ReadonlyMap<FuncDecl, Uses>,
  seen: Set<string>,
): boolean {
  const variable = parameterKey(parameter);
  const visit = `${callee.name} ${variable}`;
  if (seen.has(visit)) return false;
  seen.add(visit);
  const { writes, steps } = uses.get(callee) ?? { writes: [], steps: [] };
  return writes.some(
    (w) =>
      w.variable === variable &&
      (steps.some((step) => step !== w.step && step.reads.has(variable)) ||
        (w.argument !== undefined &&
          (readsBeside(w) ||
            (w.argument.callee !== undefined &&
              observesParameter(w.argument.callee, w.argument.parameter, uses, seen))))),
  );
}

export function callObservesWrite(w: Write, uses: ReadonlyMap<FuncDecl, Uses>): boolean {
  if (w.argument === undefined) return false;
  const { callee, parameter } = w.argument;
  return (
    readsBeside(w) ||
    [...w.step.calls.keys()].some((f) => readsReached(reachedFrom(f, uses), uses, w.variable)) ||
    (callee !== undefined && observesParameter(callee, parameter, uses, new Set()))
  );
}
