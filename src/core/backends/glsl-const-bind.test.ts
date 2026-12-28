// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { HELPER_FORMS, entry } from '../../testing/const-bind-sources.js';
import { emitGlslModule } from './glsl.js';

const fragmentOf = (call: string, helpers: string): string =>
  emitGlslModule(compile(entry(call, helpers)).module, 'fragment');

describe('GLSL ES 3.00 reads a bound constant operand from a local, so ANGLE cannot fold it (Rule 11.27)', () => {
  it('pw(-2., 2.) through a helper gives pow its exponent in a local', () => {
    const glsl = fragmentOf('pw(-2., 2.)', 'function pw(a: f32, b: f32): f32 { return a ** b; }');
    expect(glsl).toMatch(/float (_c\d+) = 2\.0;/);
    expect(glsl).toMatch(/pow\(abs\(-2\.0\), _c\d+\)/);
    expect(glsl).not.toContain('pow(-2.0, 2.0)');
  });

  it('root(-1.) and ex(100.) through a helper read their operand from a local', () => {
    const root = fragmentOf(HELPER_FORMS[0]!.call, HELPER_FORMS[0]!.helpers);
    expect(root).toMatch(/float _c\d+ = -1\.0;/);
    expect(root).toMatch(/sqrt\(_c\d+\)/);
    expect(root).not.toMatch(/sqrt\(-1(\.0)?\)/);
    const ex = fragmentOf(HELPER_FORMS[3]!.call, HELPER_FORMS[3]!.helpers);
    expect(ex).toMatch(/exp\(_c\d+\)/);
    expect(ex).not.toMatch(/exp\(100(\.0)?\)/);
  });
});
