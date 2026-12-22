import { afterEach, expect } from 'bun:test';
import { configuredFp64Flavor, preferredTiers } from '../resident.js';
import { configuredRuntime } from '../host-entry.js';
import { inBuild, TIERS } from '../tiers.js';

const loaded = [...preferredTiers()];

const same = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((t, i) => t === b[i]);

function leftChanged(): string[] {
  const left: string[] = [];
  const tiers = preferredTiers();
  const built = inBuild(TIERS);
  if (!same(tiers, loaded) && !same(tiers, built))
    left.push(
      `the tier preference is [${tiers.join(', ')}], the default is [${loaded.join(', ')}]`,
    );
  if (configuredRuntime() !== undefined) left.push('a runtime is configured, the default is none');
  if (configuredFp64Flavor() !== 'float')
    left.push(`the fp64 flavor is "${configuredFp64Flavor()}", the default resolves to "float"`);
  return left;
}

let reported = '';

afterEach(() => {
  const left = leftChanged().join('; ');
  const changed = left !== reported;
  reported = left;
  if (left === '' || !changed) return;
  const file = (expect as unknown as { getState(): { testPath?: string } }).getState().testPath;
  throw new Error(
    `${file ?? 'This test file'} left the call layer changed: ${left}. A worker without isolation hands that state to the next file (CLAUDE.md, A test leaves the worker as it found it). Find the configure() call in this file and restore the state in an afterEach or a finally: configure({}) restores the tier preference and the flavor, configure({ runtime: null }) restores the runtime.`,
  );
});
