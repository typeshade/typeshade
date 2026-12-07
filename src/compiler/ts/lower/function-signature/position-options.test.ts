// Verifies: Rule 6.6
import { describe, expect, it } from 'vitest';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const USE = '"use typeshade"\n';
const POS = 'vec4(0., 0., 0., 1.)';

const INTERPOLATE_RESULT =
  'The interpolate option belongs on a location<…> value: it says how a VARYING is ' +
  'interpolated, and a builtin<…> carries its own rule.';
const INTERPOLATE_FIELD =
  'The interpolate option belongs on a location<…> field: it says how a VARYING is ' +
  'interpolated, and a builtin<…> carries its own rule.';
const BLEND_SRC =
  "The blend_src option belongs on a location<…> field of a fragment entry's output: it picks " +
  'one source of a dual-source blend, and a builtin<…> has no source to pick.';

const vertexResult = (options: string, declarations = ''): string =>
  `${USE}${declarations}@vertex export function vs(): builtin<"position", ${options}> { return ${POS}; }`;

const vertexField = (options: string, declarations = ''): string =>
  `${USE}${declarations}interface O { p: builtin<"position", ${options}>; }\n` +
  `@vertex export function vs(): O { return { p: ${POS} }; }`;

describe('an option of builtin<"position"> other than invariant is refused (Rule 6.6)', () => {
  it.each([
    ['interpolate on a vertex result', vertexResult('{ interpolate: "flat" }'), INTERPOLATE_RESULT],
    [
      'interpolate as a string key on a vertex result',
      vertexResult('{ "interpolate": "flat" }'),
      INTERPOLATE_RESULT,
    ],
    [
      'interpolate through a type alias on a vertex result',
      vertexResult('Flat', 'type Flat = { interpolate: "flat" };\n'),
      INTERPOLATE_RESULT,
    ],
    ['blend_src on a vertex result', vertexResult('{ blend_src: 0 }'), BLEND_SRC],
    [
      'blend_src through an alias value on a vertex result',
      vertexResult('{ blend_src: Z }', 'type Z = 0;\n'),
      BLEND_SRC,
    ],
    ['interpolate on a struct field', vertexField('{ interpolate: "flat" }'), INTERPOLATE_FIELD],
    ['blend_src on a struct field', vertexField('{ blend_src: 0 }'), BLEND_SRC],
    [
      'blend_src through an alias value on a struct field',
      vertexField('{ blend_src: Z }', 'type Z = 0;\n'),
      BLEND_SRC,
    ],
  ])('refuses %s in both halves', (_name, source, sentence) => {
    const halves = bothRefuse(source, 'TS8010', sentence);
    expect(halves.result.wgsl).toBeUndefined();
    expect(halves.result.glsl).toBeUndefined();
  });

  it('refuses each option written beside invariant', () => {
    const halves = bothRefuse(
      vertexResult('{ invariant: true, interpolate: "flat", blend_src: 1 }'),
      'TS8010',
      [INTERPOLATE_RESULT, BLEND_SRC],
    );
    expect(halves.result.wgsl).toBeUndefined();
  });
});

describe('what the refusals leave to other built-ins is pinned (Rule 6.6)', () => {
  it('refuses blend_src on a struct field of any built-in, not the position only', () => {
    const halves = bothRefuse(
      `${USE}interface O { d: builtin<"frag_depth", { blend_src: 0 }>; }\n` +
        '@fragment export function fs(): O { return { d: 0.5 }; }',
      'TS8010',
      BLEND_SRC,
    );
    expect(halves.result.wgsl).toBeUndefined();
  });

  it('accepts interpolate on a bare frag_depth result today and emits no option', () => {
    const halves = bothHalves(
      `${USE}@fragment export function fs(): builtin<"frag_depth", { interpolate: "flat" }> { return 0.5; }`,
    );
    expect(halves.compiler).toEqual([]);
    expect(halves.editor).toEqual([]);
    expect(halves.result.wgsl).toContain('-> @builtin(frag_depth) f32');
    expect(halves.result.wgsl).not.toContain('@interpolate');
  });
});

describe('the options a position builtin takes stay accepted (Rule 6.6)', () => {
  it('takes invariant: true on a vertex result', () => {
    const halves = bothTake(vertexResult('{ invariant: true }'));
    expect(halves.result.wgsl).toContain('-> @invariant @builtin(position) vec4<f32>');
  });

  it('takes invariant: false as no option', () => {
    const halves = bothTake(vertexResult('{ invariant: false }'));
    expect(halves.result.wgsl).toContain('-> @builtin(position) vec4<f32>');
  });

  it('takes invariant: true on a struct field', () => {
    const halves = bothTake(vertexField('{ invariant: true }'));
    expect(halves.result.wgsl).toContain('@invariant @builtin(position) p: vec4<f32>');
  });

  it('takes interpolate on location<…>', () => {
    const halves = bothTake(
      `${USE}interface V { p: builtin<"position">; c: location<0, vec4, { interpolate: "flat" }>; }\n` +
        `@vertex export function vs(): V { return { p: ${POS}, c: ${POS} }; }\n` +
        `@fragment export function fs(i: V): location<0, vec4> { return i.c; }`,
    );
    expect(halves.result.wgsl).toContain('@interpolate(flat)');
  });

  it('takes blend_src on location<…> and reads it as the only refusal of the program', () => {
    const halves = bothHalves(
      `${USE}interface F { a: location<0, vec4, { blend_src: 0 }>; b: location<0, vec4, { blend_src: 1 }>; }\n` +
        `@fragment export function fs(): F { return { a: ${POS}, b: ${POS} }; }`,
    );
    expect(halves.editor).toEqual([]);
    expect(halves.compiler.filter((line) => !line.includes('dualSourceBlending'))).toEqual([]);
    expect(halves.result.wgsl).toContain('@blend_src(1)');
  });
});
