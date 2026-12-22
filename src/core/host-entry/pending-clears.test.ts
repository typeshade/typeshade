import { describe, expect, it } from 'bun:test';
import type { GpuBuffer } from '../host-entry.js';
import {
  pendingClears,
  restorePendingClears,
  takePendingClears,
  type Clearable,
  type TakenClears,
} from './pending-clears.js';

const buffer = () => ({}) as GpuBuffer;
const waiting = (size: number): Clearable => ({ clearPending: true, gpu: { size } });

describe('the pending clears of the buffers a call binds', () => {
  it('takes each waiting clear once, in order, and skips a buffer that waits for nothing', () => {
    const [a, b, c] = [buffer(), buffer(), buffer()];
    const [pa, pb] = [waiting(4), waiting(8)];
    pendingClears.set(a, pa);
    pendingClears.set(b, pb);
    const taken: TakenClears = [];
    const cleared: [GpuBuffer, number][] = [];
    takePendingClears([a, c, b, a], taken, (x, size) => cleared.push([x, size]));
    expect(cleared).toEqual([
      [a, 4],
      [b, 8],
    ]);
    expect(taken).toEqual([
      [a, pa],
      [b, pb],
    ]);
    expect([pendingClears.has(a), pendingClears.has(b)]).toEqual([false, false]);
    expect([pa.clearPending, pb.clearPending]).toEqual([false, false]);
  });

  it('puts every taken clear back, also the one whose clear threw', () => {
    const [a, b] = [buffer(), buffer()];
    const [pa, pb] = [waiting(4), waiting(8)];
    pendingClears.set(a, pa);
    pendingClears.set(b, pb);
    const taken: TakenClears = [];
    expect(() =>
      takePendingClears([a, b], taken, (x) => {
        if (x === b) throw new Error('no clear');
      }),
    ).toThrow('no clear');
    restorePendingClears(taken);
    expect(pendingClears.get(a)).toBe(pa);
    expect(pendingClears.get(b)).toBe(pb);
    expect([pa.clearPending, pb.clearPending]).toEqual([true, true]);
    expect(taken).toEqual([]);
  });
});
