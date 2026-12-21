// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { dispatchCompute } from '../../core/debug/dispatch.js';
import { runGlModel } from '../../core/testing/gl-model.js';
import { buildGlCompute } from '../../core/passes/gl-compute.js';

const body = (wgsl: string, name: string): string =>
  new RegExp(`fn ${name}\\([^]*?\\n\\}\\n`).exec(wgsl)![0];

const globals = (glsl: string): string[] =>
  [...glsl.matchAll(/^(?:in |out )?(?:float|vec4) (\w+)/gm)].map((m) => m[1]!);

const assigned = (text: string): string => /\n {2}(\w+) = acos\(/.exec(text)![1]!;

const HELPER = `function readV(): f32 {
  let s = 0.;
  for (let i = 0; i < 3; i++) { s += v; }
  return s;
}`;

describe('an entry parameter that is named like a lifted module variable', () => {
  const source = `"use typeshade";
let v: f32 = acos(1.5);
${HELPER}
@fragment export function fs(v: location<0, f32>): vec4 { return vec4(v, readV(), 0., 1.); }
`;
  const { result } = bothTake(source);

  it('never assigns the parameter, and sets the variable that a helper reads', () => {
    const fs = body(result.wgsl!, 'fs');
    const target = assigned(fs);
    expect(target).not.toBe('v');
    expect(fs).toContain('fs(@location(0) v: f32)');
    expect(fs).toContain('vec4<f32>(v, ');
    expect(result.wgsl).toContain(`var<private> ${target}: f32;`);
    expect(body(result.wgsl!, 'readV')).toContain(target);
  });

  it('reads the parameter in the entry and the variable in the helper, in the oracle', () => {
    const out = result.eval('fs', [0.7]) as number[];
    expect(out[0]).toBeCloseTo(0.7, 6);
    expect(out[1]).toBeNaN();
  });

  it('declares each global of the GLSL once', () => {
    const names = globals(result.glsl!.fragment!);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('an entry parameter named like a lifted variable, in the other stages', () => {
  it('keeps the parameter of a vertex entry', () => {
    const { result } = bothTake(`"use typeshade";
let v: f32 = acos(1.5);
@vertex export function vs(v: location<0, f32>): vec4 { return vec4(v, 0., 0., 1.); }
`);
    const vs = body(result.wgsl!, 'vs');
    expect(assigned(vs)).not.toBe('v');
    expect(result.eval('vs', [0.25])).toEqual([0.25, 0, 0, 1]);
  });

  it('keeps the parameter of a compute entry, in the WebGL2 pass program and its model', () => {
    const { result } = bothTake(`"use typeshade";
declare const out: storage<array<f32>, "read_write">;
let v: f32 = acos(1.5);
@compute([4]) export function main(v: builtin<"local_invocation_index">) { out[v] = f32(v); }
`);
    expect(assigned(body(result.wgsl!, 'main'))).not.toBe('v');
    expect(() => buildGlCompute(result.module, 'main')).not.toThrow();
    const oracle = { out: [0, 0, 0, 0] };
    dispatchCompute(result.module, 'main', 1, oracle, { precision: 'f32' });
    const model = { out: [0, 0, 0, 0] };
    runGlModel(result.module, 'main', 1, model);
    expect(oracle.out).toEqual([0, 1, 2, 3]);
    expect(model.out).toEqual(oracle.out);
  });
});

describe('a local that is named like a lifted module variable', () => {
  it('keeps a top-level local, a nested local and a loop variable apart from the variable', () => {
    for (const entry of [
      '{ let a = 1.; let v = 0.5; return vec4(v, a, 0., 1.); }',
      '{ let a = 1.; if (a > 0.) { let v = 0.5; a = v; } return vec4(a, 0., 0., 1.); }',
      '{ let a = 0.; for (let v = 0; v < 3; v++) { a += f32(v) * readV(); } return vec4(a, 0., 0., 1.); }',
    ]) {
      const { result } = bothTake(`"use typeshade";
let v: f32 = acos(1.5);
${HELPER}
@fragment export function fs(): vec4 ${entry}
`);
      const fs = body(result.wgsl!, 'fs');
      const declared = [...fs.matchAll(/\b(?:var|let) (\w+)/g)].map((m) => m[1]!);
      expect(new Set(declared).size, fs).toBe(declared.length);
      expect(assigned(fs)).not.toMatch(new RegExp(`^(?:${declared.join('|')})$`));
    }
  });
});
