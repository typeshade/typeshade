import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';

const HEAD = `"use typeshade";
interface VsOut { pos: builtin<"position">; uv: location<0, vec2>; }
@vertex export function vs(): VsOut {
  return { pos: vec4(0., 0., 0., 1.), uv: vec2(0., 0.) };
}
declare const g: uniform<f32>;
`;

const fragment = (body: string): string =>
  `${HEAD}@fragment export function fs(v: VsOut): vec4 { let o = 0.; ${body} return vec4(o); }`;

const compute = (body: string): string =>
  `${HEAD}@compute([4]) export function main(id: builtin<"global_invocation_id">): void { ${body} }`;

const entryOf = (source: string): string => {
  const wgsl = bothTake(source).result.wgsl!;
  return wgsl.slice(wgsl.indexOf('fn fs('));
};

// Why: Tint of Chromium refuses the WGSL of MOVED and of the barrier below as `main` wrote it, and
// accepts KEPT, measured on 2026-12-22. An `else if` runs where the conditions before it are false.
const MOVED: readonly (readonly [string, string])[] = [
  [
    'in the body of a uniform else if',
    'if (v.uv.y > 0.4) { o = 1.; } else if (g > 0.3) { o += dpdx(v.uv.x); }',
  ],
  [
    'in the condition of an else if',
    'if (v.uv.y > 0.4) { o = 1.; } else if (dpdx(v.uv.x) > 0.3) { o = 2.; }',
  ],
  [
    'in a third arm after a non-uniform second',
    'if (g > 0.4) { o = 1.; } else if (v.uv.x > 0.3) { o = 2.; } else if (g > 0.1) { o += dpdx(v.uv.x); }',
  ],
];

const KEPT: readonly (readonly [string, string])[] = [
  [
    'in the first arm, before a non-uniform one',
    'if (g > 0.4) { o += dpdx(v.uv.x); } else if (v.uv.x > 0.3) { o = 2.; }',
  ],
  [
    'where each condition is uniform',
    'if (g > 0.4) { o = 1.; } else if (g > 0.3) { o += dpdx(v.uv.x); }',
  ],
];

describe('an else if after a non-uniform condition is non-uniform (issue 2584)', () => {
  it.each(MOVED)('moves a derivative %s before the if', (_label, body) => {
    const text = entryOf(fragment(body));
    expect(text.indexOf('dpdx(')).toBeGreaterThan(0);
    expect(text.indexOf('dpdx(')).toBeLessThan(text.indexOf('if ('));
  });

  it.each(KEPT)('keeps a derivative %s', (_label, body) => {
    expect(entryOf(fragment(body))).not.toContain('hoist_d');
  });

  it('refuses a barrier there in both halves, and takes one under uniform conditions', () => {
    const source = (first: string): string =>
      compute(`if (${first}) { } else if (g > 1.) { workgroupBarrier(); }`);
    const { compiler, editor } = bothHalves(source('id.x > 2'));
    expect(compiler).toHaveLength(1);
    expect(compiler[0]).toContain('under "id" (@builtin(global_invocation_id))');
    expect(editor).toEqual(compiler);
    expect(bothHalves(source('g > 2.')).compiler).toEqual([]);
    const called = source('done(g)').replace(
      '@compute',
      'function done(k: f32): bool { return k > 3.; }\n@compute',
    );
    expect(bothHalves(called).compiler).toEqual([]);
  });
});
