// Verifies: Rule 11.13 (docs/language-design.md; traced in reqs/).
import { afterEach, describe, expect, it, vi } from 'bun:test';

afterEach(() => vi.resetModules());

describe('the fuse planner slot (change 0196)', () => {
  it('is empty until a page imports typeshade/fuse, and typeshade/fuse then installs the planner', async () => {
    vi.resetModules();
    const { fuseSlot } = await import('./fuse-scope.js');
    await import('../runtime.js');
    expect(fuseSlot.planner).toBeUndefined();
    await import('../fuse.js');
    expect(fuseSlot.planner).toBeTypeOf('function');
    const planner = await fuseSlot.planner!();
    expect(planner).toBe(await import('./fuse-plan.js'));
  });

  it('is empty after typeshade/runtime alone, and the executor then loads the in-order runner', async () => {
    vi.resetModules();
    const { fuseSlot } = await import('./fuse-scope.js');
    const runtime = await import('../runtime.js');
    expect(fuseSlot.planner).toBeUndefined();
    const { loadExecutor } = await import('./fuse-executors.js');
    expect(await loadExecutor()).toBe(await import('./fuse-inorder.js'));
    expect(runtime.mergeReports).toBeTypeOf('function');
  });
});
