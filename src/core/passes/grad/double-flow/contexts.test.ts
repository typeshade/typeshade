import { describe, expect, it } from 'bun:test';
import { Contexts } from './contexts.js';
import type { Flow } from './flow.js';
import type { Names } from './names.js';

const stateOf = (i: number): Names => new Map([[`@m${i}`, 'kept']]);
const COUNT = 100;

describe('the states in which the analysis reads a function', () => {
  it('are at most 32 of their own and one that the other calls share', () => {
    let grown = 0;
    const contexts = new Contexts(() => {
      grown++;
    });
    const states = Array.from({ length: COUNT }, (_, i) => contexts.of('g', stateOf(i)));
    expect(new Set(states.map((state) => state.key)).size).toBe(33);
    expect(states[31]!.names).toEqual(stateOf(31));
    expect([...states[99]!.names.keys()]).toEqual(
      Array.from({ length: COUNT - 32 }, (_, i) => `@m${i + 32}`),
    );
    expect(grown).toBe(COUNT - 32);
  });

  it('stay the same when a call comes again', () => {
    let grown = 0;
    const contexts = new Contexts(() => {
      grown++;
    });
    const first = Array.from({ length: COUNT }, (_, i) => contexts.of('g', stateOf(i)).key);
    const before = grown;
    expect(Array.from({ length: COUNT }, (_, i) => contexts.of('g', stateOf(i)).key)).toEqual(
      first,
    );
    expect(grown).toBe(before);
  });

  it('are one for the same carriers in another order and beside names that carry nothing', () => {
    const contexts = new Contexts(() => {});
    const { key } = contexts.of(
      'g',
      new Map([
        ['a', 'kept'],
        ['b', 'kept'],
      ]),
    );
    const other: Names = new Map<string, Flow>([
      ['b', 'kept'],
      ['c', 'none'],
      ['a', 'kept'],
      ['d', ['none', 'none']],
    ]);
    expect(contexts.of('g', other).key).toBe(key);
    expect(contexts.of('g', new Map([['a', 'kept']])).key).not.toBe(key);
  });

  it('are counted for each function', () => {
    const contexts = new Contexts(() => {});
    for (let i = 0; i < COUNT; i++) contexts.of('g', stateOf(i));
    expect(contexts.of('h', stateOf(99)).names).toEqual(stateOf(99));
  });
});
