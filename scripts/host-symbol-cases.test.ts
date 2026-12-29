import { describe, expect, it } from 'bun:test';
import { hostSymbolCases, requireHostUses } from './host-symbol-cases.js';

describe('the joined host case of the compile gate', () => {
  it('builds, so each emitted text holds the call and the read', () => {
    expect(hostSymbolCases().map((c) => c.id)).toEqual([
      'host-symbols/joined',
      'host-symbols/pure',
      'host-symbols/pure-branch',
      'host-symbols/pure-moved-derivative',
    ]);
  });

  it('fails when the emit drops the call or the read', () => {
    expect(() => requireHostUses('GLSL', 'gl_Position = vec4(a_p * u_gain, 0., 1.);')).toThrow(
      'the GLSL lost the call of hostProject',
    );
    expect(() => requireHostUses('WGSL', 'return hostProject(p, 0.0);')).toThrow(
      'the WGSL lost the read of u_gain',
    );
    expect(() => requireHostUses('WGSL', 'return hostProject(p * u_gain, 0.0);')).not.toThrow();
  });
});
