import { describe, it, expect } from 'bun:test';
import { emitGlslModule } from 'typeshade';
import { obfuscate } from 'typeshade/emit-prod';
import { directDiscardModule } from '../testing/glsl-legalize-fixtures.js';

describe('glsl-legalize — runs after the whole IR plugin stack', () => {
  it('keeps the hoist through obfuscate(), with `_dh0` unmangled as the ctor argument', () => {
    const renames = new Map<string, string>();
    const g = emitGlslModule(directDiscardModule, 'fragment', { plugins: obfuscate({ renames }) });
    const call = renames.get('helper_a')!;
    expect(call).toBeDefined();
    expect(g).toContain('_dh0');
    expect(g).toMatch(new RegExp(`_dh0=${call}\\(`));
    expect(g).toContain('color=_dh0');
  });
});
