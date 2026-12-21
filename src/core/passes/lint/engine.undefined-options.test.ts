import { describe, expect, it } from 'bun:test';
import { compile } from '../../../compiler/ts/compile.js';
import { lint } from './engine.js';
import { RULES } from './rules/index.js';

const SOURCE =
  '"use typeshade"\nexport function f(a: f32): f32 { const unused: f32 = a * 2.; return a }\n';

describe('a lint config that is present with the value undefined reads as absent', () => {
  const { module } = compile(SOURCE);
  const bare = lint(module, RULES);

  it('severity: undefined reports what no config reports', () => {
    expect(bare.length).toBeGreaterThan(0);
    expect(lint(module, RULES, { severity: undefined })).toEqual(bare);
    expect(lint(module, RULES, { severity: undefined, options: undefined })).toEqual(bare);
  });

  it('a severity that turns every rule off reports nothing, so the key is read', () => {
    const off = Object.fromEntries(RULES.map((r) => [r.id, 'off' as const]));
    expect(lint(module, RULES, { severity: off })).toEqual([]);
  });
});
