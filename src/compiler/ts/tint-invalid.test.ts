// Verifies: Rule 8.8 (docs/language-design.md; traced in reqs/).
// ═══ Programs this front end once accepted and Tint refused — now the rules that closed them ═══
//
// EVERY ROW IN THIS FILE IS CLOSED. Each began as a program that compiled with ZERO diagnostics
// and produced WGSL that Chromium's shader compiler rejects, written as `it.fails` — vitest's
// inverted `it`, which is red when the body PASSES — so that the lane adding the fix could not
// forget the row: the suite went red on the fix until it was flipped. That is exactly what
// happened, five times (#165 for the reserved keyword, then #156, #158 and #160 twice), and
// each row now asserts the shipped rule by CODE and by sentence instead of recording a gap.
//
// ONE OF THE FIVE DID NOT ANNOUNCE ITSELF, and the reason is worth keeping. The L15 row's
// `it.fails` body asked whether a DIAGNOSTIC appeared; #156 closed it by PADDING instead, which
// produces none, so the body went on failing and the row stayed green. What caught the fix was
// its companion arm, which pinned the defective EMIT. A row whose title admits two outcomes
// ("refused, or padded") needs the companion to watch the emit, not the diagnostic.
//
// WHY A SUITE OF ITS OWN. These are not argument-check cases belonging to one builtin's file;
// they are the residue of the WGSL spec audit of 2026-09-21 (#144), which asked what the front
// end lets through, and the answer is a class: a program that compiles here, emits, passes the
// GLSL leg, and then fails at `createShaderModule` on the author's machine. Keeping them in one
// place makes the size of that class visible, and shrinking it visible too.
//
// HOW THE TINT COLUMN WAS MEASURED. Each WGSL below was handed to Tint through the compile
// gate's own instruments (Chromium's WebGPU on SwiftShader, with the deliberately broken
// shader checked first) on 2026-09-21; the refusal Tint gave is quoted on each row.
//
// TWO OF THE FOUR LANGUAGE ROWS READ THEIR OPERAND FROM A UNIFORM, and that is load-bearing rather than
// decoration. Written as `const n: i32 = 2` the front end folds the value to the literal `2`,
// and a WGSL integer LITERAL is an abstract-int that converts to `f32` (or `u32`) on its own —
// measured on Tint, which ACCEPTS that program. So a defect that is about a non-const `i32` in
// a slot the spec types otherwise needs a value no constant folder can reach: the shift below,
// and the texture rows in `texture-dims.test.ts`. The other two are structural — an integer
// varying's missing attribute and a write to a parameter — and need no such care.
// SPEC CITATIONS. `wgsl.txt:N` and `glsl-es-300.txt:N` are the audit's own coordinates — the
// line in the W3C WGSL and Khronos GLSL ES 3.00 spec TEXTS as #144 read them, not files in
// this repository. They are kept verbatim so a row here can be matched against the issue
// that filed it; `core.def:N` is Tint's intrinsic table, of which
// `src/core/spec-conformance/fixtures/` holds the checked-in texture and stage slices.
import { describe, expect, it } from 'vitest';
import { compile } from './compile.js';
import type { ModuleDecl } from '../../core/ir/index.js';
import { autoVars } from '../../core/passes/opt/index.js';

const errorsOf = (src: string): string[] =>
  compile(src)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => d.message);

/** Compiles clean AND emits WGSL — the precondition every row below shares, and the reason
 *  none of them is caught by anything: there is nothing for a reader to look at. */
const compilesClean = (src: string): string => {
  const result = compile(src);
  expect(result.diagnostics.filter((d) => d.category === 'error').map((d) => d.message)).toEqual(
    [],
  );
  return result.wgsl ?? '';
};

describe('a uniform holding an array of a type narrower than 16 bytes (L15)', () => {
  // Tint: "'uniform' storage requires that array elements are aligned to 16 bytes, but array
  // element of type 'f32' has a stride of 4 bytes. Consider using a vector or struct as the
  // element type instead." (wgsl.txt:16028-16041)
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

  // CLOSED by #156, which chose the second of the two answers this row admitted: the array is
  // PADDED rather than refused, so a uniform array of a narrow type is authorable and the
  // emitted element carries a 16-byte stride.
  //
  // Worth recording how this one was caught, because the ratchet did NOT fire: the `it.fails`
  // body asked for a DIAGNOSTIC, and padding produces none, so it went on failing and stayed
  // green. What caught it was the companion arm below, which pinned the defective EMIT —
  // `xs: array<f32, 4>` is no longer what comes out. A row whose body admits two outcomes
  // needs the companion to be the emit, not the diagnostic.
  it('pads the element to a 16-byte stride and aligns the array, so Tint takes it', () => {
    const wgsl = compilesClean(src);
    expect(wgsl).toContain('@align(16) xs: array<_Pad16_f32, 4>');
    expect(wgsl).not.toContain('xs: array<f32, 4>');
  });
});

describe('a shift whose right-hand side is not u32 (L38)', () => {
  // Tint: "no matching overload for 'operator << (i32, i32)' … 'operator << (T, u32) -> T'"
  // (wgsl.txt:10163-10173). The compound path already wraps the right-hand side in `u32(...)`
  // (`lower/statement.ts`); the binary path does not.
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

  // CLOSED by #160: the binary path now wraps the right-hand side the way the compound path
  // always did, so both spell the operand `u32(...)` and neither reaches Tint as `(i32, i32)`.
  it('wraps the right-hand side as u32, the overload WGSL declares', () => {
    const wgsl = compilesClean(src);
    expect(wgsl).toContain('u.x << u32(u.n)');
    expect(wgsl).not.toMatch(/u\.x << u\.n/);
  });
});

describe('an integer varying emitted without @interpolate(flat) (L53)', () => {
  // Tint: "integral user-defined vertex outputs must have a '@interpolate(flat)' attribute"
  // (wgsl.txt:14932-14933). The GLSL writer already adds `flat` (`backends/glsl.ts`), so the
  // two targets disagree: the WebGL2 leg links and the WebGPU one does not.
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

  // CLOSED by #158: `flat` is derived for every integer varying, so the two targets agree —
  // the GLSL writer had always added `flat`, and it was the WGSL side that was silent.
  it('derives @interpolate(flat) for an integer varying, so both targets agree', () => {
    const wgsl = compilesClean(src);
    expect(wgsl).toContain('@location(0) @interpolate(flat) id: u32,');
    // A FLOAT varying must not pick it up: the rule is about integers, not about locations.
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
  // Tint: "cannot assign to parameter 'a'" (wgsl.txt:7469, 10896-10899). The source form
  // now writes a distinct local initialized from that immutable parameter (Rule 8.8).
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

  // #431 keeps the immutable input and writes a fresh value local instead (Rule 8.8).
  it('copies a written parameter into a local with a distinct WGSL name', () => {
    const errors = compile(src).diagnostics.filter((d) => d.category === 'error');
    expect(errors).toHaveLength(0);
    expect(copiesOf(compile(src).module)).toEqual(['a_1 = a']);
  });

  // The remedy the message spells has to compile, or the refusal sends the author in a circle.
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
  // THIS ROW HAS BEEN CLOSED, and the history is the point of keeping it. It was found by
  // writing this suite — an earlier draft of the texture rows in `texture-dims.test.ts` named a
  // uniform field `ref`, which made those programs Tint-invalid for a reason that had nothing
  // to do with the row they pinned — and at the time the front end accepted all nine names with
  // zero diagnostics and emitted a module Tint refuses (`'ref' is a reserved keyword`, measured
  // 2026-09-21). #165 closed it with a refusal (TS8068), and change 0070 replaced the refusal
  // with a fresh spelling of the field, which Tint accepts (the compile gate's reserved-names leg).
  //
  // The asymmetry it came from: `src/core/reserved-words.ts` has always existed and the GLSL
  // path used it, but the rename applied to GENERATED identifiers only, so an AUTHORED name
  // reached the WGSL verbatim. `var` is in the list too, where Tint's own message for the
  // authored spelling is a parse error ("expected '}' for struct declaration").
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
