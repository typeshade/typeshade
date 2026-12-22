// Verifies: Rule 8.8 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import type { ModuleDecl } from '../../core/ir/index.js';
import { autoVars } from '../../core/passes/opt/index.js';

const errorsOf = (src: string): string[] =>
  compile(src)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => d.message);

const compilesClean = (src: string): string => {
  const result = compile(src);
  expect(result.diagnostics.filter((d) => d.category === 'error').map((d) => d.message)).toEqual(
    [],
  );
  return result.wgsl ?? '';
};

describe('a uniform holding an array of a type narrower than 16 bytes (L15)', () => {
  const src = `"use typeshade";
interface U {
  xs: array<f32, 4>;
  k: f32;
}
declare const u: uniform<U>;
interface V {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@fragment export function fs(v: V): vec4 {
  return vec4(u.xs[0] + u.k, 0., 0., 1.);
}
`;

  it('pads the element to a 16-byte stride and aligns the array, so Tint takes it', () => {
    const wgsl = compilesClean(src);
    expect(wgsl).toContain('@align(16) xs: array<_Pad16_f32, 4>');
    expect(wgsl).not.toContain('xs: array<f32, 4>');
  });
});

describe('a shift whose right-hand side is not u32 (L38)', () => {
  const src = `"use typeshade";
interface U {
  x: i32;
  n: i32;
}
declare const u: uniform<U>;
interface V {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@fragment export function fs(v: V): vec4 {
  return vec4(f32(u.x << u.n), 0., 0., 1.);
}
`;

  it('wraps the right-hand side as u32, the overload WGSL declares', () => {
    const wgsl = compilesClean(src);
    expect(wgsl).toContain('u.x << u32(u.n)');
    expect(wgsl).not.toMatch(/u\.x << u\.n/);
  });
});

describe('an integer varying emitted without @interpolate(flat) (L53)', () => {
  const src = `"use typeshade";
interface VsOut {
  pos: builtin<"position">;
  id: location<0, u32>;
}
@vertex export function vs(i: builtin<"vertex_index">): VsOut {
  return { pos: vec4(0., 0., 0., 1.), id: i };
}
@fragment export function fs(o: VsOut): vec4 {
  return vec4(f32(o.id), 0., 0., 1.);
}
`;

  it('derives @interpolate(flat) for an integer varying, so both targets agree', () => {
    const wgsl = compilesClean(src);
    expect(wgsl).toContain('@location(0) @interpolate(flat) id: u32,');
    const float = compilesClean(`"use typeshade";
interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@vertex export function vs(i: builtin<"vertex_index">): VsOut {
  return { pos: vec4(0., 0., 0., 1.), uv: vec2(0., 0.) };
}
@fragment export function fs(o: VsOut): vec4 {
  return vec4(o.uv, 0., 1.);
}
`);
    expect(float).toContain('@location(0) uv: vec2<f32>,');
    expect(float).not.toContain('@interpolate(flat)');
  });
});

const copiesOf = (m: ModuleDecl): string[] =>
  m.funcs
    .find((f) => f.name === 'h')!
    .body.flatMap((st) =>
      st.s === 'var' && (st.init?.op === 'varref' || st.init?.op === 'param')
        ? [`${st.name} = ${st.init.name}`]
        : [],
    );

describe('a helper that assigns to its whole parameter (L25)', () => {
  const src = `"use typeshade";
export function h(a: f32): f32 {
  a = 1.;
  return a;
}
interface V {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@fragment export function fs(v: V): vec4 {
  return vec4(h(v.uv.x), 0., 0., 1.);
}
`;

  it('copies a written parameter into a local with a distinct WGSL name', () => {
    const errors = compile(src).diagnostics.filter((d) => d.category === 'error');
    expect(errors).toHaveLength(0);
    expect(copiesOf(compile(src).module)).toEqual(['a_1 = a']);
  });

  it('takes the copy the message asks for, and emits it as a var', () => {
    const fixed = `"use typeshade";
export function h(a: f32): f32 {
  let a_ = a;
  a_ = 1.;
  return a_;
}
interface V {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@fragment export function fs(v: V): vec4 {
  return vec4(h(v.uv.x), 0., 0., 1.);
}
`;
    compilesClean(fixed);
    expect(copiesOf(autoVars(compile(fixed).module))).toEqual(['a_ = a']);
  });
});

describe('a struct field named with a WGSL reserved keyword', () => {
  const RESERVED = [
    'ref',
    'typedef',
    'union',
    'shared',
    'do',
    'asm',
    'enum',
    'inline',
    'static',
    'var',
  ];

  const withField = (name: string): string => `"use typeshade"
interface U {
  ${name}: f32;
}
declare const u: uniform<U>
interface V {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@fragment export function fs(v: V): vec4 {
  return vec4(u.${name}, 0., 0., 1.)
}
`;

  it('compiles every name WGSL reserves, under a fresh spelling of the field (change 0070)', () => {
    const wrong: string[] = [];
    for (const name of RESERVED) {
      const c = compile(withField(name));
      const errors = c.diagnostics.filter((d) => d.category === 'error');
      if (errors.length > 0) wrong.push(`${name}: ${errors.map((d) => d.message).join('; ')}`);
      else if (!(c.wgsl ?? '').includes(`  ${name}_: f32,`)) wrong.push(`${name}: not respelled`);
    }
    expect(wrong).toEqual([]);
  });

  it('leaves an ordinary field name alone, so the check is a rule and not a blanket', () => {
    expect(errorsOf(withField('weight'))).toEqual([]);
  });
});
