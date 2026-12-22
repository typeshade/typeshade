import type { API } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { SnapshotPool, type Pooled } from './snapshot-pool.js';

const api = (): API => ({}) as API;

function pooled(log: string[], name: string): Pooled {
  return { dispose: () => log.push(`dispose ${name}`), drop: () => log.push(`drop ${name}`) };
}

describe('the snapshot pool', () => {
  it('disposes the least recently touched item above its limit', () => {
    const log: string[] = [];
    const pool = new SnapshotPool(2);
    const live = api();
    const [a, b, c] = ['a', 'b', 'c'].map((name) => pooled(log, name)) as [Pooled, Pooled, Pooled];
    pool.touch(live, a);
    pool.touch(live, b);
    pool.touch(live, a);
    pool.touch(live, c);
    expect(log).toEqual(['dispose b']);
    expect(pool.size).toBe(2);
  });

  it('never disposes the item that was touched last', () => {
    const log: string[] = [];
    const pool = new SnapshotPool(1);
    const live = api();
    const [a, b] = ['a', 'b'].map((name) => pooled(log, name)) as [Pooled, Pooled];
    pool.touch(live, a);
    pool.touch(live, b);
    expect(log).toEqual(['dispose a']);
    pool.touch(live, b);
    expect(log).toEqual(['dispose a']);
  });

  it('forgets an item that was released', () => {
    const log: string[] = [];
    const pool = new SnapshotPool(1);
    const live = api();
    const [a, b] = ['a', 'b'].map((name) => pooled(log, name)) as [Pooled, Pooled];
    pool.touch(live, a);
    pool.forget(a);
    pool.touch(live, b);
    expect(log).toEqual([]);
  });

  it('drops without disposing every item that belongs to an API that was replaced', () => {
    const log: string[] = [];
    const pool = new SnapshotPool(4);
    const [a, b, c] = ['a', 'b', 'c'].map((name) => pooled(log, name)) as [Pooled, Pooled, Pooled];
    pool.touch(api(), a);
    pool.touch(api(), b);
    pool.touch(api(), c);
    expect(log).toEqual(['drop a', 'drop b']);
    expect(pool.size).toBe(1);
  });

  it('never disposes an item that a request holds, and disposes it once the request ends', () => {
    const log: string[] = [];
    const pool = new SnapshotPool(1);
    const live = api();
    const [a, b] = ['a', 'b'].map((name) => pooled(log, name)) as [Pooled, Pooled];
    pool.touch(live, a);
    pool.holding(a, () => pool.touch(live, b));
    expect(log).toEqual([]);
    expect(pool.size).toBe(2);
    pool.touch(live, b);
    expect(log).toEqual(['dispose a']);
  });
});

describe('the retirement of a pooled item', () => {
  it('disposes a retired item at once when no request holds the pool', () => {
    const log: string[] = [];
    const pool = new SnapshotPool(4);
    const a = pooled(log, 'a');
    pool.touch(api(), a);
    pool.retire(a);
    expect(log).toEqual(['dispose a']);
    expect(pool.size).toBe(0);
  });

  it('waits until every request has ended before it disposes a retired item', () => {
    const log: string[] = [];
    const pool = new SnapshotPool(4);
    const live = api();
    const [a, b] = ['a', 'b'].map((name) => pooled(log, name)) as [Pooled, Pooled];
    pool.touch(live, a);
    pool.touch(live, b);
    pool.holding(b, () => {
      pool.retire(a);
      expect(log).toEqual([]);
    });
    expect(log).toEqual(['dispose a']);
    expect(pool.size).toBe(1);
  });

  it('keeps an item that is touched again after it was retired', () => {
    const log: string[] = [];
    const pool = new SnapshotPool(4);
    const live = api();
    const [a, b] = ['a', 'b'].map((name) => pooled(log, name)) as [Pooled, Pooled];
    pool.touch(live, a);
    pool.touch(live, b);
    pool.holding(b, () => {
      pool.retire(a);
      pool.touch(live, a);
    });
    expect(log).toEqual([]);
    expect(pool.size).toBe(2);
  });

  it('drops a retired item whose disposal fails, and disposes the rest', () => {
    const log: string[] = [];
    const pool = new SnapshotPool(4);
    const live = api();
    const failing: Pooled = {
      dispose: () => {
        throw new Error('lost');
      },
      drop: () => log.push('drop failing'),
    };
    const b = pooled(log, 'b');
    pool.touch(live, failing);
    pool.touch(live, b);
    pool.holding(b, () => {
      pool.retire(failing);
      pool.retire(b);
    });
    expect(log).toEqual(['drop failing', 'dispose b']);
    expect(pool.size).toBe(0);
  });
});
