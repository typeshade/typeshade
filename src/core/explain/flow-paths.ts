import type { Place, Unknown } from './count.js';
import { Flows, type Flow } from './flow.js';
import type { Measure } from './measures.js';
import type { Paths, TurnParts, Way } from './path-walk.js';
import type { ForStmt } from './turns.js';

export type LoopTurns = { readonly turns: number; readonly at: Place } | { readonly once: Unknown };

export class FlowPaths<V> implements Paths<Flow<V>> {
  readonly flows: Flows<V>;
  readonly pass: Flow<V>;

  constructor(
    readonly measure: Measure<V>,
    private readonly turnsOf: (loop: ForStmt) => LoopTurns,
    private readonly inEachTurn: (loop: ForStmt, turn: Flow<V>) => void = () => {},
  ) {
    this.flows = new Flows(measure);
    this.pass = this.flows.pass;
  }

  readonly then = (a: Flow<V>, b: Flow<V>): Flow<V> => this.flows.then(a, b);

  readonly leave = (way: 'break' | 'continue' | 'return'): Flow<V> => ({
    [way]: this.measure.nothing,
  });

  readonly outOfSwitch = (f: Flow<V>): Flow<V> => this.flows.joined(f, 'break');
  readonly ofCall = (f: Flow<V>): Flow<V> => this.flows.joined(f, 'return');

  readonly choice = (_: unknown, ways: readonly Way<Flow<V>>[]): Flow<V> =>
    ways
      .map(({ before, body }) => this.flows.then(before, body))
      .reduce((a, b) => this.flows.either(a, b));

  readonly loop = (loop: ForStmt, { cond, body, update }: TurnParts<Flow<V>>): Flow<V> => {
    const turn = this.flows.oneTurn(cond, body, update);
    this.inEachTurn(loop, turn);
    return this.turned(turn, cond, this.turnsOf(loop));
  };

  turned(turn: Flow<V>, last: Flow<V>, counted: LoopTurns): Flow<V> {
    const { nothing, inTurns, inUnknownTurns, countsUnknownTurnsAsOne } = this.measure;
    if ('turns' in counted) {
      const { turns, at } = counted;
      if (turns === 0) return last;
      return this.flows.repeat(turn, last, {
        allTurns: (v) => inTurns(v, turns, at),
        beforeTheLast: (v) => (turns === 1 ? nothing : inTurns(v, turns - 1, at)),
        canBeNone: false,
      });
    }
    const unknown = (v: V): V => inUnknownTurns(v, counted.once);
    if (!countsUnknownTurnsAsOne)
      return this.flows.repeat(turn, last, {
        allTurns: unknown,
        beforeTheLast: unknown,
        canBeNone: true,
      });
    const once = this.flows.repeat(turn, turn.next === undefined ? last : this.pass, {
      allTurns: (v) => v,
      beforeTheLast: () => nothing,
      canBeNone: true,
    });
    return this.flows.mapped(once, unknown);
  }
}
