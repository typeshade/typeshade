// Verifies: Rule 6.6, Rule 12.4, Rule 12.6, Rule 13.3 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const program = (body: string): string => `"use typeshade";\n${body}`;

const SLOT = 'each slot carries one value.';
const ONCE = 'an entry takes each built-in once.';

describe('a built-in or a location used twice in one entry (Rule 12.6, Rule 13.3)', () => {
  it('refuses two parameters with one built-in', () => {
    bothRefuse(
      program(
        `@fragment export function fs(a: builtin<"position">, b: builtin<"position">): vec4 { return a + b; }`,
      ),
      'TS8010',
      `"fs" puts "a" and "b" both at builtin<"position">; ${ONCE}`,
    );
  });

  it('refuses a struct field and a parameter with one built-in', () => {
    bothRefuse(
      program(
        `class FIn { p: builtin<"position">; }\n@fragment export function fs(s: FIn, b: builtin<"position">): vec4 { return s.p + b; }`,
      ),
      'TS8010',
      `"fs" puts "s.p" and "b" both at builtin<"position">; ${ONCE}`,
    );
  });

  it('refuses the fields of two struct parameters with one built-in', () => {
    bothRefuse(
      program(
        `class A { p: builtin<"position">; }\nclass B { q: builtin<"position">; }\n@fragment export function fs(s: A, t: B): vec4 { return s.p + t.q; }`,
      ),
      'TS8010',
      `"fs" puts "s.p" and "t.q" both at builtin<"position">; ${ONCE}`,
    );
  });

  it('refuses two fields of one input struct with one built-in', () => {
    bothRefuse(
      program(
        `class FIn { p: builtin<"position">; q: builtin<"position">; }\n@fragment export function fs(s: FIn): vec4 { return s.p + s.q; }`,
      ),
      'TS8010',
      `Struct "FIn" puts "p" and "q" both at builtin<"position">; ${ONCE}`,
    );
  });

  it('refuses two fields of one output struct with one built-in', () => {
    bothRefuse(
      program(
        `class VOut { a: builtin<"position">; b: builtin<"position">; }\n@vertex export function vs(i: builtin<"vertex_index">): VOut { const o = new VOut(); o.a = vec4(0); o.b = vec4(0); return o; }`,
      ),
      'TS8010',
      `Struct "VOut" puts "a" and "b" both at builtin<"position">; ${ONCE}`,
    );
  });

  it('reports one struct mistake once, as the result of vs and the input of fs', () => {
    bothRefuse(
      program(
        `class VOut { a: builtin<"position">; b: builtin<"position">; u: location<0, vec2>; }\n@vertex export function vs(i: builtin<"vertex_index">): VOut { const o = new VOut(); o.a = vec4(0); o.b = vec4(0); o.u = vec2(0); return o; }\n@fragment export function fs(v: VOut): location<0, vec4> { return vec4(v.u, 0, 1); }`,
      ),
      'TS8010',
      `Struct "VOut" puts "a" and "b" both at builtin<"position">; ${ONCE}`,
    );
  });

  it('names each place of two parameters of one struct by its parameter', () => {
    bothRefuse(
      program(
        `class FIn { a: location<0, f32>; }\n@fragment export function fs(s: FIn, t: FIn): vec4 { return vec4(s.a + t.a); }`,
      ),
      'TS8010',
      `"fs" puts "s.a" and "t.a" both at location<0, …>; ${SLOT}`,
    );
  });

  it('refuses two vertex parameters with one built-in', () => {
    bothRefuse(
      program(
        `class VOut { p: builtin<"position">; }\n@vertex export function vs(a: builtin<"vertex_index">, b: builtin<"vertex_index">): VOut { const o = new VOut(); o.p = vec4(f32(a + b)); return o; }`,
      ),
      'TS8010',
      `"vs" puts "a" and "b" both at builtin<"vertex_index">; ${ONCE}`,
    );
  });

  it('refuses two compute parameters with one built-in', () => {
    bothRefuse(
      program(
        `@compute export function cs(a: builtin<"global_invocation_id">, b: builtin<"global_invocation_id">) {}`,
      ),
      'TS8010',
      `"cs" puts "a" and "b" both at builtin<"global_invocation_id">; ${ONCE}`,
    );
  });

  it('refuses a struct field and a parameter at one location', () => {
    bothRefuse(
      program(
        `class FIn { a: location<0, f32>; }\n@fragment export function fs(s: FIn, b: location<0, f32>): vec4 { return vec4(s.a + b); }`,
      ),
      'TS8010',
      `"fs" puts "s.a" and "b" both at location<0, …>; ${SLOT}`,
    );
  });

  it('refuses the fields of two struct parameters at one location', () => {
    bothRefuse(
      program(
        `class A { a: location<0, f32>; }\nclass B { b: location<0, f32>; }\n@fragment export function fs(s: A, t: B): vec4 { return vec4(s.a + t.b); }`,
      ),
      'TS8010',
      `"fs" puts "s.a" and "t.b" both at location<0, …>; ${SLOT}`,
    );
  });

  it('refuses a vertex struct field and a parameter at one location', () => {
    bothRefuse(
      program(
        `class VIn { a: location<0, f32>; }\nclass VOut { p: builtin<"position">; }\n@vertex export function vs(s: VIn, c: location<0, f32>): VOut { const o = new VOut(); o.p = vec4(s.a + c); return o; }`,
      ),
      'TS8010',
      `"vs" puts "s.a" and "c" both at location<0, …>; ${SLOT}`,
    );
  });

  it('keeps the vertex numbers of omitted locations clear of explicit ones', () => {
    const halves = bothTake(
      program(
        `class VIn { a: location<1, vec2>; b: vec2; }\nclass VOut { p: builtin<"position">; }\n@vertex export function vs(s: VIn, c: location<0, f32>): VOut { const o = new VOut(); o.p = vec4(s.a, s.b); return o; }`,
      ),
    );
    expect(halves.result.wgsl).toContain('@location(2) b: vec2<f32>');
  });

  it('takes one location on an input and on an output', () => {
    bothTake(
      program(
        `@fragment export function fs(a: location<0, f32>): location<0, vec4> { return vec4(a); }`,
      ),
    );
  });

  it('takes a vertex output at location 0 and a fragment input at location 0', () => {
    bothTake(
      program(
        `class VOut { p: builtin<"position">; u: location<0, vec2>; }\n@vertex export function vs(i: builtin<"vertex_index">): VOut { const o = new VOut(); o.p = vec4(0); o.u = vec2(0); return o; }\n@fragment export function fs(v: VOut): location<0, vec4> { return vec4(v.u, 0, 1); }`,
      ),
    );
  });

  it('takes different built-ins and a position output beside a vertex_index input', () => {
    bothTake(
      program(
        `@fragment export function fs(a: builtin<"position">, f: builtin<"front_facing">): vec4 { return a; }`,
      ),
    );
    bothTake(
      program(
        `class VOut { p: builtin<"position">; }\n@vertex export function vs(i: builtin<"vertex_index">): VOut { const o = new VOut(); o.p = vec4(f32(i)); return o; }`,
      ),
    );
  });

  it('takes position as an input and frag_depth as an output of one entry', () => {
    bothTake(
      program(
        `class FOut { c: location<0, vec4>; d: builtin<"frag_depth">; }\n@fragment export function fs(p: builtin<"position">): FOut { const o = new FOut(); o.c = p; o.d = 0.5; return o; }`,
      ),
    );
  });
});
