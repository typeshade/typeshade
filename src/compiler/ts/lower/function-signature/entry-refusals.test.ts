import { describe, expect, it } from 'vitest';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const USE = '"use typeshade"\n';

const vertex = (result: string, body: string): string =>
  `${USE}@vertex export function vs(): ${result} { return ${body} }`;

const returnsPosition = (type: string): string =>
  `"vs" is a vertex entry, so it returns the position: a vec4, which is the position on its ` +
  `own, or a struct with a field typed builtin<"position">. It returns ${type}.`;

const declaredType = (type: string): string =>
  `Builtin "position" is "vec4"; this declares it "${type}".`;

const signature = (halves: ReturnType<typeof bothTake>): string | undefined =>
  halves.result.wgsl?.split('\n').find((line) => line.includes('fn vs('));

describe('a vertex result that is a vec4 of another element type', () => {
  it.each([
    ['vec4u', 'vec4u(0)', 'vec4u'],
    ['vec4<u32>', 'vec4u(0)', 'vec4u'],
    ['vec4i', 'vec4i(0)', 'vec4i'],
    ['vec4b', 'vec4b(false)', 'vec4b'],
    ['location<0, vec4u>', 'vec4u(0)', 'vec4u'],
    ['location<0, vec4i>', 'vec4i(0)', 'vec4i'],
  ])('refuses %s as the position (Rule 8.2)', (written, body, shown) => {
    const halves = bothRefuse(vertex(written, body), 'TS8020', returnsPosition(shown));
    expect(halves.result.wgsl).toBeUndefined();
  });

  it('refuses an inferred vec4u result as the position (Rule 8.2)', () => {
    const halves = bothRefuse(
      `${USE}@vertex export function vs() { return vec4u(0) }`,
      'TS8020',
      returnsPosition('vec4u'),
    );
    expect(halves.result.wgsl).toBeUndefined();
  });

  it.each([
    ['vec4u', 'vec4u(0)'],
    ['vec4i', 'vec4i(0)'],
  ])('gives builtin<"position", %s> the type sentence alone (surface section 53)', (type, body) => {
    const source = vertex(`builtin<"position", ${type}>`, body);
    const halves = bothRefuse(source, 'TS8003', declaredType(type));
    expect(halves.result.wgsl).toBeUndefined();
    const anchor = halves.result.diagnostics[0]!;
    expect(source.slice(anchor.start, anchor.start + 10)).toBe('"position"');
  });
});

describe('a vertex result that stays the position', () => {
  it.each([
    ['vec4'],
    ['vec4<f32>'],
    ['vec4f'],
    ['builtin<"position">'],
    ['builtin<"position", { invariant: true }>'],
  ])('takes %s', (written) => {
    const halves = bothTake(vertex(written, 'vec4(0.)'));
    const invariant = written.includes('invariant') ? '@invariant ' : '';
    expect(signature(halves)).toContain(`-> ${invariant}@builtin(position) vec4<f32> {`);
  });

  it('writes gl_Position for a plain vec4', () => {
    const halves = bothTake(vertex('vec4', 'vec4(0.)'));
    expect(halves.result.glsl?.vertex).toContain('gl_Position = vec4(0.0);');
  });

  it('takes an inferred vec4 result', () => {
    const halves = bothTake(`${USE}@vertex export function vs() { return vec4(0.) }`);
    expect(signature(halves)).toContain('-> @builtin(position) vec4<f32> {');
  });

  it('takes a struct result with a position field', () => {
    const halves = bothTake(
      `${USE}class O { p!: builtin<"position"> }\n` +
        `@vertex export function vs(): O { return { p: vec4(0.) } }`,
    );
    expect(signature(halves)).toContain('fn vs() -> O {');
  });

  it('keeps the TS8028 warning of builtin<"position", vec4> and its emit', () => {
    const halves = bothHalves(vertex('builtin<"position", vec4>', 'vec4(0.)'));
    const warning =
      '"position" has the type WGSL gives it, vec4: write builtin<"position">, or run "tshc migrate".';
    expect(halves.result.diagnostics.map((d) => `${d.category} ${d.code}: ${d.message}`)).toEqual([
      `warning TS8028: ${warning}`,
    ]);
    expect(halves.editor).toEqual([`typeshade TS8028: ${warning}`]);
    expect(signature(halves)).toContain('-> @builtin(position) vec4<f32> {');
  });
});

describe('a vertex result that is no vec4 keeps its refusal', () => {
  it.each([
    ['vec2', 'vec2(0.)'],
    ['location<0, vec2>', 'vec2(0.)'],
  ])('refuses %s with the TS8020 sentence', (written, body) => {
    const halves = bothHalves(vertex(written, body));
    expect(halves.compiler[0]).toBe(`typeshade TS8020: ${returnsPosition('vec2')}`);
    expect(halves.editor[0]).toBe(`typeshade TS8020: ${returnsPosition('vec2')}`);
  });

  it('keeps the TS8038 refusal of a vec4f64 result alone', () => {
    const halves = bothHalves(vertex('vec4f64', 'vec4f64(0)'));
    expect(halves.compiler).toHaveLength(1);
    expect(halves.compiler[0]).toMatch(
      /^typeshade TS8038: The return of entry "vs" carries vec4f64/,
    );
    expect(halves.editor).toEqual(halves.compiler);
  });
});
