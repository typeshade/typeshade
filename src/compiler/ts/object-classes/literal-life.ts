import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { isFunctionValue } from '../function-values/registry.js';
import type { StructLookup } from '../optional/values.js';
import { TAG_FIELD } from '../tagged/hierarchy.js';
import { ownStorage, paramsOf, placeOf } from './written-while-held.js';

type Funcs = ReadonlyMap<string, FuncDecl>;

export type CanHold = (type: ShaderType) => boolean;

export function holdersOf(literal: string, structs: StructLookup): CanHold {
  const canHold = (type: ShaderType, open: ReadonlySet<string>): boolean => {
    if (type.kind === 'array') return canHold(type.elem, open);
    if (type.kind !== 'struct' || open.has(type.name)) return false;
    const decl = structs(type.name);
    if (type.name === literal || isFunctionValue(type) || decl === undefined) return true;
    const inner = new Set([...open, type.name]);
    return decl.fields.some((f) => f.name === TAG_FIELD || canHold(f.type, inner));
  };
  return (type) => canHold(type, new Set());
}

interface Loop {
  readonly start: number;
  end: number;
}

interface Step {
  readonly s: Stmt;
  readonly at: number;
  readonly loops: readonly Loop[];
}

function stepsOf(body: readonly Stmt[]): readonly Step[] {
  const steps: Step[] = [];
  const walk = (s: Stmt, loops: readonly Loop[]): void => {
    const at = steps.length;
    const loop: Loop | undefined = s.s === 'for' ? { start: at, end: at } : undefined;
    const inner = loop === undefined ? loops : [...loops, loop];
    steps.push({ s, at, loops: inner });
    eachStmtExpr(
      s,
      () => undefined,
      (b) => walk(b, inner),
    );
    if (loop !== undefined) loop.end = steps.length;
  };
  for (const s of body) walk(s, []);
  return steps;
}

function eachOwnExpr(s: Stmt, visit: (e: Expr) => void): void {
  eachStmtExpr(
    s,
    (e) => eachExpr(e, visit),
    () => undefined,
  );
}

const named = (e: Expr): string | undefined =>
  e.op === 'varref' || e.op === 'param' ? e.name : undefined;

function keepsAnArgument(start: string, funcs: Funcs, canHold: CanHold): boolean {
  const seen = new Set<string>();
  const queue = [start];
  let keeps = false;
  for (let name = queue.pop(); name !== undefined; name = queue.pop()) {
    const f = funcs.get(name);
    if (f === undefined || seen.has(name)) continue;
    seen.add(name);
    const own = ownStorage(f);
    for (const { s } of stepsOf(f.body)) {
      const root = s.s === 'assign' ? placeOf(s.target).root : undefined;
      if (s.s === 'assign' && canHold(s.expr.type) && (root === undefined || !own.has(root)))
        keeps = true;
      eachOwnExpr(s, (e) => void (e.op === 'call' && queue.push(e.fn)));
    }
  }
  return keeps;
}

export interface LiteralLife {
  readonly isKnown: boolean;
  readonly leaves: 'not' | 'in the result' | 'elsewhere';
  readonly isWrittenMeanwhile: boolean;
}

export type Builds = (e: Expr) => boolean;

export const buildsOver =
  (captured: string, canHold: CanHold): Builds =>
  (e) =>
    e.op === 'construct' && canHold(e.type) && e.args.some((a) => named(a) === captured);

export function lifeOfLiteral(
  owner: FuncDecl,
  captured: string,
  builds: Builds,
  funcs: Funcs,
  canHold: CanHold,
): LiteralLife {
  const steps = stepsOf(owner.body);
  const own = ownStorage(owner);
  const params = new Set(owner.params.map((p) => p.name));
  const holders = new Set<string>();
  let escapes = false;
  let isReturned = false;

  const carries = (e: Expr): boolean => {
    let found = false;
    eachExpr(e, (x) => {
      const name = named(x);
      if (builds(x) || (name !== undefined && holders.has(name))) found = true;
    });
    return found;
  };
  const give = (root: string | undefined): void => {
    if (root === undefined || !own.has(root) || params.has(root)) escapes = true;
    if (root !== undefined) holders.add(root);
  };
  const follow = (s: Stmt): void => {
    if (s.s === 'let' && canHold(s.expr.type) && carries(s.expr)) holders.add(s.name);
    if (s.s === 'var' && canHold(s.type) && s.init !== undefined && carries(s.init))
      holders.add(s.name);
    if (s.s === 'assign' && canHold(s.expr.type) && carries(s.expr)) give(placeOf(s.target).root);
    if (s.s === 'return' && s.expr !== undefined && canHold(s.expr.type) && carries(s.expr))
      isReturned = true;
    eachOwnExpr(s, (e) => {
      if (e.op !== 'call' || !e.args.some((a) => canHold(a.type) && carries(a))) return;
      if (keepsAnArgument(e.fn, funcs, canHold)) escapes = true;
      paramsOf(e, funcs).forEach((p, i) => {
        const to = e.args[i];
        if (p.mode === 'inout' && to !== undefined && canHold(p.type)) give(placeOf(to).root);
      });
    });
  };
  for (let size = -1; size !== holders.size;) {
    size = holders.size;
    for (const { s } of steps) follow(s);
  }

  const declared = new Map<string, Step>();
  const made: Step[] = [];
  const uses: { readonly name: string; readonly step: Step }[] = [];
  const writes: number[] = [];
  for (const step of steps) {
    const { s, at } = step;
    if ((s.s === 'let' || s.s === 'var') && !declared.has(s.name)) declared.set(s.name, step);
    if ((s.s === 'assign' || s.s === 'assignOp') && placeOf(s.target).root === captured)
      writes.push(at + 0.5);
    eachOwnExpr(s, (e) => {
      const name = named(e);
      if (builds(e)) made.push(step);
      if (name !== undefined && holders.has(name)) uses.push({ name, step });
      if (e.op !== 'call') return;
      paramsOf(e, funcs).forEach((p, i) => {
        const to = e.args[i];
        if (p.mode === 'inout' && to !== undefined && placeOf(to).root === captured)
          writes.push(at);
      });
    });
  }
  if (made.length === 0)
    return {
      isKnown: false,
      leaves: 'elsewhere',
      isWrittenMeanwhile: writes.length > 0,
    };

  const repeats = (step: Step, name: string): readonly Loop[] =>
    step.loops.filter((l) => declared.get(name)?.loops.includes(l) !== true);
  const starts = made.map((m) => {
    const again = [...holders].flatMap((h) =>
      repeats(m, h).filter((l) => repeats(m, captured).includes(l)),
    );
    return Math.min(m.at, ...again.map((l) => l.start));
  });
  const ends = uses.map(({ name, step }) =>
    Math.max(step.at, ...repeats(step, name).map((l) => l.end)),
  );
  const start = Math.min(...starts);
  const end = escapes ? Infinity : Math.max(...made.map((m) => m.at), ...ends);
  return {
    isKnown: true,
    leaves: escapes ? 'elsewhere' : isReturned ? 'in the result' : 'not',
    isWrittenMeanwhile: writes.some((w) => w >= start && w <= end),
  };
}
