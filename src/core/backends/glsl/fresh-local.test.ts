// Verifies: Rule 3.4 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { glslCannotSpell } from '../../reserved-words.js';
import { freshLocal, glslSafeStem } from './fresh-local.js';
import { glslVertexInputName } from '../../spelling-entry-io.js';

describe('freshLocal: a fresh GLSL local that GLSL can spell', () => {
  it('keeps a free base, and numbers a taken one as before', () => {
    expect(freshLocal('v_out', [])).toBe('v_out');
    expect(freshLocal('v_out', ['v_out'])).toBe('v_out0');
    expect(freshLocal('v_out', ['v_out', 'v_out0'])).toBe('v_out1');
  });

  it('moves a base that GLSL reserves under the prefix ts_', () => {
    expect(freshLocal('gl_out', [])).toBe('ts_gl_out');
    expect(freshLocal('webgl_out', [])).toBe('ts_webgl_out');
    expect(freshLocal('_webgl_out', [])).toBe('ts_webgl_out');
    expect(freshLocal('gl_impl', ['ts_gl_impl'])).toBe('ts_gl_impl0');
  });

  it('never returns a reserved name', () => {
    for (const base of ['gl_x', 'webgl_', '_webgl_in', 'a__b_out', 'class'])
      expect(glslCannotSpell(freshLocal(base, [])), base).toBe(false);
  });

  it('finds a name for a base with a character that no GLSL name holds', () => {
    const asked: string[] = [];
    const taken = {
      includes: (name: string): boolean => {
        asked.push(name);
        if (asked.length > 100) throw new Error(`no name after 100 candidates, the last "${name}"`);
        return false;
      },
    } as unknown as readonly string[];
    expect(freshLocal('_PhU_é', taken)).toBe('ts_PhU_ue9');
    expect(freshLocal('_PhU_$u', taken)).toBe('ts_PhU_u');
    expect(freshLocal('a#b', taken)).toBe('ts_au23b');
  });

  it('keeps the stem of a name that GLSL spells', () => {
    expect(glslSafeStem('_out')).toBe('_out');
    expect(glslSafeStem('gl')).toBe('gl');
  });
});

describe('glslVertexInputName: the vertex input spelling', () => {
  it('prefixes a_, and a0 before a leading underscore, so that no name holds two', () => {
    expect(glslVertexInputName('x')).toBe('a_x');
    expect(glslVertexInputName('_x')).toBe('a0_x');
    for (const name of ['x', '_x', 'x_', '_', 'webgl', '_webgl'])
      expect(glslCannotSpell(glslVertexInputName(name)), name).toBe(false);
  });

  it('gives two names two spellings', () => {
    expect(new Set(['x', '_x', 'a_x', '0_x'].map(glslVertexInputName)).size).toBe(4);
  });
});
