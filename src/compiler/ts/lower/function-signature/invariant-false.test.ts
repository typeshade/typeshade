// Verifies: Rule 6.6
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const USE = '"use typeshade"\n';

const INVARIANT =
  'The invariant option belongs on builtin<"position">: it is WGSL\'s promise that this ' +
  'position is computed the same way in two pipelines, and no other output has that meaning.';

const vertexResult = (option: string): string =>
  `${USE}@vertex export function vs(): builtin<"position"${option}> { return vec4(0, 0, 0, 1); }`;

const structPosition = (option: string): string =>
  `${USE}class O { a: builtin<"position"${option}> = vec4(0); }\n` +
  '@vertex export function vs(): O { const o = new O(); o.a = vec4(0, 0, 0, 1); return o; }';

const fragmentParameter = (option: string): string =>
  `${USE}@fragment export function fs(p: builtin<"position"${option}>): location<0, vec4> { return vec4(p.x, 0, 0, 1); }`;

const locationResult = (option: string): string =>
  `${USE}@fragment export function fs(): location<0, vec4${option}> { return vec4(1); }`;

const locationParameter = (option: string): string =>
  `${USE}@fragment export function fs(a: location<0, vec4${option}>): location<0, vec4> { return a; }`;

const structLocation = (option: string): string =>
  `${USE}class O { a: location<0, vec4${option}> = vec4(0); }\n` +
  '@fragment export function fs(): O { const o = new O(); o.a = vec4(1); return o; }';

const FALSE = ', { invariant: false }';
const TRUE = ', { invariant: true }';

describe('{ invariant: false } reads as no option (issue #1952, Rule 6.6)', () => {
  it.each([
    ['a vertex position result', vertexResult],
    ['a struct field position', structPosition],
    ['a fragment position parameter', fragmentParameter],
    ['a location result', locationResult],
    ['a location parameter', locationParameter],
    ['a struct field location', structLocation],
  ])('%s: both halves take it and the emit matches the bare form', (_name, place) => {
    const bare = bothTake(place(''));
    const off = bothTake(place(FALSE));
    expect(off.result.wgsl).toBe(bare.result.wgsl);
    expect(off.result.wgsl).not.toContain('@invariant');
    expect(off.result.glsl).toEqual(bare.result.glsl);
    expect(JSON.stringify(off.result.glsl ?? '')).not.toContain('invariant');
  });
});

describe('{ invariant: true } keeps its behaviour beside false', () => {
  it.each([
    ['a vertex position result', vertexResult],
    ['a struct field position', structPosition],
    ['a fragment position parameter', fragmentParameter],
  ])('%s: the emit carries @invariant', (_name, place) => {
    expect(bothTake(place(TRUE)).result.wgsl).toContain('@invariant @builtin(position)');
  });

  it('a vertex position result: the GLSL carries the invariant qualifier', () => {
    const glsl = bothTake(vertexResult(TRUE)).result.glsl;
    expect(JSON.stringify(glsl)).toContain('invariant gl_Position');
  });

  it.each([
    ['a location result', locationResult],
    ['a location parameter', locationParameter],
    ['a struct field location', structLocation],
  ])('%s: both halves refuse it with TS8010', (_name, place) => {
    expect(bothRefuse(place(TRUE), 'TS8010', INVARIANT).result.wgsl).toBeUndefined();
  });
});
