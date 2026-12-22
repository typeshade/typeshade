import { describe, expect, it } from 'bun:test';
import { withSharedApi } from '../../compiler/ts/program/session.js';
import { heldSnapshots } from '../../testing/typescript-api-handles.js';
import {
  createSessionResources,
  LanguageSession,
  type SessionResources,
} from './language-session.js';
import { request } from './request.js';

const LIB = '"use typeshade";\nexport function twice(x: f32): f32 { return x * 2.; }\n';
const LIMIT = 16;
const LEFT_ALIVE = 2;

const { Bun } = globalThis as unknown as { Bun: { gc(force: boolean): void } };

const heldNow = (): number => withSharedApi((api) => heldSnapshots(api));

function openAndAbandon(resources: SessionResources, count: number): void {
  for (let index = 0; index < count; index++) {
    const session = new LanguageSession({}, resources);
    session.openDocument('/w/lib.ts', `${LIB}// ${String(index)}\n`, 1);
    request(session, (view) =>
      view.program.getSemanticDiagnostics(view.paths.programPathOf('/w/lib.ts')),
    );
  }
}

async function collectUntil(done: () => boolean): Promise<void> {
  for (let round = 0; round < 50 && !done(); round++) {
    Bun.gc(true);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

describe('a language session that its host abandons', () => {
  it('releases its pooled snapshot once the session is garbage collected', async () => {
    const resources = createSessionResources(LIMIT);
    const baseline = heldNow();
    openAndAbandon(resources, LIMIT);
    expect(resources.pool.size).toBe(LIMIT);
    await collectUntil(() => resources.pool.size <= LEFT_ALIVE);
    expect(resources.pool.size).toBeLessThanOrEqual(LEFT_ALIVE);
    expect(heldNow() - baseline).toBeLessThanOrEqual(LEFT_ALIVE);
  });

  it('keeps answering after the snapshots of abandoned sessions were released', async () => {
    const resources = createSessionResources(LIMIT);
    openAndAbandon(resources, LIMIT);
    await collectUntil(() => resources.pool.size <= LEFT_ALIVE);
    const kept = new LanguageSession({}, resources);
    kept.openDocument('/w/lib.ts', LIB, 1);
    const errors = request(
      kept,
      (view) => view.program.getSemanticDiagnostics(view.paths.programPathOf('/w/lib.ts')).length,
    );
    expect(errors).toBe(0);
    kept.closeDocument('/w/lib.ts');
  });
});
