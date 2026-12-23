import type { Expr, FuncDecl, ModuleDecl } from '../../ir/nodes.js';
import { isBuiltinCall } from '../../builtin-ids.js';
import { constantsOf } from './double-flow/constants.js';
import { Contexts } from './double-flow/contexts.js';
import { levelsOf, whole, type Flow, type Loss } from './double-flow/flow.js';
import type { Names } from './double-flow/names.js';
import { joinedOutcomes, type Outcome } from './double-flow/outcome.js';
import { Shapes } from './double-flow/shapes.js';
import { Walk, type Program } from './double-flow/walk.js';
import { refuse } from './refusal.js';
import { isDiffType } from './tangent-types.js';

class DoubleFlow implements Program {
  readonly shapes: Shapes;
  readonly moduleNames: ReadonlySet<string>;
  readonly constants: ReturnType<typeof constantsOf>;
  private readonly funcs: ReadonlyMap<string, FuncDecl>;
  private readonly outcomes = new Map<string, Outcome | undefined>();
  private readonly read = new Set<string>();
  private readonly contexts = new Contexts(() => {
    this.grew = true;
  });
  private grew = false;

  constructor(
    m: ModuleDecl,
    readonly ownAdjoint: ReadonlySet<string>,
  ) {
    this.shapes = new Shapes(m.structs);
    this.constants = constantsOf(m);
    this.moduleNames = new Set([...(m.vars ?? []), ...m.bindings].map((v) => v.name));
    this.funcs = new Map(m.funcs.map((g) => [g.name, g]));
  }

  resultOf(f: FuncDecl, seeds: Names): Flow {
    let outcome: Outcome | undefined;
    do {
      this.grew = false;
      this.read.clear();
      outcome = this.outcomeOf(f, seeds);
    } while (this.grew);
    return outcome?.result ?? 'none';
  }

  calleeOf(e: Extract<Expr, { op: 'call' }>): FuncDecl | undefined {
    return isBuiltinCall(e) ? undefined : this.funcs.get(e.fn);
  }

  outcomeOf(f: FuncDecl, given: Names): Outcome | undefined {
    const { key, names } = this.contexts.of(f.name, given);
    if (this.read.has(key)) return this.outcomes.get(key);
    this.read.add(key);
    const before = this.outcomes.get(key);
    const outcome = joinedOutcomes(before, new Walk(this, f, names).outcome());
    if (levelsOf([outcome]) !== levelsOf([before])) this.grew = true;
    this.outcomes.set(key, outcome);
    return outcome;
  }
}

function lossOf(
  m: ModuleDecl,
  fn: string,
  seeds: ReadonlyMap<string, Flow>,
  ownAdjoint: readonly string[],
): Loss | undefined {
  const f = m.funcs.find((g) => g.name === fn);
  if (f === undefined || !isDiffType(f.ret)) return undefined;
  const taken = f.params.filter((p) => isDiffType(p.type)).map((p) => p.name);
  if (![...seeds.keys()].every((name) => taken.includes(name))) return undefined;
  const result = whole(new DoubleFlow(m, new Set(ownAdjoint)).resultOf(f, new Map(seeds)));
  return typeof result === 'object' ? result : undefined;
}

const CARRIED = 'grad carries a derivative through f32, float-vector and float-matrix values only';

export function derivedWithNoLoss<T>(
  m: ModuleDecl,
  fn: string,
  seeds: ReadonlyMap<string, Flow>,
  ownAdjoint: readonly string[],
  derive: () => T,
): T {
  const loss = lossOf(m, fn, seeds, ownAdjoint);
  if (loss !== undefined && loss.insteadWrite === undefined)
    throw refuse(`${loss.sentence}; ${CARRIED}`);
  const derived = derive();
  if (loss !== undefined) throw refuse(`${loss.sentence}; ${CARRIED}, so ${loss.insteadWrite}`);
  return derived;
}
