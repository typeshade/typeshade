// Verifies: Rule 11.11 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { holdsEveryPart, writesOneFile } from './vite-build-kind.js';
import { typeshade } from './vite.js';

const rollup = { rollupVersion: '4.60.0' };
const rolldown = { ...rollup, rolldownVersion: '1.6.0' };
const consumedBy = (consumer: string) => ({ config: { consumer } });

describe('the builds that keep every part (change 0220)', () => {
  it.each([
    ['a client build with Rollup', { meta: rollup }, false, false],
    ['a client build with Rolldown', { meta: rolldown }, false, true],
    ['a server build', { meta: rollup }, true, true],
    ['a server environment', { meta: rollup, environment: consumedBy('server') }, false, true],
    ['a client environment', { meta: rollup, environment: consumedBy('client') }, true, false],
    ['a direct call', undefined, false, false],
  ])('answers for %s', (_what, context, ssr, whole) => {
    expect(holdsEveryPart(context, ssr)).toBe(whole);
  });

  type WithOptions = { options(this: object, input: { plugins: unknown }): object | null };
  const optionsIn = (meta: object): object | null =>
    (typeshade() as unknown as WithOptions).options.call({ meta }, { plugins: [] });

  it('adds the parts plugin with Rollup alone', () => {
    expect(optionsIn(rollup)).not.toBeNull();
    expect(optionsIn(rolldown)).toBeNull();
  });
});

describe('the builds that write one file (change 0223)', () => {
  const inline = { format: 'es', inlineDynamicImports: true };
  it.each([
    ['a page', undefined, { build: {} }, false],
    ['a page with an output', { format: 'es' }, { build: {} }, false],
    ['inlineDynamicImports', inline, { build: {} }, true],
    ['inlineDynamicImports of one of two outputs', [{ format: 'es' }, inline], {}, true],
    ['the format iife', { format: 'iife' }, {}, true],
    ['a library in the format es', undefined, { build: { lib: { formats: ['es'] } } }, false],
    ['a library in the formats of Vite', undefined, { build: { lib: {} } }, true],
    ['a worker, in the format of Vite', undefined, { isWorker: true, build: {} }, true],
    ['an iife worker', undefined, { isWorker: true, worker: { format: 'iife' } }, true],
    [
      'an es worker of a library in the formats of Vite',
      undefined,
      { isWorker: true, worker: { format: 'es' }, build: { lib: {} } },
      false,
    ],
    ['a build without a Vite config', { format: 'es' }, undefined, true],
  ])('answers for %s', (_what, output, config, one) => {
    expect(writesOneFile(output, config)).toBe(one);
  });
});
