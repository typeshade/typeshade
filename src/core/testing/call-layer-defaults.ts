import { afterAll } from 'vitest';
import { configuredFp64Flavor, preferredTiers } from '../resident.js';
import { configuredRuntime } from '../host-entry.js';
import { TIERS } from '../tiers.js';

function leftChanged(): string[] {
  const left: string[] = [];
  const tiers = preferredTiers();
  if (tiers.length !== TIERS.length || tiers.some((t, i) => t !== TIERS[i]))
    left.push(`the tier preference is [${tiers.join(', ')}], the default is [${TIERS.join(', ')}]`);
  if (configuredRuntime() !== undefined) left.push('a runtime is configured, the default is none');
  if (configuredFp64Flavor() !== 'float')
    left.push(`the fp64 flavor is "${configuredFp64Flavor()}", the default resolves to "float"`);
  return left;
}

afterAll(() => {
  const left = leftChanged();
  if (left.length === 0) return;
  throw new Error(
    `This test file left the call layer changed: ${left.join('; ')}. A worker without isolation hands that state to the next file (CLAUDE.md, A test leaves the worker as it found it). Find the configure() call in this file and restore the state in an afterEach or a finally: configure({}) restores the tier preference and the flavor, configure({ runtime: null }) restores the runtime.`,
  );
});
