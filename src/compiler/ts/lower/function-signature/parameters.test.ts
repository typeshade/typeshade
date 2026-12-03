import { describe, expect, it } from 'vitest';
import { bothHalves, bothTake } from '../../../../testing/both-halves.js';

const USE = '"use typeshade"\n';
const INVARIANT_POSITION = 'fn fs(@invariant @builtin(position) p: vec4<f32>)';

const fragment = (parameter: string, body = 'return p'): string =>
  `${USE}@fragment export function fs(${parameter}): vec4 { ${body} }`;

const decoratedWarning = (written: string): string =>
  `typeshade TS8028: "${written}" is the decorated form, which the next release refuses: write ` +
  `"p: builtin<"position", { invariant: true }>", or run "tshc migrate" (change 0111).`;

describe('a fragment parameter keeps the invariant option of its position', () => {
  it('emits @invariant for the option written as a type', () => {
    const halves = bothTake(fragment('p: builtin<"position", { invariant: true }>'));
    expect(halves.result.wgsl).toContain(`${INVARIANT_POSITION} -> @location(0) vec4<f32>`);
    expect(halves.result.glsl?.fragment).toContain('vec4 p = gl_FragCoord;');
    expect(halves.result.glsl?.fragment).not.toContain('invariant');
  });

  it('emits no @invariant without the option', () => {
    const halves = bothTake(fragment('p: builtin<"position">'));
    expect(halves.result.wgsl).toContain('fn fs(@builtin(position) p: vec4<f32>)');
    expect(halves.result.wgsl).not.toContain('@invariant');
  });

  it('emits @invariant for the decorated form and warns twice in both halves', () => {
    const halves = bothHalves(fragment('@invariant @builtin("position") p: vec4'));
    const warnings = [decoratedWarning('@invariant'), decoratedWarning('@builtin("position")')];
    expect(halves.result.diagnostics.map((d) => `typeshade ${d.code}: ${d.message}`)).toEqual(
      warnings,
    );
    expect(halves.editor).toEqual(warnings);
    expect(halves.result.wgsl).toContain(INVARIANT_POSITION);
  });

  it('emits no @invariant for { invariant: false }', () => {
    const halves = bothHalves(
      fragment('p: builtin<"position", { invariant: false }>', 'return vec4(p.x)'),
    );
    expect(halves.result.diagnostics).toEqual([]);
    expect(halves.editor).toEqual([
      "typescript 2339: Property 'x' does not exist on type '{ invariant: false; }'.",
    ]);
    expect(halves.result.wgsl).toContain('fn fs(@builtin(position) p: vec4<f32>)');
    expect(halves.result.wgsl).not.toContain('@invariant');
  });

  it('leaves a front_facing parameter with the option unchanged', () => {
    const halves = bothTake(
      `${USE}@fragment export function fs(f: builtin<"front_facing", { invariant: true }>): vec4 {
  return f ? vec4(1.) : vec4(0.);
}`,
    );
    expect(halves.result.wgsl).toContain('fn fs(@builtin(front_facing) f: bool)');
    expect(halves.result.wgsl).not.toContain('@invariant');
  });
});

describe('a position with the option keeps its spelling in the neighbouring forms', () => {
  it('keeps the struct field of a fragment input as it was', () => {
    const halves = bothTake(`${USE}interface FsIn {
  p: builtin<"position", { invariant: true }>;
  uv: location<0, vec2>;
}
@fragment export function fs(i: FsIn): vec4 { return vec4(i.uv, 0., 1.); }`);
    expect(halves.result.wgsl).toContain('@invariant @builtin(position) p: vec4<f32>,');
  });

  it('takes a bare vertex result and a fragment parameter in one module', () => {
    const halves =
      bothTake(`${USE}@vertex export function vs(a: location<0, vec4>): builtin<"position", { invariant: true }> {
  return a;
}
@fragment export function fs(p: builtin<"position", { invariant: true }>): vec4 { return p; }`);
    expect(halves.result.wgsl).toContain(
      'fn vs(@location(0) a: vec4<f32>) -> @invariant @builtin(position) vec4<f32>',
    );
    expect(halves.result.wgsl).toContain(INVARIANT_POSITION);
  });
});
