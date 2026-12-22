import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { isFunctionValue } from '../function-values/registry.js';
import type { StructLookup } from '../optional/values.js';
import { TAG_FIELD } from '../tagged/hierarchy.js';
import { keepsAnArgument } from './kept-argument.js';
import { celledIn } from '../function-values/cells/registry.js';
import { ownStorage, paramsOf, placeOf, type Place } from './written-while-held.js';

type Funcs = ReadonlyMap<string, FuncDecl>;

export type CanHold = (type: ShaderType) => boolean;

export function holdersOf(
  literals: { has(name: string): boolean },
  structs: StructLookup,
): CanHold {
  const canHold = (type: ShaderType, open: ReadonlySet<string>): boolean => {
    if (type.kind === 'array') return canHold(type.elem, open);
    if (type.kind !== 'struct' || open.has(type.name)) return false;
    const decl = structs(type.name);
    if (literals.has(type.name) || isFunctionValue(type) || decl === undefined) return true;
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

export interface LiteralLife {
  readonly isKnown: boolean;
  readonly leaves: 'not' | 'in the result' | 'elsewhere';
  readonly isWrittenByName: boolean;
  readonly isWrittenOtherwise: boolean;
}

export interface Asked {
  readonly owner: FuncDecl;
  readonly captured: string | undefined;
  readonly handedAt?: number;
  readonly builds: Builds;
  readonly funcs: Funcs;
  readonly canHold: CanHold;
  readonly isOtherWrite: (place: Place) => boolean;
  readonly writtenBy: (call: Expr & { readonly op: 'call' }) => readonly Place[];
}

export type Builds = (e: Expr) => boolean;

export const buildsOver =
  (captured: string, canHold: CanHold): Builds =>
  (e) =>
    e.op === 'construct' && canHold(e.type) && e.args.some((a) => named(a) === captured);

export function lifeOfLiteral(asked: Asked): LiteralLife {
  const built: Expr[] = [];
  for (const { s } of stepsOf(asked.owner.body))
    eachOwnExpr(s, (e) => void (asked.builds(e) && built.push(e)));
  const lives = built.map((one) => lifeOfOne({ ...asked, builds: (e) => e === one }));
  if (lives.length === 0) lives.push(lifeOfOne(asked));
  const leaves = lives.map((l) => l.leaves);
  return {
    isKnown: built.length > 0,
    leaves: leaves.includes('elsewhere')
      ? 'elsewhere'
      : leaves.includes('in the result')
        ? 'in the result'
        : 'not',
    isWrittenByName: lives.some((l) => l.isWrittenByName),
    isWrittenOtherwise: lives.some((l) => l.isWrittenOtherwise),
  };
}

function lifeOfOne(asked: Asked): LiteralLife {
  const { owner, captured, builds, funcs, canHold } = asked;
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
  if ([...holders].some((h) => celledIn(owner.name).has(h))) escapes = true;

  const declared = new Map<string, Step>();
  const made: Step[] = [];
  const uses: { readonly name: string; readonly step: Step }[] = [];
  const byName: number[] = [];
  const otherwise: number[] = [];
  const write = (place: Place, at: number): void => {
    if (place.root !== undefined && place.root === captured) byName.push(at);
    else if (asked.isOtherWrite(place)) otherwise.push(at);
  };
  for (const step of steps) {
    const { s, at } = step;
    const beforeBuilt = new Set<Expr>();
    if ((s.s === 'let' || s.s === 'var') && !declared.has(s.name)) declared.set(s.name, step);
    if (s.s === 'assign' || s.s === 'assignOp') write(placeOf(s.target), at + 0.5);
    eachOwnExpr(s, (e) => {
      const name = named(e);
      if (builds(e)) {
        made.push(step);
        beforeBuilt.add(e);
        const early = e.op === 'call' ? e.args.slice(0, (asked.handedAt ?? 0) + 1) : [e];
        for (const a of early) eachExpr(a, (x) => void beforeBuilt.add(x));
      }
      if (name !== undefined && holders.has(name)) uses.push({ name, step });
      if (e.op !== 'call') return;
      for (const place of asked.writtenBy(e)) write(place, beforeBuilt.has(e) ? at - 0.5 : at);
    });
  }
  if (made.length === 0)
    return {
      isKnown: false,
      leaves: 'elsewhere',
      isWrittenByName: byName.length > 0,
      isWrittenOtherwise: otherwise.length > 0,
    };

  const repeats = (step: Step, name: string | undefined): readonly Loop[] =>
    step.loops.filter(
      (l) => (name === undefined ? undefined : declared.get(name))?.loops.includes(l) !== true,
    );
  const starts = made.map((m) => {
    const kept = escapes ? m.loops : [...holders].flatMap((h) => repeats(m, h));
    const again = kept.filter((l) => repeats(m, captured).includes(l));
    return Math.min(m.at, ...again.map((l) => l.start));
  });
  const ends = uses.map(({ name, step }) =>
    Math.max(step.at, ...repeats(step, name).map((l) => l.end)),
  );
  const start = Math.min(...starts);
  const end = escapes ? Infinity : Math.max(...made.map((m) => m.at), ...ends);
  const isMeanwhile = (w: number): boolean => w >= start && w <= end;
  return {
    isKnown: true,
    leaves: escapes ? 'elsewhere' : isReturned ? 'in the result' : 'not',
    isWrittenByName: byName.some(isMeanwhile),
    isWrittenOtherwise: otherwise.some(isMeanwhile),
  };
}
