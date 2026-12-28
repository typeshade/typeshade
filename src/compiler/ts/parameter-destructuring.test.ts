import { describe, expect, it } from 'bun:test';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';

const TYPES = `"use typeshade";
type P = { a: f32; b: f32 };
type Q = { inner: P; list: array<f32, 3> };
`;

const program = (decls: string, result: string): string => `${TYPES}${decls}
@fragment export function fs(x: location<0, f32>): vec4f {
  const p: P = { a: x, b: 3.0 };
  const q: Q = { inner: p, list: [4.0, 5.0, x] };
  return vec4f(${result}, 0.0, 0.0, 1.0);
}
`;

const texts = (source: string) => {
  const { result } = bothTake(source);
  return {
    wgsl: result.wgsl!,
    glsl: [result.glsl!.vertex, result.glsl!.fragment].join('\n'),
    out: result.eval('fs', [2]),
  };
};

const PAIRS: readonly (readonly [string, string, string, string, number])[] = [
  [
    'a helper',
    'function f({ a, b }: P): f32 { return a * b; }',
    'function f(arg0: P): f32 { let { a, b } = arg0; return a * b; }',
    'f(p)',
    6,
  ],
  [
    'a renamed and written binding',
    'function f({ a: width, b }: P): f32 { width = width * 10.0; return width + b; }',
    'function f(arg0: P): f32 { let { a: width, b } = arg0; width = width * 10.0; return width + b; }',
    'f(p) + p.a',
    25,
  ],
  [
    'a second parameter that is a pattern',
    'function f(k: f32, { a, b }: P): f32 { return k * a + b; }',
    'function f(k: f32, arg1: P): f32 { let { a, b } = arg1; return k * a + b; }',
    'f(10.0, p)',
    23,
  ],
  [
    'a nested object and array pattern',
    'function f({ inner: { a }, list: [u, , w] }: Q): f32 { return a * 100.0 + u * 10.0 + w; }',
    'function f(arg0: Q): f32 { let { inner: { a }, list: [u, , w] } = arg0; return a * 100.0 + u * 10.0 + w; }',
    'f(q)',
    242,
  ],
  [
    'an array parameter',
    'function f([u, v]: array<f32, 2>): f32 { return u * 10.0 + v; }',
    'function f(arg0: array<f32, 2>): f32 { let [u, v] = arg0; return u * 10.0 + v; }',
    'f([x, 7.0])',
    27,
  ],
  [
    'a vector read by component name',
    'function f({ x, y }: vec2f): f32 { return x * 10.0 + y; }',
    'function f(arg0: vec2f): f32 { let { x, y } = arg0; return x * 10.0 + y; }',
    'f(vec2f(x, 7.0))',
    27,
  ],
  [
    'a static method, an instance method and a constructor',
    `class C {
  w: f32 = 1.0;
  constructor({ a }: P) { this.w = this.w + a; }
  static s({ a, b }: P): f32 { return a - b; }
  m({ b }: P, k: f32): f32 { return b * k + this.w; }
}`,
    `class C {
  w: f32 = 1.0;
  constructor(arg0: P) { let { a } = arg0; this.w = this.w + a; }
  static s(arg0: P): f32 { let { a, b } = arg0; return a - b; }
  m(arg0: P, k: f32): f32 { let { b } = arg0; return b * k + this.w; }
}`,
    'C.s(p) + new C(p).m(p, 100.0)',
    302,
  ],
  [
    'a setter',
    `class C {
  w: f32 = 1.0;
  set v({ a }: P) { this.w = a; }
  get v(): P { return { a: this.w, b: 0.0 }; }
}
function f(p: P): f32 { let c = new C(); c.v = p; return c.w; }`,
    `class C {
  w: f32 = 1.0;
  set v(arg0: P) { let { a } = arg0; this.w = a; }
  get v(): P { return { a: this.w, b: 0.0 }; }
}
function f(p: P): f32 { let c = new C(); c.v = p; return c.w; }`,
    'f(p)',
    2,
  ],
  [
    'local functions, block and concise arrows',
    `function f(p: P): f32 {
  function sub({ a, b }: P): f32 { return a - b; }
  const mul = ({ a, b }: P): f32 => a * b;
  const add = ({ a }: P) => { return a + p.b; };
  return sub(p) * 100.0 + mul(p) * 10.0 + add(p);
}`,
    `function f(p: P): f32 {
  function sub(arg0: P): f32 { let { a, b } = arg0; return a - b; }
  const mul = (arg0: P): f32 => { let { a, b } = arg0; return a * b; };
  const add = (arg0: P) => { let { a } = arg0; return a + p.b; };
  return sub(p) * 100.0 + mul(p) * 10.0 + add(p);
}`,
    'f(p)',
    -35,
  ],
  [
    'a local function that reads a binding',
    'function f({ a }: P): f32 { function g(): f32 { a = a + 1.0; return a; } return g() * 10.0 + a; }',
    'function f(arg0: P): f32 { let { a } = arg0; function g(): f32 { a = a + 1.0; return a; } return g() * 10.0 + a; }',
    'f(p)',
    33,
  ],
  [
    'a generic helper',
    'function f<T>({ a }: P, t: T): T { return t; }\nfunction h({ a, b }: P): f32 { return a * b; }',
    'function f<T>(arg0: P, t: T): T { let { a } = arg0; return t; }\nfunction h(arg0: P): f32 { let { a, b } = arg0; return a * b; }',
    'f(p, h(p))',
    6,
  ],
  [
    'a module constant named like the generated parameter',
    'const arg0: f32 = 7.0;\nfunction f({ a }: P): f32 { return a + arg0; }',
    'const arg0: f32 = 7.0;\nfunction f(arg0_: P): f32 { let { a } = arg0_; return a + arg0; }',
    'f(p)',
    9,
  ],
];

describe('a destructuring pattern in a parameter', () => {
  for (const [name, pattern, body, call, value] of PAIRS) {
    it(`is the destructuring in the body, for ${name}`, () => {
      const got = texts(program(pattern, call));
      const want = texts(program(body, call));
      expect(got.wgsl).toBe(want.wgsl);
      expect(got.glsl).toBe(want.glsl);
      expect((got.out as number[])[0]).toBe(value);
      expect(got.out).toEqual(want.out);
    });
  }
});

const refused = (decls: string, call: string): string => program(decls, call);

const FORMS: readonly (readonly [string, string, string, string, string])[] = [
  [
    'a default for an element',
    'function f({ a = 1.0 }: P): f32 { return a; }',
    'f(p)',
    'TS8099',
    'A default in a pattern has no shader form: every field of a struct is present, so there is nothing for it to stand in for.',
  ],
  [
    'a rest element',
    'function f({ a, ...rest }: P): f32 { return a; }',
    'f(p)',
    'TS8099',
    'A rest element has no shader form: a struct is exactly its fields, so there is no remainder to name. Read the fields you need.',
  ],
  [
    'a default for the parameter',
    'function f({ a }: P = { a: 1.0, b: 2.0 }): f32 { return a; }',
    'f(p)',
    'TS8020',
    'A destructured parameter with a default, "{ a }", is not supported yet. Name the parameter "p", keep its type and default, and destructure it in the body: let { a } = p;',
  ],
  [
    'an optional parameter',
    'function f({ a }?: P): f32 { return 1.0; }',
    'f(p)',
    'TS8020',
    'A destructured parameter that is optional, "{ a }", is not supported yet. Name the parameter, "p?: P", test it with "if (p !== undefined)", and destructure it there: let { a } = p;',
  ],
  [
    'a missing type annotation',
    'function f({ a }): f32 { return 1.0; }',
    'f(p)',
    'TS8002',
    'Parameter "{ a }" requires a TypeShade type annotation.',
  ],
  [
    'a function written as an argument',
    'function g(h: (p: P) => f32, p: P): f32 { return h(p); }',
    'g(({ a }) => a, p)',
    'TS8020',
    'A parameter of a function written as an argument is a plain name, with no default, rest or destructuring. Name the parameter "p2" and destructure it in the body: let { a } = p2;',
  ],
];

describe('a pattern that a parameter cannot take', () => {
  for (const [name, decls, call, code, sentence] of FORMS) {
    it(`is refused, for ${name}`, () => {
      bothRefuse(refused(decls, call), code, sentence);
    });
  }

  it('is refused on a host function', () => {
    bothRefuse(
      `"use typeshade";
type P = { a: f32 };
declare function h({ a }: P): f32;
@fragment export function fs(): vec4f { return vec4f(h({ a: 1.0 })); }
`,
      'TS8020',
      'Host function "h" has a destructured parameter, "{ a }", which is not supported yet: declare one parameter for each field, and pass the fields.',
    );
  });

  it('is refused on an entry parameter', () => {
    bothRefuse(
      `"use typeshade";
type V = { uv: location<0, vec2f> };
@fragment export function fs({ uv }: V): vec4f { return vec4f(uv, 0.0, 1.0); }
`,
      'TS8020',
      'An entry\'s parameters come from the pipeline, and a destructured one, "{ uv }", is not supported yet. Name the parameter, "p: V", and destructure it in the body: let { uv } = p;',
    );
  });

  it('is refused on a kernel the host calls', () => {
    bothRefuse(
      `"use typeshade";
type P = { a: f32 };
export function k(xs: array<f32>, { a }: P): void {
  for (let i: u32 = 0; i < xs.length; i++) { xs[i] = xs[i] * a; }
}
`,
      'TS8020',
      'A kernel function\'s parameters come from the host, and a destructured one, "{ a }", is not supported yet. Name the parameter, "p: P", and destructure it in the body: let { a } = p;',
    );
  });
});

describe('the editor on a pattern in a parameter', () => {
  const source = `"use typeshade";
type P = { a: f32; b: f32 };
function area({ a, b: height }: P): f32 {
  return a * height;
}
@fragment export function fs(): vec4f {
  return vec4f(area({ a: 1.0, b: 2.0 }), 0.0, 0.0, 1.0);
}
`;

  it('hovers each name and the function with the written pattern', () => {
    const { hover } = bothTake(source);
    expect(hover('a, b: height')).toContain('(parameter) a: f32');
    expect(hover('height }')).toContain('(parameter) height: f32');
    expect(hover('a * height')).toContain('(parameter) a: f32');
    const shown = hover('area(')!;
    expect(shown).toContain('function area({ a, b: height }: P): f32');
    expect(shown).not.toContain('arg0');
  });

  it('completes the bound names and renames one of them', () => {
    bothTake(source);
    const service = createTypeshadeLanguageService({});
    service.openDocument('a.shade.ts', source);
    const items = service.getCompletions('a.shade.ts', { line: 3, character: 9 });
    const labels = JSON.stringify(items);
    expect(labels).toContain('"height"');
    expect(labels).not.toContain('"arg0"');
    const edits = service.rename('a.shade.ts', { line: 3, character: 14 }, 'tall');
    const places = (edits['a.shade.ts'] ?? []).map((edit) => [
      edit.range.start.line,
      edit.range.start.character,
      edit.newText,
    ]);
    expect(places).toEqual([
      [2, 22, 'tall'],
      [3, 13, 'tall'],
    ]);
  });

  it('shows the pattern in signature help, and one spelling in each hover', () => {
    const forms = `"use typeshade";
type P = { a: f32; b: f32 };
function area({a,  b: height}: P): f32 { return a * height; }
class C {
  m({
    a,
    b,
  }: P): f32 { return a; }
  static s({a}: P): f32 { return a; }
}
@fragment export function fs(): vec4f {
  const p: P = { a: 1.0, b: 2.0 };
  const arr = ({a,  b}: P): f32 => a;
  return vec4f(area(p) + new C().m(p) + C.s(p) + arr(p), 0.0, 0.0, 1.0);
}
`;
    const { hover } = bothTake(forms);
    expect(hover('area(p)')).toContain('function area({ a, b: height }: P): f32');
    expect(hover('m(p)')).toContain('C.m({ a, b }: P): f32');
    expect(hover('s(p)')).toContain('C.s({ a }: P): f32');
    expect(hover('arr(p)')).toContain('const arr: ({ a, b }: P) => f32');
    const service = createTypeshadeLanguageService({});
    service.openDocument('a.shade.ts', forms);
    const help = (call: string) => {
      const before = forms.slice(0, forms.indexOf(call) + call.indexOf('(') + 1).split('\n');
      const position = { line: before.length - 1, character: before.at(-1)!.length };
      return service.getSignatureHelp('a.shade.ts', position)!.signatures[0]!.label;
    };
    expect(help('area(p)')).toBe('area({ a, b: height }: P): f32');
    expect(help('m(p)')).toBe('m({ a, b }: P): f32');
    expect(help('s(p)')).toBe('s({ a }: P): f32');
    expect(help('arr(p)')).toBe('arr({ a, b }: P): f32');
  });
});
