// Verifies: Rule 8.2, Rule 6.6
import { describe, expect, it } from 'vitest';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const USE = '"use typeshade"\n';

const INVARIANT =
  'The invariant option belongs on builtin<"position">: it is WGSL\'s promise that this ' +
  'position is computed the same way in two pipelines, and no other output has that meaning.';

const fragment = (parameter: string, body = 'return vec4(0.);'): string =>
  `${USE}@fragment export function fs(${parameter}): location<0, vec4> { ${body} }`;

const vertex = (parameter: string, body = 'return vec4(f32(i));'): string =>
  `${USE}@vertex export function vs(${parameter}): vec4 { ${body} }`;

const compute = (parameter: string, body = 'const x = g.x;'): string =>
  `${USE}@compute([1]) export function cs(${parameter}): void { ${body} }`;

describe('an entry parameter that writes the invariant option off the position is refused (Rule 6.6)', () => {
  it.each([
    [
      'a fragment front_facing',
      fragment(
        'f: builtin<"front_facing", { invariant: true }>',
        'return f ? vec4(1.) : vec4(0.);',
      ),
    ],
    ['a vertex vertex_index', vertex('i: builtin<"vertex_index", { invariant: true }>')],
    [
      'a compute global_invocation_id',
      compute('g: builtin<"global_invocation_id", { invariant: true }>'),
    ],
  ])('refuses %s with one TS8010', (_name, source) => {
    const halves = bothRefuse(source, 'TS8010', INVARIANT);
    expect(halves.result.wgsl).toBeUndefined();
    expect(halves.compiler).toHaveLength(1);
  });

  it('refuses a location parameter with TS8010 in the compiler and the editor', () => {
    const halves = bothHalves(fragment('a: location<0, vec4, { invariant: true }>', 'return a;'));
    const line = `typeshade TS8010: ${INVARIANT}`;
    expect(halves.compiler).toEqual([line]);
    expect(halves.editor).toContain(line);
    expect(halves.result.wgsl).toBeUndefined();
  });

  it('refuses the decorated form on a builtin that is not the position', () => {
    const halves = bothHalves(fragment('@invariant @builtin("front_facing") f: boolean'));
    expect(halves.compiler).toContain(`typeshade TS8010: ${INVARIANT}`);
    expect(halves.editor).toContain(`typeshade TS8010: ${INVARIANT}`);
  });

  it('refuses the option beside the warning of a written builtin type', () => {
    const halves = bothHalves(
      fragment(
        'f: builtin<"front_facing", bool, { invariant: true }>',
        'return f ? vec4(1.) : vec4(0.);',
      ),
    );
    expect(halves.compiler).toEqual([`typeshade TS8010: ${INVARIANT}`]);
    expect(halves.editor).toContain(`typeshade TS8010: ${INVARIANT}`);
  });

  it('gives a wrong stage its own line alone', () => {
    const halves = bothHalves(fragment('i: builtin<"vertex_index", { invariant: true }>'));
    expect(halves.compiler).toHaveLength(1);
    expect(halves.compiler[0]).toMatch(/^typeshade TS8025: /);
    expect(halves.editor.filter((line) => line.includes('TS8010'))).toEqual([]);
  });

  it('gives a wrong written type its own line alone', () => {
    const halves = bothHalves(fragment('f: builtin<"front_facing", { invariant: true }> & u32'));
    expect(halves.compiler.filter((line) => line.includes('TS8010'))).toEqual([]);
  });
});

describe('a function that is not an entry keeps its own refusals (Rule 6.6)', () => {
  it.each([
    ['builtin<"front_facing", { invariant: true }>', 'f', 'f32', 'return 1.;'],
    ['location<0, vec4, { invariant: true }>', 'a', 'vec4', 'return a;'],
  ])('adds no TS8010 to a parameter %s', (written, name, result, body) => {
    const halves = bothHalves(
      `${USE}export function helper(${name}: ${written}): ${result} { ${body} }`,
    );
    expect(halves.compiler.some((line) => line.includes('TS8010'))).toBe(false);
    expect(halves.editor.some((line) => line.includes('TS8010'))).toBe(false);
  });
});

describe('an entry parameter without the invariant option stays valid (Rule 6.6)', () => {
  it('takes a plain front_facing', () => {
    const halves = bothTake(
      fragment('f: builtin<"front_facing">', 'return f ? vec4(1.) : vec4(0.);'),
    );
    expect(halves.result.wgsl).toContain('@builtin(front_facing) f: bool');
  });

  it('takes the invariant position and emits it', () => {
    const halves = bothTake(fragment('p: builtin<"position", { invariant: true }>'));
    expect(halves.result.wgsl).toContain('@invariant @builtin(position) p: vec4<f32>');
  });

  it('takes a plain vertex_index', () => {
    bothTake(vertex('i: builtin<"vertex_index">'));
  });

  it('takes a plain global_invocation_id', () => {
    bothTake(compute('g: builtin<"global_invocation_id">'));
  });

  it('takes a plain location parameter', () => {
    bothTake(fragment('a: location<0, vec4>', 'return a;'));
  });
});
