// Verifies: Rule 11.13 (docs/language-design.md; traced in reqs/).
import { afterEach, describe, expect, it } from 'bun:test';
import { loadExecutor, type Executor } from './fuse-executors.js';
import { fuseSlot } from './fuse-scope.js';

const before = fuseSlot.planner;

afterEach(() => {
  fuseSlot.planner = before;
});

const executor: Executor = { runPlan: () => Promise.reject(new Error('not run')) };

describe('the loader of the fuse executor', () => {
  it('shares one load between concurrent first uses, and keeps its result', async () => {
    let loads = 0;
    fuseSlot.planner = () => {
      loads++;
      return Promise.resolve(executor);
    };
    const [a, b] = [loadExecutor(), loadExecutor()];
    expect(a).toBe(b);
    expect(await a).toBe(executor);
    expect(loadExecutor()).toBe(a);
    expect(loads).toBe(1);
  });

  it('loads again at the next use after a load that failed', async () => {
    let loads = 0;
    const failure = new TypeError('Failed to fetch dynamically imported module');
    fuseSlot.planner = () => (++loads === 1 ? Promise.reject(failure) : Promise.resolve(executor));
    const [a, b] = [loadExecutor(), loadExecutor()];
    expect(a).toBe(b);
    await expect(a).rejects.toBe(failure);
    expect(await loadExecutor()).toBe(executor);
    expect(loads).toBe(2);
  });
});
