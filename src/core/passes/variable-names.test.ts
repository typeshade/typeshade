// Verifies: Rule 3.4 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { glslCannotSpell } from '../reserved-words.js';
import { unspellable } from '../spelling-plan.js';
import { freshSpelling } from './variable-names.js';

const glslBad = (name: string): boolean => glslCannotSpell(name);
const wgslBad = (name: string): boolean => unspellable('wgsl', name);
const none = (): boolean => false;

describe('glslCannotSpell: the one predicate of every GLSL name', () => {
  it('refuses the reserved prefixes and two consecutive underscores', () => {
    for (const name of ['gl_x', 'webgl_x', '_webgl_x', 'webgl_', '_webgl_', 'a__x', 'x__', '__x'])
      expect(glslCannotSpell(name), name).toBe(true);
  });

  it('spells a name that only looks like one of them', () => {
    for (const name of ['gl', 'webgl', '_webgl', 'webglx', 'gl2', 'a_x', 'a0_x', '_x', 'ts_gl_x'])
      expect(glslCannotSpell(name), name).toBe(false);
  });

  it('is what the plan asks of GLSL, and WGSL is untouched', () => {
    for (const name of ['webgl_x', '_webgl_x', 'gl_x', 'a__x'])
      expect(unspellable('glsl', name), name).toBe(true);
    for (const name of ['webgl_x', '_webgl_x', 'gl_x'])
      expect(unspellable('wgsl', name)).toBe(false);
  });
});

describe('freshSpelling: no candidate is a reserved GLSL name', () => {
  it('gives a stem that would grow into a reserved prefix a prefix of its own', () => {
    expect(freshSpelling('webgl', none, glslBad)).toBe('ts_webgl_');
    expect(freshSpelling('gl', none, glslBad)).toBe('ts_gl_');
    expect(freshSpelling('_webgl', none, glslBad)).toBe('ts_webgl_');
    expect(freshSpelling('webgl_x', none, glslBad)).toBe('ts_webgl_x_');
    expect(freshSpelling('_webgl_x', none, glslBad)).toBe('ts_webgl_x_');
  });

  it('numbers past a taken candidate without a reserved name', () => {
    const taken = new Set(['ts_webgl_', 'ts_webgl_1']);
    expect(freshSpelling('webgl', (c) => taken.has(c), glslBad)).toBe('ts_webgl_2');
  });

  it('never holds two underscores in a candidate', () => {
    for (const name of ['_', '__', '_a', 'a_', '_webgl_', 'x___y'])
      expect(glslBad(freshSpelling(name, none, glslBad)), name).toBe(false);
  });

  it('finds a spelling for a name with any ASCII punctuation, on both targets', () => {
    const within = (bad: (name: string) => boolean): ((name: string) => boolean) => {
      let asked = 0;
      return (name) => {
        if (++asked > 100) throw new Error(`no spelling after 100 candidates, the last "${name}"`);
        return bad(name);
      };
    };
    const spelled = (name: string): [string, string] => [
      freshSpelling(name, none, within(glslBad)),
      freshSpelling(name, none, within(wgslBad)),
    ];
    expect(spelled('D_#p')).toEqual(['D_u23p_', 'D_u23p_']);
    expect(spelled('a-b')).toEqual(['au2db_', 'au2db_']);
    for (const name of ['D_#p', 'a-b', 'a b', 'a.b']) {
      expect(unspellable('wgsl', name), name).toBe(true);
      expect(unspellable('glsl', name), name).toBe(true);
    }
    expect(unspellable('wgsl', 'été')).toBe(false);
  });

  it('keeps the spelling that WGSL gave before', () => {
    expect(freshSpelling('gl', none, wgslBad)).toBe('gl_');
    expect(freshSpelling('webgl_x', none, wgslBad)).toBe('webgl_x_');
    expect(freshSpelling('webgl', none, none)).toBe('webgl_');
  });
});
