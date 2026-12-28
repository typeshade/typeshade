// The programs of issues 3144 and 3165 for the compile gate: a `?:` in the init or the update of a
// `for` that chooses a struct, an array or an optional value. Neither target has an operator for
// it, and the update runs it at the end of the body and at each `continue`.

const HEAD = `"use typeshade";
interface T3 { a: f32; b: f32; }
class P { k: f32 = 0.; get opt(): f32 | undefined { return this.k > 2. ? this.k : undefined; } }
function mk(x: f32): P | undefined { return x > 0. ? new P() : undefined; }
function inc(p: P): f32 { p.k += 1.; return p.k; }
function id(a: f32 | undefined): f32 { return a ?? 4.; }
export function f(x: f32): f32 {
  const s: T3 = { a: 1., b: 1. }; const t: T3 = { a: 1., b: 2. }; const p = new P(); const m = mk(x);
  const xs: array<f32, 2> = [0., 1.]; const ys: array<f32, 2> = [1., 0.]; let r: f32 = 0.;
`;

const TAIL = `
  return r + p.k;
}
@vertex export function vs(i: builtin<"vertex_index">): builtin<"position"> {
  return vec4(f32(i), 0., 0., 1.);
}
@fragment export function fs(p: builtin<"position">): vec4 { return vec4(f(p.x)); }
`;

const BODY = 'if (i === 2) { r += 0.5; continue; } r += 1.;';

const LOOPS: Readonly<Record<string, string>> = {
  'a struct in the update': `for (let i: u32 = 0; i < 6; i += u32((i < 2 ? s : t).b) + 1) { ${BODY} }`,
  'a struct in the init': `for (let i: u32 = u32((inc(p) > 0. ? s : t).b); i < 6; i++) { ${BODY} }`,
  'an array in the update': `for (let i: i32 = 0; i < 6; i += i32((r > 1. ? xs : ys)[1]) + 1) { ${BODY} }`,
  'an optional value in the update': `for (let i = 0; i < 9; i += i32(id(x > f32(i) ? 3. : undefined))) { ${BODY} }`,
  'a getter behind ?. in the update': `for (let i = 0; i < 9; i += i32(id(m?.opt)) + 1) { ${BODY} }`,
};

export const LOOP_HEADER_SOURCES: readonly {
  readonly id: string;
  readonly source: string;
}[] = Object.entries(LOOPS).map(([name, loop]) => ({
  id: `loop-header/${name}`,
  source: HEAD + loop + TAIL,
}));
