import type { Expr, Stmt } from '../ir/index.js';
import type { Flow } from './flow.js';
import { FlowPaths, type LoopTurns } from './flow-paths.js';
import { operationsMeasure, sheetMeasure, type Sheet } from './measures.js';
import type { Place } from './count.js';
import { NO_OPERATIONS, sizeOf, type Operations } from './operations.js';
import type { Paths, TurnParts, Way } from './path-walk.js';
import type { ForStmt } from './turns.js';

interface Arm {
  readonly always: Flow<Operations>;
  readonly reached: Flow<Operations> | undefined;
}

export interface WithArms {
  readonly all: Flow<Sheet>;
  readonly arms: ReadonlyMap<string, Arm>;
}

export const armKey = (branch: string, arm: number): string => `${branch}/${String(arm)}`;

const NO_ARMS: WithArms['arms'] = new Map();

export class ArmPaths implements Paths<WithArms> {
  readonly pass: WithArms;
  private readonly whole: FlowPaths<Sheet>;
  private readonly own: FlowPaths<Operations>;
  private readonly totals = new WeakMap<Flow<Sheet>, Flow<Operations>>();

  constructor(
    at: Place,
    private readonly turnsOf: (loop: ForStmt) => LoopTurns,
    private readonly branchOf: (node: Stmt | Expr, arms: number) => string | undefined,
  ) {
    this.whole = new FlowPaths(sheetMeasure(at), turnsOf);
    this.own = new FlowPaths(operationsMeasure(at), turnsOf);
    this.pass = { all: this.whole.pass, arms: NO_ARMS };
  }

  mostOf(n: WithArms): Sheet {
    return this.whole.flows.most(n.all)!;
  }

  mostWith(n: WithArms, key: string): Operations | undefined {
    const reached = n.arms.get(key)?.reached;
    return reached && this.own.flows.most(reached);
  }

  readonly value = (v: Sheet): WithArms => ({ all: { next: v }, arms: NO_ARMS });

  private totalOf(f: Flow<Sheet>): Flow<Operations> {
    if (f === this.whole.pass) return this.own.pass;
    const known = this.totals.get(f);
    if (known !== undefined) return known;
    const total = this.own.flows.mapped(
      this.whole.flows.mapped(f, (v) => v.total),
      (v) => v,
    );
    this.totals.set(f, total);
    return total;
  }

  private armIn(n: WithArms, key: string): Arm {
    return n.arms.get(key) ?? { always: this.totalOf(n.all), reached: undefined };
  }

  private either(
    a: Flow<Operations> | undefined,
    b: Flow<Operations> | undefined,
  ): Flow<Operations> | undefined {
    return a === undefined || b === undefined ? (a ?? b) : this.own.flows.either(a, b);
  }

  private eachArm(nodes: readonly WithArms[], to: (key: string) => Arm): WithArms['arms'] {
    if (nodes.every((n) => n.arms.size === 0)) return NO_ARMS;
    const keys = new Set(nodes.flatMap((n) => [...n.arms.keys()]));
    return new Map([...keys].map((key) => [key, to(key)]));
  }

  private inSequence(x: Arm, y: Arm): Arm {
    const { flows } = this.own;
    const { next } = x.always;
    return {
      always: flows.then(x.always, y.always),
      reached: this.either(
        x.reached && flows.then(x.reached, y.always),
        next === undefined || y.reached === undefined ? undefined : flows.then({ next }, y.reached),
      ),
    };
  }

  readonly then = (a: WithArms, b: WithArms): WithArms => {
    if (a === this.pass) return b;
    if (b === this.pass) return a;
    return {
      all: this.whole.then(a.all, b.all),
      arms: this.eachArm([a, b], (key) => this.inSequence(this.armIn(a, key), this.armIn(b, key))),
    };
  };

  readonly leave = (way: 'break' | 'continue' | 'return'): WithArms => ({
    all: this.whole.leave(way),
    arms: NO_ARMS,
  });

  private changed(
    n: WithArms,
    whole: (f: Flow<Sheet>) => Flow<Sheet>,
    own: (f: Flow<Operations>) => Flow<Operations>,
  ): WithArms {
    return {
      all: whole(n.all),
      arms: this.eachArm([n], (key) => {
        const { always, reached } = n.arms.get(key)!;
        return { always: own(always), reached: reached && own(reached) };
      }),
    };
  }

  readonly outOfSwitch = (n: WithArms): WithArms =>
    this.changed(n, this.whole.outOfSwitch, this.own.outOfSwitch);
  readonly ofCall = (n: WithArms): WithArms => this.changed(n, this.whole.ofCall, this.own.ofCall);

  readonly choice = (at: Stmt | Expr, ways: readonly Way<WithArms>[]): WithArms => {
    const taken = ways.map((w) => this.then(w.before, w.body));
    const all = taken.map((n) => n.all).reduce((a, b) => this.whole.flows.either(a, b));
    const inArms = this.eachArm(taken, (key) => {
      const each = taken.map((n) => this.armIn(n, key));
      return {
        always: each.map((a) => a.always).reduce((a, b) => this.own.flows.either(a, b)),
        reached: each.map((a) => a.reached).reduce((a, b) => this.either(a, b), undefined),
      };
    });
    const branch = this.branchOf(at, ways.length);
    if (branch === undefined) return { all, arms: inArms };
    const arms = new Map(inArms);
    for (const [i, n] of taken.entries()) {
      const { always } = this.armIn(n, armKey(branch, i));
      arms.set(armKey(branch, i), { always, reached: always });
    }
    const held = ways
      .map((w) => this.mostOf(w.body).total)
      .reduce((a, b) => this.own.measure.plus(a, b));
    if (sizeOf(held) === 0) return { all, arms };
    const holding: Sheet = { total: NO_OPERATIONS, parts: new Map([[branch, held]]) };
    return { all: this.whole.then({ next: holding }, all), arms };
  };

  readonly loop = (loop: ForStmt, { cond, body, update }: TurnParts<WithArms>): WithArms => {
    const all = this.whole.loop(loop, { cond: cond.all, body: body.all, update: update.all });
    const tested = this.then(cond, body);
    const continued = this.changed(
      tested,
      (f) => this.whole.flows.joined(f, 'continue'),
      (f) => this.own.flows.joined(f, 'continue'),
    );
    const turn = this.then(continued, update);
    const turns = this.turnsOf(loop);
    const arms = this.eachArm([turn, cond], (key) =>
      this.inLoop(this.armIn(turn, key), this.armIn(cond, key), turns),
    );
    return { all, arms };
  };

  private inLoop(turn: Arm, test: Arm, counted: LoopTurns): Arm {
    const { flows, measure, turned } = {
      flows: this.own.flows,
      measure: this.own.measure,
      turned: (turns: LoopTurns) => this.own.turned(turn.always, test.always, turns),
    };
    const always = turned(counted);
    if (!('turns' in counted)) {
      const reached = this.either(
        turn.reached && flows.joined(turn.reached, 'break'),
        turn.always.next === undefined ? test.reached : undefined,
      );
      const once = (v: Operations): Operations => measure.inUnknownTurns(v, counted.once);
      return { always, reached: reached && flows.mapped(reached, once) };
    }
    const { turns, at } = counted;
    if (turns === 0) return { always, reached: test.reached };
    const { next } = turn.always;
    const after = (n: number, f: Flow<Operations> | undefined): Flow<Operations> | undefined =>
      f === undefined || (n > 0 && next === undefined)
        ? undefined
        : flows.then({ next: n === 0 ? measure.nothing : measure.inTurns(next!, n, at) }, f);
    const leaving = turn.reached && flows.mapped({ ...turn.reached, next: undefined }, (v) => v);
    const first = turn.reached && flows.then(turn.reached, turned({ turns: turns - 1, at }));
    const reached = [first, after(turns - 1, leaving), after(turns, test.reached)].reduce(
      (a, b) => this.either(a, b),
      undefined,
    );
    return { always, reached: reached && flows.joined(reached, 'break') };
  }
}
