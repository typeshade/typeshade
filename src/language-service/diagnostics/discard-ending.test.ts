import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';

const fragment = (body: string, extra = ''): string => `"use typeshade";
${extra}@fragment export function fs(p: builtin<"position">): vec4 { ${body} }
`;

describe('a fragment whose last path is discard is taken by both halves (Rules 12.7, 7.10)', () => {
  it.each([
    ['an if with discard in one arm', 'if (p.x > 1.) { discard; } else { return vec4(1.); }'],
    ['a discard after a returning if', 'if (p.x > 1.) { return vec4(1.); } discard;'],
    ['a discard as the whole body', 'discard;'],
    ['a block that ends in discard', '{ discard; }'],
    [
      'an else-if chain that ends in discard',
      'if (p.x > 1.) { return vec4(1.); } else if (p.x > 0.5) { return vec4(0.); } else { discard; }',
    ],
  ])('%s', (_name, body) => {
    const halves = bothTake(fragment(body));
    expect(halves.result.wgsl).toContain('discard;');
    expect(halves.result.wgsl).toMatch(/return vec4<f32>\(0\.0, 0\.0, 0\.0, 0\.0\);\n\}/);
    expect(halves.result.glsl?.fragment).toMatch(/(return|_ret =) vec4\(0\.0, 0\.0, 0\.0, 0\.0\);/);
  });

  it('adds no return to a body that returns on every path', () => {
    const halves = bothTake(
      fragment('if (p.x > 1.) { return vec4(1.); } else { return vec4(0.5); }'),
    );
    expect(halves.result.wgsl).not.toContain('vec4<f32>(0.0, 0.0, 0.0, 0.0)');
  });

  it('still refuses a path that reaches the end with no discard or return', () => {
    bothRefuse(
      fragment('if (p.x > 1.) { discard; }'),
      'TS8021',
      'Function "fs" returns vec4 but a path reaches the end of its body without a "return". Return a value on every path.',
    );
  });
});

describe('a switch that ends every path in return or discard (Rules 12.7, 7.10)', () => {
  it('is taken by both halves', () => {
    const halves = bothTake(
      fragment('switch (i32(p.x)) { case 0: { return vec4(1.); } default: { discard; } }'),
    );
    expect(halves.result.wgsl).toMatch(/return vec4<f32>\(0\.0, 0\.0, 0\.0, 0\.0\);\n\}/);
  });

  it('is refused when the switch has no default', () => {
    bothRefuse(
      fragment('switch (i32(p.x)) { case 0: { return vec4(1.); } case 1: { discard; } }'),
      'TS8021',
      'Function "fs" returns vec4 but a path reaches the end of its body without a "return". Return a value on every path.',
    );
  });
});
