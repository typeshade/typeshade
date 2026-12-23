import type { Expr, FuncDecl, ModuleDecl } from '../../ir/nodes.js';
import { isKnownIntrinsic } from '../../intrinsics.js';
import { moduleUsesF64 } from '../fp64-lower/usage.js';
import { levelsOf, whole, type Flow } from './double-flow/flow.js';
import { Shapes } from './double-flow/shapes.js';
import { Walk, type Outcome, type Program } from './double-flow/walk.js';
import { refuse } from './refusal.js';
import { isDiffType } from './tangent-types.js';

class DoubleFlow implements Program {
  readonly shapes: Shapes;
  private readonly funcs: ReadonlyMap<string, FuncDecl>;
  private readonly outcomes = new Map<string, Outcome | undefined>();
  private readonly read = new Set<string>();
  private grew = false;

  constructor(
    m: ModuleDecl,
    readonly ownAdjoint: ReadonlySet<string>,
  ) {
    this.shapes = new Shapes(m.structs);
    this.funcs = new Map(m.funcs.map((g) => [g.name, g]));
  }

  resultOf(f: FuncDecl, seeds: ReadonlyMap<string, Flow>): Flow {
    let outcome: Outcome | undefined;
    do {
      this.grew = false;
      this.read.clear();
      outcome = this.outcomeOf(f, seeds);
    } while (this.grew);
    return outcome?.result ?? 'none';
  }

  calleeOf(e: Extract<Expr, { op: 'call' }>): FuncDecl | undefined {
    return e.declRef === undefined && isKnownIntrinsic(e.fn) ? undefined : this.funcs.get(e.fn);
  }

  outcomeOf(f: FuncDecl, names: ReadonlyMap<string, Flow>): Outcome | undefined {
    const key = JSON.stringify([f.name, ...names]);
    if (this.read.has(key)) return this.outcomes.get(key);
    this.read.add(key);
    const outcome = new Walk(this, f, names).outcome();
    if (levelsOf([outcome]) !== levelsOf([this.outcomes.get(key)])) this.grew = true;
    this.outcomes.set(key, outcome);
    return outcome;
  }
}

export function refuseDoubleFlow(
  m: ModuleDecl,
  fn: string,
  seeds: ReadonlyMap<string, Flow>,
  ownAdjoint: readonly string[],
): void {
  const f = m.funcs.find((g) => g.name === fn);
  if (f === undefined || !isDiffType(f.ret) || !moduleUsesF64(m)) return;
  const taken = f.params.filter((p) => isDiffType(p.type)).map((p) => p.name);
  if (![...seeds.keys()].every((name) => taken.includes(name))) return;
  const result = whole(new DoubleFlow(m, new Set(ownAdjoint)).resultOf(f, seeds));
  if (typeof result === 'object')
    throw refuse(
      `${result.sentence}; grad carries a derivative through f32, float-vector and float-matrix values only`,
    );
}
