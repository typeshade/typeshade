// Verifies: Rule 12.6 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { LEVELS, valueAt, wgslAt } from '../../testing/direct-form.js';

const fs = (body: string, consts = ''): string => `"use typeshade"
${consts}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  let y: f32 = uv.x
  ${body}
  return vec4(y, 0., 0., 1.)
}
`;

const lifted = (name: string, wgsl: string): void => {
  expect(wgsl).toContain(`let _k_${name} = `);
  expect(wgsl).not.toMatch(new RegExp(`^const ${name}\\b`, 'm'));
};

describe('a module constant with a call outside its domain compiles (change 0169, P1)', () => {
  const take = (initializer: string, consts = ''): ReturnType<typeof valueAt> => {
    const halves = bothTake(fs('y = y + K', `${consts}const K: f32 = ${initializer}`));
    for (const level of LEVELS) lifted('K', wgslAt(halves, level));
    return valueAt(halves, 3);
  };

  it('takes sqrt(-1.), an operator and a vector component', () => {
    expect(take('sqrt(-1.)').tree).toBeNaN();
    expect(take('(-2.) ** 0.5').tree).toBeNaN();
    expect(take('dot(vec2(-2., 2.) ** vec2(2.), vec2(1., 0.))').js).toBe(
      take('dot(vec2(-2., 2.) ** vec2(2.), vec2(1., 0.))').tree,
    );
    expect(take('Math.pow(-2., 0.5)').tree).toBeNaN();
    expect(take('Math.pow(f32(-2.), 2.)').js).toBe(take('Math.pow(f32(-2.), 2.)').tree);
    const written = bothTake(fs('y = y + K', 'const K: f32 = Math.pow(-2., 2.)'));
    for (const level of LEVELS) expect(wgslAt(written, level)).toContain('const K: f32 = 4.0;');
  });

  it('takes a nested call, and a call through another module constant', () => {
    expect(take('1. + sqrt(-1.)').tree).toBeNaN();
    expect(take('Math.sqrt(L)', 'const L: f32 = -4.\n').tree).toBeNaN();
  });

  it('takes smoothstep with two equal edges', () => {
    const halves = bothTake(fs('y = y + K', 'const K: f32 = smoothstep(f32(1.), 1., 0.5)'));
    lifted('K', wgslAt(halves, 'O0'));
    const written = bothTake(fs('y = y + K', 'const K: f32 = smoothstep(1., 1., 0.5)'));
    expect(wgslAt(written, 'O0')).toContain('const K: f32 = 0.0;');
  });
});

describe('a module variable with a call outside its domain compiles (change 0169, P2)', () => {
  const program = (initializer: string): string => `"use typeshade"
let v: f32 = ${initializer}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  return vec4(v, uv.x, 0., 1.)
}
`;

  it('takes sqrt, smoothstep and an operator, and starts the entry with the assignment', () => {
    for (const init of ['sqrt(-1.)', 'smoothstep(f32(1.), 1., 0.5)', '(-2.) ** 0.5']) {
      const halves = bothTake(program(init));
      const wgsl = wgslAt(halves, 'O0');
      expect(wgsl).toContain('var<private> v: f32;');
      expect(wgsl).toMatch(/\n {2}v = /);
    }
    expect(valueAt(bothTake(program('sqrt(-1.)')), 3).tree).toBeNaN();
    const written = wgslAt(bothTake(program('smoothstep(1., 1., 0.5)')), 'O0');
    expect(written).toContain('var<private> v: f32 = 0.0;');
  });

  it('takes sqrt(4.) and keeps its initializer', () => {
    const wgsl = wgslAt(bothTake(program('sqrt(4.)')), 'O0');
    expect(wgsl).not.toContain('var<private> v: f32;');
  });
});

describe('the run-time sentence at module scope, and the run-time evaluation in a function (change 0168, P3)', () => {
  it('takes each program in a function, binds the operand, and evaluates at run time', () => {
    const cases: [string, number][] = [
      ['y = 10. ** 40.', 1e40],
      ['y = y + Math.pow(1e19, 2.) * 10.', 1e39 + 3],
      ['y = exp(89.)', Math.exp(89)],
      ['y = exp2(128.)', 2 ** 128],
    ];
    for (const [body, want] of cases) {
      const halves = bothTake(fs(body));
      for (const level of LEVELS) {
        expect(wgslAt(halves, level), `${body} ${level}`).toMatch(/let _c\d+ = /);
      }
      const { tree, js } = valueAt(halves, 3);
      expect(tree, body).toBeCloseTo(want, -30);
      expect(js, body).toBe(tree);
    }
  });

  it('takes a module constant', () => {
    const halves = bothTake(fs('y = y + K', 'const K: f32 = exp(100.)'));
    lifted('K', wgslAt(halves, 'O0'));
    expect(valueAt(halves, 3).tree).toBe(3 + Math.exp(100));
  });
});
