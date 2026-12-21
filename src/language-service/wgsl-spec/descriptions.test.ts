import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import { WGSL_SPEC_COMMIT } from './anchors.js';
import { WGSL_SPEC_DESCRIPTIONS, WGSL_SPEC_NOTICE } from './descriptions.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(
  readFileSync(join(here, '../../core/spec-conformance/fixtures/wgsl-names.json'), 'utf8'),
) as { specCommit: string; builtinFunctions: { names: string[] } };

const functions = WGSL_SPEC_DESCRIPTIONS.functions;
const overloadsOf = (name: string) => functions[name] ?? [];
const texts = Object.values(functions).flatMap((overloads) =>
  overloads.flatMap((o) => [o.signature, o.parameterization, o.description]),
);

describe('the descriptions of the WGSL specification', () => {
  it('are at the commit of the name fixture', () => {
    expect(WGSL_SPEC_DESCRIPTIONS.commit).toBe(fixture.specCommit);
    expect(WGSL_SPEC_COMMIT).toBe(fixture.specCommit);
  });

  it('describe built-in functions of the fixture only', () => {
    for (const name of Object.keys(functions))
      expect(fixture.builtinFunctions.names).toContain(name);
    expect(Object.keys(functions).length).toBeGreaterThan(150);
  });

  it('hold no HTML tag, entity, Bikeshed markup or comment end', () => {
    const tag =
      /<\/?(?:a|b|i|p|br|em|li|ol|ul|td|tr|sub|sup|xmp|var|code|span|div|table|strong|blockquote)\b[^>]*>/;
    for (const text of texts) {
      expect(text).not.toMatch(tag);
      expect(text).not.toMatch(/&[A-Za-z]+;|&#\d+;/);
      expect(text).not.toMatch(/\[=|=\]|\[\[|\]\]/);
      expect(text).not.toContain('*/');
    }
  });

  it('hold each signature as the specification writes it, with no attribute', () => {
    for (const [name, overloads] of Object.entries(functions)) {
      for (const o of overloads) {
        expect(o.signature.startsWith(`fn ${name}`)).toBe(true);
        expect(o.signature).not.toMatch(/@\w+|<\/?xmp|\n/);
        expect(o.description).not.toBe('');
      }
    }
  });

  it('expand the text macros of the specification in the parameterization', () => {
    const [mix] = overloadsOf('mix');
    expect(mix?.signature).toBe('fn mix(e1: T, e2: T, e3: T) -> T');
    expect(mix?.parameterization).toBe('S is AbstractFloat, f32, or f16\nT is S or vecN<S>');
    for (const text of texts) expect(text).not.toMatch(/\[[A-Z]{4,}\]/);
  });

  it('pin the text of sign', () => {
    expect(overloadsOf('sign')[0]?.description).toBe(
      'Result is:\n- 1 when `e` > 0\n- 0 when `e` = 0\n- -1 when `e` < 0\n\nComponent-wise when `T` is a vector.',
    );
  });

  it('pin the text of unpack4xI8', () => {
    expect(overloadsOf('unpack4xI8')).toEqual([
      {
        signature: 'fn unpack4xI8(e: u32) -> vec4<i32>',
        parameterization: '',
        description:
          '`e` is interpreted as a vector with four 8-bit signed integer components. Unpack `e` into a vec4<i32> with sign extension.',
      },
    ]);
  });

  it('pin the text of ldexp', () => {
    const description = overloadsOf('ldexp')[0]?.description ?? '';
    expect(description.startsWith('Returns `e1 * 2`^(`e2`), except:\n')).toBe(true);
    expect(description).toContain('\n* The result may be zero if `e2` + *bias* ≤ 0.\n');
    expect(description).toContain('\n* If `e2` > *bias* + 1\n  * It is a shader-creation error if');
    expect(description).toContain('\n\n> x = ldexp(frexp(x).fract, frexp(x).exp)\n');
  });

  it('pin the text of clamp, before the rename of its parameters', () => {
    const [clamp] = overloadsOf('clamp');
    expect(clamp?.signature).toBe('fn clamp(e: T, low: T, high: T) -> T');
    expect(clamp?.description.split('\n\n').slice(0, 2)).toEqual([
      'Restricts the value of `e` within a range.',
      'If `T` is an integer type, then the result is `min(max(e, low), high)`.',
    ]);
  });

  it('take the prose of a section that has no Description cell', () => {
    expect(overloadsOf('textureSample').length).toBeGreaterThan(5);
    expect(overloadsOf('textureSample')[0]?.description).toContain('Samples a texture.');
    expect(overloadsOf('atomicAdd')[0]?.description).toMatch(/^Atomically performs an addition/);
  });

  it('hold a reference to the notice, and the notice holds the licence', () => {
    expect(WGSL_SPEC_DESCRIPTIONS.notice).toBe(WGSL_SPEC_NOTICE);
    expect(WGSL_SPEC_NOTICE).toContain('This file includes material copied from or derived from');
    expect(WGSL_SPEC_NOTICE).toContain('W3C Software and Document License');
    expect(WGSL_SPEC_NOTICE).toContain('Title to copyright in this work will at all times remain');
    expect(WGSL_SPEC_NOTICE).toContain(
      'W3C® liability, trademark and permissive document license rules apply.',
    );
    expect(WGSL_SPEC_NOTICE).not.toContain('*/');
  });

  it('are carried by the NOTICE file of the package, line by line', () => {
    const notice = readFileSync(join(here, '../../../NOTICE'), 'utf8')
      .split('\n')
      .map((line) => line.trim());
    for (const line of WGSL_SPEC_NOTICE.split('\n')) {
      const bare = line.replace("The specification's own notice: ", '').trim();
      if (bare !== '') expect(notice).toContain(bare);
    }
  });
});
