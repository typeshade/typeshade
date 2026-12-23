import { describe, expect, it } from 'bun:test';
import { createTypeshadeLanguageService } from './service.js';
import { compile } from '../compiler/ts/compile.js';

const both = (source: string) => {
  const compiler = compile(source)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => `${d.code}: ${d.message}`);
  const service = createTypeshadeLanguageService();
  service.openDocument('a.ts', source);
  const editorSide = service
    .getDiagnostics('a.ts')
    .filter((d) => d.severity === 'error')
    .map((d) => `TS${String(d.code).replace(/^TS/, '')}: ${d.message}`);
  return { compiler, editorSide, service };
};

const agree = (source: string, expected: RegExp | undefined): void => {
  const { compiler, editorSide } = both(source);
  if (expected === undefined) expect(compiler).toEqual([]);
  else expect(compiler.join('\n')).toMatch(expected);
  expect(editorSide).toEqual(compiler);
};

const RECURSIVE =
  /^TS8031: "[\w.]+" calls itself and does not write its result type\. .*\(change 0163\)\.$/;

describe('a method with no written result type (class-methods.ts)', () => {
  it('the probe of #1295: both halves accept it and read the result as u32', () => {
    const source = `"use typeshade";
class C { m(a: u32) { return a / 2; } }
export function t(x: u32): u32 { return new C().m(x); }
`;
    agree(source, undefined);
    expect(compile(source).wgsl).toMatch(/fn C_m\([^)]*\) -> u32/);
    const { service } = both(source);
    expect(service.getHover('a.ts', { line: 1, character: 11 })?.contents).toContain('): u32');
  });

  it('a recursive method that writes no result type is the one TS8031 on both halves', () => {
    agree(
      `"use typeshade";
class C { m(n: u32) { if (n > 0) { return this.m(n - 1) + 1; } return 0; } }
export function t(vi: u32): u32 { return new C().m(vi); }
`,
      RECURSIVE,
    );
  });

  it('a recursive method that writes its result type is taken by both halves', () => {
    agree(
      `"use typeshade";
class C { m(n: u32): u32 { if (n > 0) { return this.m(n - 1) + 1; } return 0; } }
export function t(vi: u32): u32 { return new C().m(vi); }
`,
      undefined,
    );
  });

  it('the neighbour function with the same body gives the same on both halves', () => {
    agree(
      `"use typeshade";
function g(n: u32) { if (n > 0) { return g(n - 1) + 1; } return 0; }
export function t(vi: u32): u32 { return g(vi); }
`,
      RECURSIVE,
    );
  });

  it('a static method and a method whose result a caller types: both halves accept', () => {
    agree(
      `"use typeshade";
class C { static m() { return 5 * 2; } n() { return 5 * 2; } }
export function t(vi: u32): u32 { const a: u32 = C.m(); const b: u32 = new C().n(); return a + b + vi; }
`,
      undefined,
    );
  });
});

describe('a getter with no written result type (class-methods.ts, local-numeric-inference.ts)', () => {
  it('a recursive getter that writes no result type is the one TS8031 on both halves', () => {
    agree(
      `"use typeshade";
class C { v: u32 = 1; get m() { if (this.v > 0) { return this.m + 1; } return 0; } }
export function t(vi: u32): u32 { return new C().m; }
`,
      RECURSIVE,
    );
  });

  it('a recursive getter that writes its result type is taken by both halves', () => {
    agree(
      `"use typeshade";
class C { v: u32 = 1; get m(): u32 { if (this.v > 0) { return this.m + 1; } return 0; } }
export function t(vi: u32): u32 { return new C().m; }
`,
      undefined,
    );
  });

  it('a local read from a getter and from a u32 gives one diagnostic list', () => {
    agree(
      `"use typeshade";
class C { get m() { return abs(~(1|2)); } }
export function t(vi: u32): u32 {
  let a = 7;
  a = new C().m;
  a /= vi;
  return u32(a);
}
`,
      /Cannot infer "a"/,
    );
  });

  it('the neighbour method gives the same on both halves', () => {
    agree(
      `"use typeshade";
class C { m() { return abs(~(1|2)); } }
export function t(vi: u32): u32 {
  let a = 7;
  a = new C().m();
  a /= vi;
  return u32(a);
}
`,
      /Cannot infer "a"/,
    );
  });

  it('a getter beside a setter, and a getter a caller reads: both halves accept', () => {
    agree(
      `"use typeshade";
class C { v: u32 = 1; get p() { return this.v * 2; } set p(x) { this.v = x; } }
export function t(vi: u32): u32 { const c = new C(); c.p = vi; return c.p; }
`,
      undefined,
    );
    agree(
      `"use typeshade";
class C { get m() { return 5 * 2; } }
export function t(vi: u32): u32 { const c = new C(); const a: u32 = c.m; return a + vi; }
`,
      undefined,
    );
  });
});

describe('a callee with no written result type under a class upcast (class-upcasts.ts)', () => {
  const program = (callee: string, write: string): string => `"use typeshade";
class B { x: f32 = 1; get() { return this.x * 2; } }
class D extends B { w: f32 = 2; }
${callee}
function use(b: B): f32 { return b.get(); }
export function t(a: f32): f32 {
  const d = new D();
  let q = g();
  ${write}
  return use(d) + q.x;
}
`;

  it('refuses the upcast on both halves for a callee that writes no result type', () => {
    for (const write of ['q.x += 5;', 'q.x = 5;']) {
      agree(program('function g() { return vec2(1, 2) * 2; }', write), /"D" extends "B"/);
    }
  });

  it('the neighbour whose callee writes `: vec2` is read as written on both halves', () => {
    agree(program('function g(): vec2 { return vec2(1, 2) * 2; }', 'q.x = 5;'), undefined);
  });

  it('a callee that returns the derived class: both halves accept the same upcast', () => {
    agree(
      `"use typeshade";
class B { v: u32 = 1; get() { return this.v * 2; } }
class D extends B { w: u32 = 2; }
function mk() { return new D(); }
function use(b: B): u32 { return b.get(); }
export function t(x: u32): u32 { const d = mk(); return use(d); }
`,
      undefined,
    );
  });
});

describe('an exported function with no written result type (statement.ts)', () => {
  const REFUSAL = /is 3000000000 on its u32 bits and -1294967296 in TypeScript/;

  it('refuses a returned value with two readings on both halves', () => {
    for (const body of [
      'if (vi > 0) { return vi * 2; } return (3000000000|0);',
      'if (vi > 0) { return (3000000000|0); } return vi * 2;',
      'return (3000000000|0);',
    ]) {
      agree(`"use typeshade";\nexport function t(vi: u32) { ${body} }\n`, REFUSAL);
    }
  });

  it('the edit the refusal names compiles on both halves', () => {
    agree(
      `"use typeshade";
export function t(vi: u32) { if (vi > 0) { return vi * 2; } return u32(3000000000|0); }
`,
      undefined,
    );
  });

  it('refuses a written `: u32` result over the tree, and takes the conversion', () => {
    agree(
      `"use typeshade";
export function t(vi: u32): u32 { if (vi > 0) { return vi * 2; } return (3000000000|0); }
`,
      /so the "u32" written for the result of "t" does not say which value it means/,
    );
    agree(
      `"use typeshade";
export function t(vi: u32): u32 { if (vi > 0) { return vi * 2; } return u32(3000000000|0); }
`,
      undefined,
    );
  });
});

describe('an entry with no written result type (function.ts, change 0136)', () => {
  it('refuses a compute entry that returns a value on both halves', () => {
    agree(
      `"use typeshade";
@compute([8]) export function cs(id: builtin<"global_invocation_id">) { return id.x * 2; }
`,
      /a compute entry returns nothing/,
    );
  });

  it('the neighbours that return nothing, or return a position, agree', () => {
    agree(
      `"use typeshade";
@compute([8]) export function cs(id: builtin<"global_invocation_id">) { }
`,
      undefined,
    );
    agree(
      `"use typeshade";
@vertex export function vs(vi: builtin<"vertex_index">) { return vec4(f32(vi) * 2); }
`,
      undefined,
    );
  });

  it('a vertex entry with no position is refused once on both halves', () => {
    agree(
      `"use typeshade";
@vertex export function vs(vi: builtin<"vertex_index">) { return vec2(f32(vi)) * 2; }
`,
      /is a vertex entry, so it returns the position/,
    );
    agree(
      `"use typeshade";
interface V { uv: vec2 }
@vertex export function vs(vi: builtin<"vertex_index">) { return { uv: vec2(f32(vi)) * 2 }; }
`,
      /has to carry the position/,
    );
  });

  it('a fragment entry that returns a struct literal, a scalar or a vector: both accept', () => {
    agree(
      `"use typeshade";
interface Color { color: vec4; n: f32 }
@fragment export function fs(p: builtin<"position">) { return { color: p * 2, n: 1 }; }
`,
      undefined,
    );
    agree(
      `"use typeshade";
@fragment export function fs(p: builtin<"position">) { return p.x * 2; }
`,
      undefined,
    );
  });

  it('a literal that matches two structs is refused on both halves', () => {
    agree(
      `"use typeshade";
interface P { color: vec4; n: f32 }
interface Q { color: vec4; n: f32 }
@fragment export function fs(p: builtin<"position">) { return { color: p * 2, n: 1 }; }
`,
      /matches "P" and "Q" alike/,
    );
  });
});

describe('a function written as an argument (function-args.ts, structs.ts)', () => {
  it('a lambda for a parameter that takes u32, u32 | undefined or vec2: both accept', () => {
    agree(
      `"use typeshade";
function apply(f: (a: u32) => u32, x: u32): u32 { return f(x); }
export function t(x: u32): u32 { return apply((a) => a / 2, x); }
`,
      undefined,
    );
    agree(
      `"use typeshade";
function each(f: (a: u32) => u32 | undefined, x: u32): u32 { const r = f(x); return r ?? 0; }
export function t(x: u32): u32 { return each((a) => a * 2, x); }
`,
      undefined,
    );
    agree(
      `"use typeshade";
function each(f: (a: vec2) => vec2, x: vec2): vec2 { return f(x); }
export function t(x: vec2): vec2 { return each((a) => a * 2, x); }
`,
      undefined,
    );
  });

  it('a lambda whose result the parameter does not take is refused alike', () => {
    agree(
      `"use typeshade";
function each(f: (a: u32) => f32, x: u32): f32 { return f(x); }
export function t(x: u32): f32 { return each((a) => i32(a) * 2, x); }
`,
      /returns f32 where its calls use it and i32 at a "return"/,
    );
  });

  it('an arrow function whose body is an assignment runs as a statement on both halves', () => {
    agree(
      `"use typeshade";
export function t(x: u32): u32 { let c: u32 = 0; const f = (a: u32) => c = a * 2; f(x); return c; }
`,
      undefined,
    );
  });
});
