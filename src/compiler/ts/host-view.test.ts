import { describe, expect, it } from 'bun:test';
import type { Pack } from '../../core/manifest.js';
import type { FaceExport } from './host-face-contracts.js';
import { viewText, type ViewTypes } from './host-view.js';

const PACK = { bindings: [], entries: [] } as unknown as Pack;

const TYPES: ViewTypes = {
  naming: { named: new Map(), structs: new Map() },
  binding: () => undefined,
  param: () => undefined,
};

const textOf = (name: string): string =>
  viewText(
    'm',
    [{ kind: 'never', name, reason: 'why' } as FaceExport],
    'typeshade/runtime/internal',
    PACK,
    new Map(),
    TYPES,
  );

describe('the host view', () => {
  it.each([['a b'], ['a }; globalThis.__X = 1; export { __ts_x0 as b'], ['']])(
    'is not written for the export name %j, which is no identifier',
    (name) => {
      expect(() => textOf(name)).toThrow();
    },
  );

  it.each([['g'], ['class'], ['$a_1']])('declares a name that is an identifier: %s', (name) => {
    expect(textOf(name)).toContain(`export declare const ${name}: never;`);
  });
});
