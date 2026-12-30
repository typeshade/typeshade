import { describe, expect, it } from 'bun:test';
import type { FuncDecl } from '../../core/ir/nodes.js';
import { voidT } from '../../core/ir/types.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { warnLostWrites } from './lost-writes.js';
import { bothHalves, bothTake } from '../../testing/both-halves.js';
import { SHADE_DTS } from '../../language-service/ambient.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { compile } from './compile.js';
import { referencesOfUnlowered } from './lost-writes/unlowered.js';
import { usesOf } from './lost-writes/uses.js';
import { parseSourceFile } from './program/source-file.js';

const message = (
  written: string,
  writer: string,
  binding: string | undefined,
  kind = 'a top-level let',
  reader = 'fs',
): string =>
  `${written} is written in ${writer}, and no write of it reaches ${reader}: ${kind} is per ` +
  `invocation, so a write in a host call or in another file's entry never reaches ${reader} or ` +
  `a later call. Pass the value from the host instead: ` +
  (binding === undefined
    ? 'declare it as a uniform or storage binding and give it at the call.'
    : `declare const ${written.slice(written.lastIndexOf('.') + 1).replace('#', '')}: ` +
      `${binding}, and give it at the call.`);

const program = (body: string): string => `"use typeshade";\n${body}\n`;

const readsTime = `@fragment export function fs(p: builtin<"position">): vec4 {
  return vec4(sin(time), 0., 0., 1.);
}`;

const issue = program(`let time: f32 = 0;
export function setTime(v: f32) { time = v; }
export function getTime(): f32 { return time; }
${readsTime}`);

function warnsBoth(source: string, sentences: readonly string[], written: readonly string[]) {
  const halves = bothHalves(source);
  expect(halves.result.diagnostics.map((d) => [d.category, d.code, d.message])).toEqual(
    sentences.map((s) => ['warning', 'TS8082', s]),
  );
  expect(halves.editor).toEqual(sentences.map((s) => `typeshade TS8082: ${s}`));
  const lines = source.split('\n');
  expect(
    halves.result.diagnostics.map((d) =>
      lines[d.line - 1]!.slice(d.character - 1, d.endCharacter - 1),
    ),
  ).toEqual([...written]);
  return halves;
}

describe('TS8082: a write of a top-level let that no entry reaches, to a variable an entry reads', () => {
  it('warns the program of issue #453 in both halves and leaves the emit as it was', () => {
    const halves = warnsBoth(issue, [message('time', 'setTime', 'uniform<f32>')], ['time = v']);
    expect(halves.result.wgsl).toBe(
      `var<private> time: f32 = 0.0;

fn setTime(v: f32) {
  time = v;
}

fn getTime() -> f32 {
  return time;
}

@fragment
fn fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
  return vec4<f32>(sin(time), 0.0, 0.0, 1.0);
}
`,
    );
    expect(halves.result.glsl?.fragment).toContain('_ret = vec4(sin(time), 0.0, 0.0, 1.0);');
  });

  it('warns each compound assignment, increment and decrement', () => {
    warnsBoth(
      program(`let time: f32 = 0;
export function add(v: f32) { time += v; }
export function up() { time++; }
export function down() { --time; }
${readsTime}`),
      ['add', 'up', 'down'].map((writer) => message('time', writer, 'uniform<f32>')),
      ['time += v', 'time++', '--time'],
    );
  });

  it('warns a write through an array parameter, at the call', () => {
    warnsBoth(
      program(`let a: array<f32, 4> = [0., 0., 0., 0.];
function fill(x: array<f32, 4>) { x[0] = 1.; }
export function set() { fill(a); }
@fragment export function fs(): vec4 { return vec4(a[0]); }`),
      [message('a', 'set', 'storage<array<f32, 4>>')],
      ['fill(a)'],
    );
  });

  it('warns a write of a static field, naming it as written', () => {
    warnsBoth(
      program(`class C {
  static n: f32 = 0;
  static bump(): void { C.n += 1; }
}
@fragment export function fs(): vec4 { return vec4(C.n); }`),
      [message('C.n', 'C.bump', 'uniform<f32>', 'a static field')],
      ['C.n += 1'],
    );
  });

  it('spells a bool vector as the unsigned vector a uniform takes', () => {
    warnsBoth(
      program(`let b: vec3b = vec3b(false);
export function set() { b.x = true; }
@fragment export function fs(): vec4 { return vec4(select(0., 1., b.x)); }`),
      [message('b', 'set', 'uniform<vec3u>')],
      ['b.x = true'],
    );
  });

  it('drops the # of a private static field in the suggestion', () => {
    warnsBoth(
      program(`class C {
  static #n: f32 = 0;
  static bump(): void { C.#n += 1; }
  static read(): f32 { return C.#n; }
}
@fragment export function fs(): vec4 { return vec4(C.read()); }`),
      [message('C.#n', 'C.bump', 'uniform<f32>', 'a static field')],
      ['C.#n += 1'],
    );
  });

  it('suggests no declaration when the name is a reserved word', () => {
    warnsBoth(
      program(`class C {
  static #default: f32 = 0;
  static bump(): void { C.#default += 1; }
  static read(): f32 { return C.#default; }
}
@fragment export function fs(): vec4 { return vec4(C.read()); }`),
      [message('C.#default', 'C.bump', undefined, 'a static field')],
      ['C.#default += 1'],
    );
  });
});

const decls = `interface S { a: f32; b: vec3 }
interface Flag { ok: bool }
interface List { a: array<f32, 4> }
interface Held { list: List; n: f32 }
interface Two { m: mat2x2<f32> }
interface Lanes { a: f32; b: vec3 }
interface U { u: vec2u }`;

const s = '{ a: 0., b: vec3(0.) }';
const two = '{ m: mat2x2f(0., 0., 0., 0.) }';
const zeros = '[0., 0., 0., 0.]';

const suggestions: readonly [string, string, string, string, string | undefined][] = [
  ['a number', 'f32', '1.', 'f32(v)', 'uniform<f32>'],
  ['a bool', 'bool', 'true', 'f32(v)', 'uniform<u32>'],
  ['a bool vector', 'vec3b', 'vec3b(true)', 'f32(v.x)', 'uniform<vec3u>'],
  [
    'a square matrix',
    'mat3x3<f32>',
    'mat3x3f(0.,0.,0.,0.,0.,0.,0.,0.,0.)',
    'v[0].x',
    'uniform<mat3x3>',
  ],
  ['a two-row matrix', 'mat2x2<f32>', 'mat2x2f(0., 0., 0., 0.)', 'v[0].x', undefined],
  ['an array', 'array<f32, 2>', '[0., 0.]', 'f32(v[0])', 'storage<array<f32, 2>>'],
  ['an array of bool', 'array<bool, 2>', '[false, false]', 'f32(v[0])', undefined],
  [
    'an array of two-row matrices',
    'array<mat2x2<f32>, 1>',
    '[mat2x2f(0., 0., 0., 0.)]',
    'v[0][0].x',
    undefined,
  ],
  ['an array of f64', 'array<f64, 1>', '[1.]', 'f32(v[0])', undefined],
  ['a struct', 'S', s, 'v.a', 'uniform<S>'],
  ['a struct with a bool', 'Flag', '{ ok: false }', 'f32(v.ok)', undefined],
  ['an array of them', 'array<Flag, 1>', '[{ ok: false }]', 'f32(v[0].ok)', undefined],
  ['a struct with a two-row matrix', 'Two', two, 'v.m[0].x', undefined],
  ['a struct with an array', 'List', `{ a: ${zeros} }`, 'v.a[0]', undefined],
  ['a struct that nests an array', 'Held', `{ list: { a: ${zeros} }, n: 0. }`, 'v.n', undefined],
  [
    'an array of structs',
    'array<Lanes, 1>',
    '[{ a: 0., b: vec3(0.) }]',
    'v[0].a',
    'storage<array<Lanes, 1>>',
  ],
  [
    'an array of structs with a u32 vector',
    'array<U, 1>',
    '[{ u: vec2u(0) }]',
    'f32(v[0].u.x)',
    undefined,
  ],
  ['an anonymous struct', '{ a: f32 }', '{ a: 0. }', 'v.a', undefined],
];

describe('TS8082 suggests only a declaration that both halves take', () => {
  it.each(suggestions)('for %s', (_, type, init, read, binding) => {
    const reads = `@fragment export function fs(): vec4 { return vec4(${read}); }`;
    const warned = `${decls}
let v: ${type} = ${init};
export function set() { v = v; }
${reads}`;
    warnsBoth(program(warned), [message('v', 'set', binding)], ['v = v']);
    if (binding !== undefined)
      bothTake(program(`${decls}\ndeclare const v: ${binding};\n${reads}`));
  });
});

const fill = `for (let i = 0; i < a.length; i++) { a[i] = scale; }`;
const readsScale = `@fragment export function fs(): vec4 { return vec4(scale); }`;

describe('TS8082 counts a kernel function as an entry', () => {
  it('stays silent when a kernel writes the variable it reads and a fragment reads', () => {
    bothTake(
      program(`let scale: f32 = 1;
export function k(a: array<f32>) { scale = 2.; ${fill} }
${readsScale}`),
    );
  });

  it('warns a host write of a variable that only a kernel reads, and names the kernel', () => {
    const sentence = message('scale', 'setScale', 'uniform<f32>', 'a top-level let', 'k');
    warnsBoth(
      program(`let scale: f32 = 1;
export function setScale(v: f32) { scale = v; }
export function k(a: array<f32>) { ${fill} }`),
      [sentence],
      ['scale = v'],
    );
    warnsBoth(
      program(`let scale: f32 = 1;
export function setScale(v: f32) { scale = v; }
export function k(a: array<f32>) { a.forEach((x, i) => { a[i] = x * scale; }); }`),
      [sentence],
      ['scale = v'],
    );
  });
});

describe('warnLostWrites', () => {
  it('skips a callee that is not among the functions', () => {
    const type = { kind: 'scalar', scalar: 'f32' } as const;
    const missing: FuncDecl = { name: 'g', params: [], ret: voidT, body: [] };
    const entry: FuncDecl = {
      name: 'fs',
      stage: 'fragment',
      params: [],
      ret: voidT,
      body: [
        {
          s: 'call',
          expr: {
            op: 'call',
            type: voidT,
            fn: 'g',
            declRef: missing,
            args: [],
          },
        },
      ],
    };
    const diagnostics: TsCompilerDiagnostic[] = [];
    warnLostWrites(
      [entry],
      [{ name: 't', type, space: 'private' }],
      new Map(),
      new Map(),
      parseSourceFile('a.shade.ts', ''),
      diagnostics,
      [],
    );
    expect(diagnostics).toEqual([]);
  });
});

describe('TS8082 stays silent', () => {
  it('when an entry reaches the write', () => {
    bothTake(
      program(`let seed: u32 = 1;
function next(): u32 { seed = seed * 48271; return seed; }
export function reseed() { seed = 7; }
@fragment export function fs(): vec4 { return vec4(f32(next())); }`),
    );
  });

  it('when an entry reaches the write through a function value or an array parameter', () => {
    bothTake(
      program(`let t: f32 = 0;
let a: array<f32, 4> = [0., 0., 0., 0.];
function apply(f: () => void): void { f(); }
function bump() { t += 1.; }
function fill(x: array<f32, 4>) { x[0] = 1.; }
@fragment export function fs(): vec4 { apply(bump); fill(a); return vec4(t + a[0]); }`),
    );
  });

  it('when only a function of the host reads the variable', () => {
    bothTake(
      program(`let time: f32 = 0;
export function setTime(v: f32) { time = v; }
export function getTime(): f32 { return time; }
@fragment export function fs(): vec4 { return vec4(1.); }`),
    );
  });

  it('on workgroup memory', () => {
    bothTake(
      program(`let shared: workgroup<f32>;
declare const out: storage<array<f32>, "read_write">;
export function set() { shared = 1.; }
@compute([1]) export function cs() { out[0] = shared; }`),
    );
  });

  it('on a variable that nothing writes, and on a local of the same name', () => {
    bothTake(
      program(`let time: f32 = 2;
export function local(): f32 { let time = 0.; time = 1.; return time; }
${readsTime}`),
    );
  });
});

const entryReads = (read: string): string =>
  `@fragment export function fs(): vec4 { return vec4(${read}); }`;

describe('TS8082 stays silent where a host function observes its own write', () => {
  it('when the writer calls a function that reads the variable', () => {
    bothTake(
      program(`let t: f32 = 1;
function wave(): f32 { return sin(t); }
export function waveAt(v: f32): f32 { t = v; return wave(); }
@fragment export function fs(p: builtin<"position">): vec4 { return vec4(wave(), 0., 0., 1.); }`),
    );
  });

  it('when the writer reads the variable in another statement', () => {
    bothTake(
      program(`let t: f32 = 1;
export function set(v: f32): f32 { t = v; return t * 2.; }
${entryReads('t')}`),
    );
  });

  it('when a caller of the writer reaches both the write and a read', () => {
    bothTake(
      program(`let t: f32 = 1;
export function setT(v: f32) { t = v; }
export function getT(): f32 { return t; }
export function both(v: f32): f32 { setT(v); return getT(); }
${entryReads('t')}`),
    );
  });

  it('when the read comes before the write, which no order analysis separates', () => {
    bothTake(
      program(`let t: f32 = 1;
export function swap(v: f32): f32 { const old = t; t = v; return old; }
${entryReads('t')}`),
    );
  });

  it('but not for a read inside the write statement itself', () => {
    warnsBoth(
      program(`let t: f32 = 1;
export function twice() { t = t * 2.; }
export function more(v: f32) { t += v; }
${entryReads('t')}`),
      [message('t', 'twice', 'uniform<f32>'), message('t', 'more', 'uniform<f32>')],
      ['t = t * 2.', 't += v'],
    );
  });

  it('but not for a reader that the writer does not reach', () => {
    warnsBoth(
      program(`let t: f32 = 1;
export function setT(v: f32) { t = v; }
export function getT(): f32 { return t; }
export function other(): f32 { return getT(); }
${entryReads('t')}`),
      [message('t', 'setT', 'uniform<f32>')],
      ['t = v'],
    );
  });
});

describe('TS8082 limits, silent', () => {
  it('in a module with no entry', () => {
    bothTake(
      program(`let t: f32 = 1;
export function setT(v: f32) { t = v; }
export function getT(): f32 { return t; }`),
    );
  });

  it('when the same entry writes the variable after its read', () => {
    bothTake(
      program(`let t: f32 = 1;
export function setT(v: f32) { t = v; }
@fragment export function fs(): vec4 { const x = t; t = 2.; return vec4(x); }`),
    );
  });

  it('when an entry writes one element and the host writes another', () => {
    bothTake(
      program(`let a: array<f32, 2> = [0., 0.];
export function set(v: f32) { a[1] = v; }
@fragment export function fs(): vec4 { a[0] = 1.; return vec4(a[1]); }`),
    );
  });
});

describe('TS8082 stays silent for a function that the module does not hold', () => {
  const setT = `let t: f32 = 1;
export function setT(v: f32) { t = v; }`;

  it('when an uninstantiated generic function reaches both the write and a read', () => {
    bothTake(
      program(`${setT}
export function both<T extends f32>(v: T): f32 { setT(v); return t; }
${entryReads('t')}`),
    );
  });

  it('when a method of an uninstantiated generic class reaches both', () => {
    bothTake(
      program(`${setT}
export class K<T> { both(v: f32): f32 { setT(v); return t; } }
${entryReads('t')}`),
    );
  });

  it('when it reaches the read through another function', () => {
    bothTake(
      program(`${setT}
function getT(): f32 { return t; }
function inner<T extends f32>(v: T): f32 { setT(v); return getT(); }
export function outer<T extends f32>(v: T): f32 { return inner(v); }
${entryReads('t')}`),
    );
  });

  it('but warns when it only reads', () => {
    warnsBoth(
      program(`${setT}
export function peek<T extends f32>(v: T): f32 { return t + v; }
${entryReads('t')}`),
      [message('t', 'setT', 'uniform<f32>')],
      ['t = v'],
    );
  });

  it('when the writer is an uninstantiated generic function', () => {
    bothTake(
      program(`let t: f32 = 1;
export function setT<T extends f32>(v: T) { t = v; }
${entryReads('t')}`),
    );
  });
});

describe('TS8082 counts a read outside the write statement only', () => {
  const read = entryReads('t');

  it('silent for a read in another write statement, warned for the last write', () => {
    warnsBoth(
      program(`let t: f32 = 1;
function g(x: f32, o: array<f32, 1>): f32 { o[0] = x; return x; }
export function f(v: f32): f32 { let o: array<f32, 1> = [0.]; t = v; t = g(t, o); return o[0]; }
${read}`),
      [message('t', 'f', 'uniform<f32>')],
      ['t = g(t, o)'],
    );
  });

  it('silent for compound writes that read each other', () => {
    bothTake(
      program(`let t: f32 = 1;
export function set(v: f32) { t += v; t++; }
${read}`),
    );
  });

  it('warns two plain writes, whose targets are no reads', () => {
    const sentence = message('t', 'set', 'uniform<f32>');
    warnsBoth(
      program(`let t: f32 = 1;
export function set(v: f32) { t = v; t = v * 2.; }
${read}`),
      [sentence, sentence],
      ['t = v', 't = v * 2.'],
    );
  });

  it('warns a write whose only read is in a callee of its own statement', () => {
    warnsBoth(
      program(`let t: f32 = 1;
function wave(): f32 { return t; }
export function f(v: f32) { t = v + wave(); }
${read}`),
      [message('t', 'f', 'uniform<f32>')],
      ['t = v + wave()'],
    );
  });
});

describe('TS8082 names the writer as the author wrote it', () => {
  const header = `let t: f32 = 1;`;
  const read = entryReads('t');

  it.each([
    [
      'forEach',
      'export function setT(a: array<f32, 4>) { a.forEach((x) => { t += x; }); }',
      'setT',
    ],
    [
      'map',
      'export function setT(a: array<f32, 4>) { a.map((x) => { t += x; return x; }); }',
      'setT',
    ],
    [
      'a callback in a static method',
      'export class K { static s(a: array<f32, 4>) { a.forEach((x) => { t += x; }); } }',
      'K.s',
    ],
  ])('for %s', (_, source, writer) => {
    warnsBoth(
      program(`${header}\n${source}\n${read}`),
      [message('t', writer, 'uniform<f32>')],
      ['t += x'],
    );
  });
});

describe('TS8082 in a module with an error', () => {
  it.each([
    ['TS8075', 'export function h(): f32 { let y: f32; return y; }'],
    [
      'TS8074',
      `function take(a: array<f32, 1>, b: array<f32, 1>) { a[0] = b[0]; }
export function h(): f32 { let x: array<f32, 1> = [1.]; take(x, x); return x[0]; }`,
    ],
    [
      'TS8052',
      '@compute([64, 1, 1]) export function cs(@builtin("local_invocation_id") lid: vec3u): void { if (lid.x < u32(4)) { workgroupBarrier(); } }',
    ],
  ])('reports no warning beside %s, in both halves', (code, broken) => {
    const halves = bothHalves(`${issue}${broken}\n`);
    expect(halves.result.diagnostics.map((d) => d.code)).toContain(code);
    expect(halves.result.diagnostics.map((d) => d.code)).not.toContain('TS8082');
    expect(halves.editor.filter((line) => line.includes('TS8082'))).toEqual([]);
    expect(halves.editor).toContain(
      `typeshade ${code}: ${halves.result.diagnostics.find((d) => d.code === code)!.message}`,
    );
  });
});

describe('TS8082 counts a name of an unlowered function only by what it resolves to', () => {
  const base = `let time: f32 = 0;
export function setTime(v: f32) { time = v; }
export function getTime(): f32 { return time; }
${readsTime}`;
  const warning = message('time', 'setTime', 'uniform<f32>');

  it.each([
    [
      'a property of a constrained type parameter',
      'export function fromEvent<T extends { time: f32 }>(e: T) { setTime(e.time); }',
    ],
    [
      'a property of a parameter type',
      'export function apply<T>(s: { time: f32 }, x: T) { setTime(s.time); }',
    ],
    ['a local', 'export function g<T>(x: T) { const time: f32 = 1.; setTime(time); }'],
    ['a property of a literal', 'export function g<T>(x: T) { setTime({ time: 1. }.time); }'],
    [
      'a field of a generic class',
      'export class K<T> { time: f32 = 0.; poke() { setTime(this.time); } }',
    ],
    [
      'a property that shares the name of a method that reads',
      `export function g<T>(p: { x: f32 }, q: T) { setTime(p.x); }
export class Q<T> { x(): f32 { return time; } }`,
    ],
    [
      'an inner function that shadows the variable',
      `export function g<T>(x: T) {
  function time(): f32 { return 1.; }
  setTime(time());
}`,
    ],
  ])('warns beside %s', (_, held) => {
    warnsBoth(program(`${base}\n${held}`), [warning], ['time = v']);
  });

  it.each([
    ['a shorthand property', 'export function g<T>(x: T) { setTime(1.); return { time }; }'],
    [
      'a method on this in a generic class',
      `export class K<T> { read(): f32 { return time; }
  poke(): f32 { setTime(1.); return this.read(); } }`,
    ],
    [
      'a function value',
      `function apply(f: (v: f32) => void) { f(1.); }
export function g<T>(x: T): f32 { apply(setTime); return time; }`,
    ],
    [
      'a method of a receiver that no scope resolves',
      `export class K<T> { bump() { setTime(1.); } }
export function g<T extends { bump(): void }>(o: T): f32 { o.bump(); return time; }`,
    ],
  ])('stays silent beside a read through %s', (_, held) => {
    bothTake(program(`${base}\n${held}`));
  });
});

describe('TS8082 counts a destructuring from a class as a read of its static field', () => {
  it('stays silent when an uninstantiated generic function writes it and takes it', () => {
    bothTake(
      program(`class C {
  static n: f32 = 0;
  static set(v: f32): void { C.n = v; }
}
export function g<T>(x: T): f32 { C.set(1.); const { n } = C; return n; }
${entryReads('C.n')}`),
    );
  });
});

describe('TS8082 counts a read beside a write through a call argument', () => {
  const header = `let a: array<f32, 4> = [0., 0., 0., 0.];
function fill(x: array<f32, 4>): f32 { x[0] = 1.; return 0.; }`;

  it('stays silent when the same statement reads the variable again', () => {
    bothTake(
      program(`${header}
export function f(): f32 { return fill(a) + a[0]; }
${entryReads('a[0]')}`),
    );
  });

  it('warns when the statement holds the argument only', () => {
    warnsBoth(
      program(`${header}
export function f(): f32 { return fill(a); }
${entryReads('a[0]')}`),
      [message('a', 'f', 'storage<array<f32, 4>>')],
      ['fill(a)'],
    );
  });
});

const MAIN = '/p/main.shade.ts';
const LIB = '/p/lib.shade.ts';

function acrossFiles(main: string, lib: string) {
  const files: Record<string, string> = {
    [MAIN]: program(main),
    [LIB]: program(lib),
  };
  const readDocument = (name: string): string | undefined => files[name];
  const service = createTypeshadeLanguageService({ readDocument });
  service.openDocument(MAIN, files[MAIN]!);
  service.openDocument(LIB, files[LIB]!);
  const read = (name: string) => {
    const result = compile(files[name]!, { fileName: name, readDocument });
    return {
      compiler: result.diagnostics.map((d) => [d.fileName, d.code, d.message]),
      editor: service
        .getDiagnostics(name)
        .map((d) => `${d.source} ${String(d.code)}: ${d.message}`),
    };
  };
  return { main: read(MAIN), lib: read(LIB) };
}

const silent = { compiler: [], editor: [] };

const warned = (file: string, sentence: string) => ({
  compiler: [[file, 'TS8082', sentence]],
  editor: [`typeshade TS8082: ${sentence}`],
});

const libOfT = `let t: f32 = 1;
export function setT(v: f32) { t = v; }
export function getT(): f32 { return t; }`;

describe('TS8082 is about the variables and entries of the checked file', () => {
  it('stays silent for a lib file without an entry, although an importer entry reads it', () => {
    const got = acrossFiles(
      `import { getT, setT } from './lib.shade.ts';
export { setT };
${entryReads('getT()')}`,
      libOfT,
    );
    expect(got).toEqual({ main: silent, lib: silent });
  });

  it('warns a lib file with its own entry, although an importer entry calls the writer', () => {
    const got = acrossFiles(
      `import { getT, setT } from './lib.shade.ts';
@fragment export function fs(): vec4 { setT(2.); return vec4(getT()); }`,
      `${libOfT}
@fragment export function lfs(): vec4 { return vec4(t); }`,
    );
    expect(got).toEqual({
      main: silent,
      lib: warned(LIB, message('t', 'setT', 'uniform<f32>', 'a top-level let', 'lfs')),
    });
  });

  it('warns the importing file for its own variable, and not the imported one', () => {
    const got = acrossFiles(
      `import { fill, setT, getT } from './lib.shade.ts';
export { setT };
let a: array<f32, 4> = [0., 0., 0., 0.];
let t: f32 = 0;
export function set() { fill(a); }
export function setOwn(v: f32) { t = v; }
${entryReads('a[0] + t + getT()')}`,
      `${libOfT}
export function fill(x: array<f32, 4>) { x[0] = 1.; }`,
    );
    expect(got.lib).toEqual(silent);
    expect(got.main).toEqual({
      compiler: [
        [MAIN, 'TS8082', message('a', 'set', 'storage<array<f32, 4>>')],
        [MAIN, 'TS8082', message('t', 'setOwn', 'uniform<f32>')],
      ],
      editor: [
        `typeshade TS8082: ${message('a', 'set', 'storage<array<f32, 4>>')}`,
        `typeshade TS8082: ${message('t', 'setOwn', 'uniform<f32>')}`,
      ],
    });
  });

  it('stays silent for a static field of an imported class', () => {
    const got = acrossFiles(
      `import { C } from './lib.shade.ts';
export function bump() { C.bump(); }
${entryReads('C.n')}`,
      `export class C {
  static n: f32 = 0;
  static bump(): void { C.n += 1; }
}`,
    );
    expect(got).toEqual({ main: silent, lib: silent });
  });
});

const counter = `class C {
  static n: f32 = 0;
  static set(v: f32) { C.n = v; }
}`;
const readsStatic = `@fragment export function fs(p: builtin<"position">): vec4 {
  return vec4(C.n, 0., 0., 1.);
}`;

describe('TS8082 counts an inherited static method as the method it copies', () => {
  it.each([
    [
      'the base method is called beside the read',
      'class E extends C { static both(v: f32): f32 { C.set(v); return C.n; } }',
    ],
    [
      'the copy is called beside the read',
      'class E extends C { static both(v: f32): f32 { E.set(v); return E.n; } }',
    ],
    [
      'the subclass is exported',
      'export class E extends C { static both(v: f32): f32 { C.set(v); return C.n; } }',
    ],
  ])('silent when %s', (_, subclass) => {
    bothTake(program(`${counter}\n${subclass}\n${readsStatic}`));
  });

  it('warns once when nothing reads beside either', () => {
    warnsBoth(
      program(`${counter}\nclass E extends C {}\n${readsStatic}`),
      [message('C.n', 'C.set', 'uniform<f32>', 'a static field')],
      ['C.n = v'],
    );
  });
});

describe('TS8082 counts a static read through a receiver it cannot name', () => {
  it.each([
    ['an alias', 'g<T>(x: T): f32 { const K = C; C.set(1.); return K.n; }'],
    ['a typeof parameter', 'g<T>(k: typeof C, x: T): f32 { C.set(1.); return k.n; }'],
    ['a destructuring', 'g<T>(k: typeof C, x: T): f32 { C.set(1.); const { n } = k; return n; }'],
    ['an element access', 'g<T>(x: T): f32 { C.set(1.); return C["n"]; }'],
  ])('silent through %s', (_, body) => {
    bothTake(program(`${counter}\nexport function ${body}\n${readsStatic}`));
  });
});

describe('TS8082 reads a var as a name of its whole function', () => {
  it('warns when the var of a for initializer hides the variable', () => {
    warnsBoth(
      program(`let time: f32 = 0;
export function setTime(v: f32) { time = v; }
export function g<T>(x: T) { for (var time: f32 = 0.; time < 1.; time++) {} setTime(time); }
${readsTime}`),
      [message('time', 'setTime', 'uniform<f32>')],
      ['time = v'],
    );
  });
});

const writesByForm: readonly (readonly [string, string, string, string, string])[] = [
  ['a local arrow', '', 'const w = (x: f32) => { time = x; }; w(v);', 'w', 'time = x'],
  [
    'a captured variable',
    '',
    'let c: f32 = v; const w = () => { c = c + 1; time = c; }; w();',
    'w',
    'time = c',
  ],
  [
    'a closure that a function returns',
    'function make(): (x: f32) => void { return (x: f32) => { time = x; }; }',
    'const f = make(); f(v);',
    'make',
    'time = x',
  ],
  [
    'a held function value',
    'function w(x: f32): void { time = x; }\nfunction none(x: f32): void {}',
    'let f = w; if (v > 3.) { f = none; } f(v);',
    'w',
    'time = x',
  ],
  [
    'a callback',
    'function apply(f: (x: f32) => void, x: f32): void { f(x); }',
    'apply((x) => { time = x; }, v);',
    'hostSet',
    'time = x',
  ],
  [
    'a method',
    'class C { k: f32 = 1; w(x: f32): void { time = x * this.k; } }',
    'const o = new C(); o.w(v);',
    'C.w',
    'time = x * this.k',
  ],
  [
    'an overridden method',
    `class B { k: f32 = 1; w(x: f32): void {} }
class C extends B { w(x: f32): void { time = x; } }`,
    'let o: B = new B(); if (v > 1.) { o = new C(); } o.w(v);',
    'C.w',
    'time = x',
  ],
  [
    'a getter',
    'class C { k: f32 = 1; get g(): f32 { time = this.k; return 1.; } }',
    'const o = new C(); let z = o.g; z = z + v;',
    'C.g',
    'time = this.k',
  ],
  [
    'a setter',
    'class C { k: f32 = 1; set g(x: f32) { time = x; } }',
    'const o = new C(); o.g = v;',
    'C.g',
    'time = x',
  ],
];

describe('TS8082 follows a write through each form of a call', () => {
  const host = (body: string): string => `export function hostSet(v: f32): void { ${body} }`;

  it.each(writesByForm)('silent when an entry writes through %s', (_, declared, body) => {
    bothTake(
      program(`let time: f32 = 0;
${declared}
${host(body)}
@fragment export function fs(p: builtin<"position">): vec4 {
  const v: f32 = p.x;
  ${body}
  return vec4(sin(time), 0., 0., 1.);
}`),
    );
  });

  it.each(writesByForm)(
    'warns when only a host function writes through %s',
    (_, declared, body, writer, written) => {
      warnsBoth(
        program(`let time: f32 = 0;\n${declared}\n${host(body)}\n${readsTime}`),
        [message('time', writer, 'uniform<f32>')],
        [written],
      );
    },
  );
});

describe('TS8082 on the fill of a module array, which a function of the compiler does', () => {
  const array = 'let a: array<f32, 4>;\n';

  it('warns each call and names its function', () => {
    warnsBoth(
      program(`${array}export function clear() { a.fill(0.); }
export function paint(v: f32) { a.fill(v); }
${entryReads('a[1]')}`),
      [
        message('a', 'clear', 'storage<array<f32, 4>>'),
        message('a', 'paint', 'storage<array<f32, 4>>'),
      ],
      ['a.fill(0.)', 'a.fill(v)'],
    );
  });

  it('silent when an entry fills it, or when the host function reads it', () => {
    bothTake(
      program(`${array}export function clear() { a.fill(0.); }
@fragment export function fs(): vec4 { a.fill(1.); return vec4(a[1]); }`),
    );
    bothTake(
      program(`${array}export function paint(v: f32): f32 { a.fill(v); return a[0]; }
${entryReads('a[1]')}`),
    );
  });

  it('names the file that is checked, and not a function of the import', () => {
    const got = acrossFiles(
      `import { twice } from './lib.shade.ts';
${array}export function paint(v: f32) { a.fill(twice(v)); }
${entryReads('a[1]')}`,
      'export function twice(v: f32): f32 { return v * 2.; }',
    );
    expect(got).toEqual({
      main: warned(MAIN, message('a', 'paint', 'storage<array<f32, 4>>')),
      lib: silent,
    });
  });
});

describe('TS8082 counts what the called function reads through its parameter', () => {
  const array = 'let a: array<f32, 4> = [0., 0., 0., 0.];\n';
  const reader = entryReads('a[0]');

  it.each([
    [
      'the function returns it',
      `function fill(x: array<f32, 4>): f32 { x[0] = 5.; return x[0]; }
export function f(): f32 { return fill(a); }`,
    ],
    [
      'the function gives it on',
      `function fill(x: array<f32, 4>): void { x[0] = 5.; }
function first(x: array<f32, 4>): f32 { return x[0]; }
function wrap(x: array<f32, 4>): f32 { fill(x); return first(x); }
export function f(): f32 { return wrap(a); }`,
    ],
    [
      'the statement calls a function that reads the variable',
      `function fill(x: array<f32, 4>): f32 { x[0] = 5.; return 0.; }
function first(): f32 { return a[0]; }
export function f(): f32 { return fill(a) + first(); }`,
    ],
  ])('silent when %s', (_, functions) => {
    bothTake(program(`${array}${functions}\n${reader}`));
  });

  it('silent when a method returns the field that it writes', () => {
    bothTake(
      program(`class P { x: f32 = 1.; inc(): f32 { this.x += 4.; return this.x; } }
let p: P;
export function f(): f32 { return p.inc(); }
${entryReads('p.x')}`),
    );
  });

  it('warns when the function reads its parameter in the write statement only', () => {
    warnsBoth(
      program(`${array}function add(x: array<f32, 4>): void { x[0] += 5.; }
export function f(): void { add(a); }
${reader}`),
      [message('a', 'f', 'storage<array<f32, 4>>')],
      ['add(a)'],
    );
  });
});

describe('TS8082 reads an unlowered function wherever it is written', () => {
  const setter = `let time: f32 = 0;
export function setTime(v: f32) { time = v; }`;

  it.each([
    [
      'a generic function of a namespace',
      'export namespace N { export function both<T>(x: T): f32 { setTime(1.); return time; } }',
    ],
    [
      'a method of a generic class of a namespace',
      'export namespace N { export class G<T> { both(x: T): f32 { setTime(1.); return time; } } }',
    ],
    [
      'a field value of a class with no constructor',
      `class B0 { x: f32 = time; }
export function both<T>(x: T): f32 { setTime(1.); return new B0().x; }`,
    ],
  ])('silent through %s', (_, declared) => {
    bothTake(program(`${setter}\n${declared}\n${readsTime}`));
  });
});

describe('TS8082 writes a name as the author did', () => {
  it('names an entry of a namespace without the name of the emit', () => {
    warnsBoth(
      program(`let time: f32 = 0;
export function setTime(v: f32) { time = v; }
export namespace N { ${readsTime} }`),
      [message('time', 'setTime', 'uniform<f32>')],
      ['time = v'],
    );
  });

  it('names the writer in a file that begins with a byte order mark', () => {
    const halves = bothHalves(`\uFEFF${issue}`);
    const sentence = message('time', 'setTime', 'uniform<f32>');
    expect(halves.result.diagnostics.map((d) => d.message)).toEqual([sentence]);
    expect(halves.editor).toEqual([`typeshade TS8082: ${sentence}`]);
  });

  it.each(['eval', 'arguments'])('suggests no declaration named %s', (name) => {
    const halves = bothHalves(
      program(`class C { static ${name}: f32 = 0; static put() { C.${name} = 1.; } }
${entryReads(`C.${name}`)}`),
    );
    const sentence = message(`C.${name}`, 'C.put', undefined, 'a static field');
    expect(halves.result.diagnostics.map((d) => d.message)).toEqual([sentence]);
    expect(halves.editor).toEqual([`typeshade TS8082: ${sentence}`]);
  });
});

describe('TS8082 counts no read where a function is only given the variable to write', () => {
  const array = `let a: array<f32, 4> = [0., 0., 0., 0.];
function fill(x: array<f32, 4>): void { x[0] = 5.; }
function next(x: array<f32, 4>): void { x[1] = 6.; }`;
  const lost = message('a', 'f', 'storage<array<f32, 4>>');

  it.each([
    ['a function that writes and gives it on', 'x[1] = 1.; fill(x);'],
    ['a function that gives it on twice', 'fill(x); next(x);'],
    ['a function that fills and writes', 'x.fill(0.); x[0] = 1.;'],
  ])('warns for %s', (_, body) => {
    warnsBoth(
      program(`${array}
function wrap(x: array<f32, 4>): void { ${body} }
export function f(): void { wrap(a); }
${entryReads('a[0]')}`),
      [lost],
      ['wrap(a)'],
    );
  });

  it('warns each of two calls that only write, and only the last when it reads the first', () => {
    warnsBoth(
      program(`${array}\nexport function f(): void { fill(a); next(a); }\n${entryReads('a[0]')}`),
      [lost, lost],
      ['fill(a)', 'next(a)'],
    );
    warnsBoth(
      program(`${array}
function twice(x: array<f32, 4>): void { x[0] = x[0] * 2.; }
function through(x: array<f32, 4>): void { twice(x); }
export function f(): void { fill(a); through(a); }
${entryReads('a[0]')}`),
      [lost],
      ['through(a)'],
    );
  });

  it('warns a method that calls methods which only write', () => {
    warnsBoth(
      program(`class P {
  x: f32 = 1.;
  y: f32 = 2.;
  sx(): void { this.x = 4.; }
  sy(): void { this.y = 4.; }
  reset(): void { this.sx(); this.sy(); }
}
let p: P;
export function f(): void { p.reset(); }
${entryReads('p.x')}`),
      [message('p', 'f', 'uniform<P>')],
      ['p.reset()'],
    );
  });
});

describe('TS8082 counts an unlowered function only where a host can run it', () => {
  const setter = `let time: f32 = 0;
export function setTime(v: f32) { time = v; }`;

  it.each([
    [
      'reads a static of a class whose field value reads the variable',
      `class B0 { static K: f32 = 1.; x: f32 = time; }
export function g<U>(x: U): f32 { setTime(1.); return B0.K; }
${readsTime}`,
    ],
    [
      'stands in an entry that never calls it',
      `@fragment export function fs(p: builtin<"position">): vec4 {
  function g<U>(x: U): f32 { setTime(1.); return time; }
  return vec4(sin(time), 0., 0., 1.);
}`,
    ],
  ])('warns when it %s', (_, rest) => {
    warnsBoth(
      program(`${setter}\n${rest}`),
      [message('time', 'setTime', 'uniform<f32>')],
      ['time = v'],
    );
  });
});

describe('TS8082 counts no read where a function never uses the object it is given (#3100)', () => {
  const reader = entryReads('a[0]');
  const array = 'let a: array<f32, 4>;';
  const host = 'export function f(v: f32): f32 { a[0] = v; return n(a); }';

  it('warns a method that calls a method which reads nothing of its object', () => {
    warnsBoth(
      program(`class P {
  x: f32 = 1.;
  k(): f32 { return 2.; }
  reset(v: f32): void { this.x = v; const q = this.k(); }
}
let p: P;
export function g(v: f32): void { p.reset(v); }
${entryReads('p.x')}`),
      [message('p', 'g', 'uniform<P>')],
      ['p.reset(v)'],
    );
  });

  it.each([
    ['ignores its array', 'function n(x: array<f32, 4>): f32 { return 2.; }'],
    ['takes the length only', 'function n(x: array<f32, 4>): f32 { return f32(x.length); }'],
    [
      'gives it to a function that ignores it',
      'function m(x: array<f32, 4>): f32 { return 1.; }\nfunction n(x: array<f32, 4>): f32 { return m(x); }',
    ],
  ])('warns when the called function %s', (_, declared) => {
    warnsBoth(
      program(`${array}\n${declared}\n${host}\n${reader}`),
      [message('a', 'f', 'storage<array<f32, 4>>')],
      ['a[0] = v'],
    );
  });

  it.each([
    [
      'gives it to a function that reads it',
      'function m(x: array<f32, 4>): f32 { return x[0]; }\nfunction n(x: array<f32, 4>): f32 { return m(x); }',
    ],
    [
      'gives it to a function that a later line declares',
      'function n(x: array<f32, 4>): f32 { return m(x); }\nfunction m(x: array<f32, 4>): f32 { return x[0]; }',
    ],
    [
      'reads it through a second name',
      'function n(x: array<f32, 4>): f32 { const y = x; return y[0]; }',
    ],
    [
      'reads it in a closure',
      'function n(x: array<f32, 4>): f32 { const y = () => x[0]; return y(); }',
    ],
  ])('silent when the called function %s', (_, declared) => {
    bothTake(program(`${array}\n${declared}\n${host}\n${reader}`));
  });

  it('silent when an entry only gives the variable to a function that ignores it', () => {
    bothTake(
      program(`${array}
function n(x: array<f32, 4>): f32 { return 2.; }
export function f(v: f32): void { a[0] = v; }
${entryReads('n(a)')}`),
    );
  });
});

describe('TS8082 follows what an unlowered function makes, calls and leaves out (#3100)', () => {
  const setter = `let time: f32 = 0;
export function setTime(v: f32) { time = v; }`;
  const after = (read: string): string =>
    `export function g<U>(x: U): f32 { setTime(1.); return ${read}; }`;
  const base = 'class B0 { x: f32 = time; }';

  it.each([
    ['a field value of a base class', `${base}\nclass B1 extends B0 {}`, 'new B1().x'],
    [
      'a field value two classes up',
      `${base}\nclass B1 extends B0 {}\nclass B2 extends B1 {}`,
      'new B2().x',
    ],
    [
      'a field value of a generic base class',
      'class B0<T> { x: f32 = time; }\nclass B1 extends B0<f32> {}',
      'new B1().x',
    ],
    [
      'a constructor of a base class',
      'class B0 { x: f32; constructor() { this.x = time; } }\nclass B1 extends B0 {}',
      'new B1().x',
    ],
    ['a class of a namespace', `namespace N { export ${base} }`, 'new N.B0().x'],
    [
      'a function of a namespace',
      'namespace N { export function r(): f32 { return time; } }',
      'N.r()',
    ],
    [
      'a function of a nested namespace',
      'namespace N.M { export function r(): f32 { return time; } }',
      'N.M.r()',
    ],
    ['a default value of a parameter', 'function r(y: f32 = time): f32 { return y; }', 'r()'],
    [
      'a method of an object that a constant holds',
      'const o = { r(): f32 { return time; } };',
      'o.r()',
    ],
  ])('silent through %s', (_, declared, read) => {
    bothTake(program(`${setter}\n${declared}\n${after(read)}\n${readsTime}`));
  });

  it('silent through a function of another block of the same namespace', () => {
    bothTake(
      program(`${setter}
namespace N { export function r(): f32 { return time; } }
namespace N { ${after('r()')} }
${readsTime}`),
    );
  });

  it('warns beside a property that shares the name of a function of a namespace', () => {
    warnsBoth(
      program(`${setter}
namespace N { export function r(): f32 { return time; } }
export function g<U>(x: U, p: { r: f32 }): f32 { setTime(1.); return p.r; }
${readsTime}`),
      [message('time', 'setTime', 'uniform<f32>')],
      ['time = v'],
    );
  });
});

const general = 'declare it as a uniform or storage binding and give it at the call.';
const isGeneral = (sentence: string): boolean => sentence.endsWith(general);

const suggestedIn = (sentences: readonly string[]): string[] =>
  sentences.flatMap((s) => /declare const (.*), and give it at the call\.$/.exec(s)?.[1] ?? []);

const lostIn = (source: string, options = {}): string[] => {
  const halves = bothHalves(source, options);
  const sentences = halves.result.diagnostics.map((d) => d.message);
  expect(halves.result.diagnostics.map((d) => d.code)).toEqual(sentences.map(() => 'TS8082'));
  expect(halves.editor).toEqual(sentences.map((m) => `typeshade TS8082: ${m}`));
  return sentences;
};

const written = (holder: string, field: string): string =>
  `class ${holder} { static ${field}: f32 = 0; static put(v: f32): void { ${holder}.${field} = v; } }`;

describe('TS8082 suggests a name that nothing else holds (#2507)', () => {
  const beside = (declared: string, reads: string, field = 'out'): string =>
    program(`${declared}\n${written('K', field)}\n${entryReads(`K.${field} + ${reads}`)}`);

  it.each([
    ['a binding', beside('declare const out: uniform<f32>;', 'out')],
    ['a constant', beside('const out = 1.;', 'out')],
    ['a function', beside('function out(): f32 { return 1.; }', 'out()')],
    ['a type', beside('interface out { a: f32 }', '1.')],
    ['a local', beside('function g(): f32 { const out = 1.; return out; }', 'g()')],
    [
      'a destructured local',
      beside(
        'interface S { n: f32 }\nfunction g(): f32 { const s: S = { n: 1. }; const { n: out } = s; return out; }',
        'g()',
      ),
    ],
    ['a parameter', beside('function g(out: f32): f32 { return out; }', 'g(1.)')],
    ['a function of the language', beside('', 'sin(1.)', 'sin')],
    ['a constant of the language', beside('', '1.', 'TAU')],
    ['the emitted name of a constant', beside('class Q { static w: f32 = 2.; }', 'Q.w', 'Q_w')],
  ])('suggests none when the name of the field is the name of %s', (_, source) => {
    expect(lostIn(source).map(isGeneral)).toEqual([true]);
  });

  it('keeps the name of the field when only a member has the same name', () => {
    const source = beside(
      'interface S { out: f32 }\nfunction g(): f32 { const s: S = { out: 1. }; return s.out; }',
      'g()',
    );
    expect(suggestedIn(lostIn(source))).toEqual(['out: uniform<f32>']);
  });

  it('gives one name to one field only, at each write of it', () => {
    const source =
      program(`class A { static n: f32 = 0; static a(): void { A.n = 1.; } static b(): void { A.n = 2.; } }
${written('B', 'n')}
${entryReads('A.n + B.n')}`);
    const sentences = lostIn(source);
    expect(suggestedIn(sentences)).toEqual(['n: uniform<f32>', 'n: uniform<f32>']);
    expect(sentences.map(isGeneral)).toEqual([false, false, true]);
    expect(lostIn(`${source}declare const n: uniform<f32>;\n`).every(isGeneral)).toBe(true);
  });

  it('suggests no name that the ambient library declares, in a file with no export', () => {
    const declared = [
      ...SHADE_DTS.matchAll(
        /^\s*(?:export )?(?:declare )?(?:function|const|class|let|var|namespace) ([\w$]+)/gm,
      ),
    ].map((m) => m[1]!);
    const names = [...new Set([...declared, 'undefined', 'globalThis', 'speed'])];
    expect(names.length).toBeGreaterThan(200);
    const source = program(`class K {
${names.map((n) => `static ${n}: f32 = 0;`).join('\n')}
static put(v: f32): void { ${names.map((n) => `K.${n} = v;`).join(' ')} }
}
@fragment function fs(): vec4 { return vec4(${names.map((n) => `K.${n}`).join(' + ')}); }`);
    const offered = suggestedIn(lostIn(source));
    expect(offered).toEqual(['speed: uniform<f32>']);
  });

  it('suggests a text that both halves take beside the program as it is', () => {
    const source = program(`interface S { a: f32; b: vec3 }
class A { static n: f32 = 0; static s: S = { a: 0., b: vec3(0.) }; static on: bool = false;
  static list: array<f32, 2> = [0., 0.];
  static put(): void { A.n = 1.; A.s.a = 1.; A.on = true; A.list[0] = 1.; } }
${written('B', 'n')}
${entryReads('A.n + A.s.a + A.list[0] + B.n + select(0., 1., A.on)')}`);
    const offered = suggestedIn(lostIn(source));
    expect(offered).toEqual([
      'n: uniform<f32>',
      's: uniform<S>',
      'on: uniform<u32>',
      'list: storage<array<f32, 2>>',
    ]);
    const pasted = `${source}${offered.map((o) => `declare const ${o};`).join('\n')}\n`;
    expect(lostIn(pasted).every(isGeneral)).toBe(true);
  });
});

describe('TS8082 suggests a type as the checked file names it (#2507)', () => {
  const lib = 'export interface S { a: f32 }\nexport const zero: S = { a: 0. };';
  const reads = `export function set(): void { v.a = 1.; }\n${entryReads('v.a')}`;
  const inMain = (main: string) => acrossFiles(main, lib).main.compiler.map((d) => d[2]!);

  it.each([
    ['an import', `import { S } from './lib.shade.ts';`, 'S'],
    ['an import under another name', `import { S as T } from './lib.shade.ts';`, 'T'],
    ['an import of the whole file', `import * as L from './lib.shade.ts';`, 'L.S'],
  ])('through %s', (_, imported, type) => {
    expect(suggestedIn(inMain(`${imported}\nlet v: ${type} = { a: 0. };\n${reads}`))).toEqual([
      `v: uniform<${type}>`,
    ]);
    const pasted = `${imported}\ndeclare const v: uniform<${type}>;\n${entryReads('v.a')}`;
    expect(acrossFiles(pasted, lib).main).toEqual(silent);
  });

  it('and suggests none when the file has no name for it', () => {
    const got = inMain(`import { zero } from './lib.shade.ts';\nlet v = zero;\n${reads}`);
    expect(got.map(isGeneral)).toEqual([true]);
  });

  it('and suggests no name that an imported file gives a binding', () => {
    const got = acrossFiles(
      `import { h } from './lib.shade.ts';\n${written('K', 'out')}\n${entryReads('K.out + h()')}`,
      'declare const out: uniform<f32>;\nexport function h(): f32 { return out; }',
    );
    expect(got.main.compiler.map((d) => isGeneral(d[2]!))).toEqual([true]);
  });
});

describe('TS8082 follows a member that the source of an unlowered function does not settle (#3100)', () => {
  const setter = `let time: f32 = 0;
export function setTime(v: f32) { time = v; }`;
  const after = (read: string): string =>
    `export function g<U>(x: U, v: f32): f32 { setTime(v); ${read} }`;
  const reading = 'r(): f32 { return time; }';
  const ctor = 'type Ctor = new (...a: any[]) => object;';
  const mixin = `${ctor}
function M<T extends Ctor>(b: T) { return class extends b { static ${reading} }; }`;

  it.each([
    [
      'a method of a class of a namespace',
      `namespace N { export class C { ${reading} } }`,
      'return new N.C().r();',
    ],
    [
      'a getter of a class of a namespace',
      `namespace N { export class C { get ${reading} } }`,
      'return new N.C().r;',
    ],
    [
      'a destructured function of a namespace',
      `namespace N { export function ${reading} }`,
      'const { r } = N; return r();',
    ],
    [
      'a static method that a mixin adds',
      `${mixin}\nclass A { z: f32 = 0.; }\nclass B extends M(A) {}`,
      'return B.r();',
    ],
    [
      'a method that the class of a mixin gets from its base',
      `type Getter = new (...a: any[]) => { r(): f32 };
function M<T extends Getter>(b: T) { return class extends b { q(): f32 { return this.r(); } }; }
class A { ${reading} }
class D extends M(A) {}`,
      'return new D().q();',
    ],
    [
      'an override that a parameter of the base type calls',
      `class A { r(): f32 { return 0.; } }
class B extends A { ${reading} }
function q(o: A): f32 { return o.r(); }`,
      'return q(new B());',
    ],
    [
      'a method given as a value',
      `function q(f: () => f32): f32 { return f(); }\nclass C { ${reading} }`,
      'const c = new C(); return q(c.r);',
    ],
  ])('silent through %s', (_, declared, read) => {
    bothTake(program(`${setter}\n${declared}\n${after(read)}\n${readsTime}`));
  });

  it('silent through an override that a base class of an imported file calls', () => {
    const got = acrossFiles(
      `import { Base } from './lib.shade.ts';
${setter}
class D extends Base { get(): f32 { return time; } }
${after('return new D().q();')}
${readsTime}`,
      'export abstract class Base { abstract get(): f32; q(): f32 { return this.get(); } }',
    );
    expect(got.main).toEqual(silent);
  });

  it.each([
    ['a function that only writes a static field', 'C.set(v); C.set(2.); return 1.;'],
    ['its own writes only', 'C.set(v); C.n = 2.; C.n += 1.; C.n++; return 1.;'],
  ])('warns beside an unlowered function that holds %s', (_, body) => {
    warnsBoth(
      program(`class C { static n: f32 = 0; static set(v: f32): void { C.n = v; } }
export function g<U>(x: U, v: f32): f32 { ${body} }
${entryReads('C.n')}`),
      [message('C.n', 'C.set', 'uniform<f32>', 'a static field')],
      ['C.n = v'],
    );
  });

  it('warns beside many unlowered functions that share a chain of constants', () => {
    const links = Array.from({ length: 200 }, (_, i) => `const c${i + 1} = c${i} + 1.;`);
    const many = Array.from(
      { length: 60 },
      (_, i) => `export function g${i}<U>(x: U): f32 { return c200; }`,
    );
    const source = program(
      `${setter}\nconst c0 = 1.;\n${links.join('\n')}\n${many.join('\n')}\n${readsTime}`,
    );
    expect(lostIn(source)).toEqual([message('time', 'setTime', 'uniform<f32>')]);
  });
});

describe('TS8082 writes the type of a program of two files from the declaration (#2507)', () => {
  const lib = `export interface S { a: f32 }
export const zero: S = { a: 0. };
export class C { a: f32 = 1.; }`;
  const reads = (at: string): string =>
    `export function set(): void { ${at}.a = 1.; }\n${entryReads(`${at}.a`)}`;

  it.each([
    [
      'a type that shares its name with one of the file',
      `import { C as D } from './lib.shade.ts';\nclass C { a: f32 = 3.; z: f32 = 1.; }`,
      'D',
    ],
    [
      'a type argument under another name',
      `import { S as T } from './lib.shade.ts';
class B<X> { a: f32 = 1.; x: X; constructor(x: X) { this.x = x; } }`,
      'B<T>',
    ],
  ])('for %s', (_, declared, type) => {
    const got = acrossFiles(`${declared}\nlet v: ${type};\n${reads('v')}`, lib);
    expect(suggestedIn(got.main.compiler.map((d) => d[2]!))).toEqual([`v: uniform<${type}>`]);
    const pasted = `${declared}\ndeclare const v: uniform<${type}>;\n${entryReads('v.a')}`;
    expect(acrossFiles(pasted, lib).main).toEqual(silent);
  });

  it('for a static field', () => {
    const got = acrossFiles(
      `import { S } from './lib.shade.ts';
class K { static v: S = { a: 0. }; static w: array<S, 2>; static put(): void { K.v.a = 1.; K.w[0].a = 1.; } }
${entryReads('K.v.a + K.w[0].a')}`,
      lib,
    );
    expect(suggestedIn(got.main.compiler.map((d) => d[2]!))).toEqual([
      'v: uniform<S>',
      'w: storage<array<S, 2>>',
    ]);
  });
});

describe('TS8082 warns a writer that an unlowered function calls and does not observe', () => {
  const calls = 'export function g<U>(x: U): U { put(1.); put(2.); return x; }';

  it.each([
    ['reads the variable in its write', 'let t: f32 = 0.;', 't = t * 0.9 + v', 't', 'f32', 't'],
    [
      'calls a method',
      `class P { x: vec3; kick(v: f32): void { this.x += vec3(v); } }\nlet t: P;`,
      't.kick(v)',
      't',
      'P',
      't.x.x',
    ],
    [
      'calls a function that only writes',
      'let t: array<f32, 4>;\nfunction fill(x: array<f32, 4>, v: f32): void { x[0] = v; }',
      'fill(t, v)',
      't',
      'array<f32, 4>',
      't[0]',
    ],
    ['fills an array', 'let t: array<f32, 4>;', 't.fill(v)', 't', 'array<f32, 4>', 't[0]'],
  ])('when it %s', (_, declared, write, variable, type, read) => {
    const space = type.startsWith('array') ? 'storage' : 'uniform';
    warnsBoth(
      program(
        `${declared}\nexport function put(v: f32): void { ${write}; }\n${calls}\n${entryReads(read)}`,
      ),
      [message(variable, 'put', `${space}<${type}>`)],
      [write],
    );
  });
});

it('TS8082 suggests no type of a program of two files that holds a comment', () => {
  const got = acrossFiles(
    `import { S } from './lib.shade.ts';
let v: array<S, // two
  2>;
export function set(): void { v[0].a = 1.; }
${entryReads('v[0].a')}`,
    'export interface S { a: f32 }',
  );
  expect(got.main.compiler.map((d) => isGeneral(d[2]!))).toEqual([true]);
});

describe('TS8082 stays beside an unlowered function that reads another variable', () => {
  const setter = `let time: f32 = 0;
export function setTime(v: f32) { time = v; }
class K { r(): f32 { return time; } }`;
  const calls = (read: string): string =>
    `export function g<U>(x: U): f32 { setTime(1.); return ${read}; }`;

  it.each([
    [
      'through a function of a namespace that shares its name with a method',
      'namespace N { export function r(): f32 { return 1.; } }',
      'N.r()',
    ],
    [
      'through a method of a constant object that shares its name with one of a class',
      'const o = { r(): f32 { return 1.; } };',
      'o.r()',
    ],
    [
      'through a function that settles its own calls',
      `class Q { r(): f32 { return 1.; } }
function q(v: f32): f32 { return new Q().r() * v; }`,
      'q(1.)',
    ],
    [
      'through a function whose default value it does not take',
      'function d(y: f32 = time): f32 { return y; }',
      'd(2.)',
    ],
    [
      'through a function whose default value a number takes the place of',
      `function d(y: f32 = time): f32 { return y; }
function q<V>(z: V, k: f32): f32 { const m: f32 = k; return d(k) + d(m); }`,
      'q(x, 2.)',
    ],
    [
      'through a field of a class that a mixin makes, beside a static method that reads',
      `type Ctor = new (...a: any[]) => object;
function M<T extends Ctor>(b: T) { return class extends b { y: f32 = 1.; static s(): f32 { return time; } }; }
class A { z: f32 = 0.; }
class B extends M(A) {}`,
      'new B().z',
    ],
  ])('warns %s', (_, declared, read) => {
    warnsBoth(
      program(`${setter}\n${declared}\n${calls(read)}\n${readsTime}`),
      [message('time', 'setTime', 'uniform<f32>')],
      ['time = v'],
    );
  });

  it('warns when it gives the variable to a function that only writes it', () => {
    warnsBoth(
      program(`let a: array<f32, 4>;
function fill(x: array<f32, 4>, v: f32): void { x[0] = v; }
export function set(v: f32): void { a[1] = v; }
export function g<U>(x: U): void { set(1.); fill(a, 2.); }
${entryReads('a[1]')}`),
      [message('a', 'set', 'storage<array<f32, 4>>')],
      ['a[1] = v'],
    );
  });

  it('silent when it leaves out a default value, or gives one that can be undefined', () => {
    const declared = 'function d(y: f32 = time): f32 { return y; }';
    bothTake(program(`${setter}\n${declared}\n${calls('d()')}\n${readsTime}`));
    bothTake(program(`${setter}\n${declared}\n${calls('d(undefined)')}\n${readsTime}`));
    bothTake(
      program(`${setter}
${declared}
export function g<U>(x: U, k?: f32): f32 { setTime(1.); return d(k); }
${readsTime}`),
    );
  });
});

describe('TS8082 stays silent where a called function gives back what reads the variable (#3100)', () => {
  const setter = `let time: f32 = 0;
export function setTime(v: f32) { time = v; }`;
  const rd = 'function rd(): f32 { return time; }';
  const g = (body: string): string =>
    `export function g<U>(x: U, v: f32): f32 { setTime(v); ${body} }`;

  it.each([
    [
      'a named function',
      `${rd}\nfunction mk(): () => f32 { return rd; }\n${g('const f = mk(); return f();')}`,
    ],
    [
      'an object that holds one',
      `interface H { f: () => f32 }\n${rd}\nfunction mk(): H { return { f: rd }; }\n${g('return mk().f();')}`,
    ],
    ['a closure', `function mk(): () => f32 { return () => time; }\n${g('return mk()();')}`],
    [
      'a closure of a static method',
      `class C { static mk(): () => f32 { return () => time; } }\n${g('return C.mk()();')}`,
    ],
    [
      'an override of a class whose name begins as a vector type does',
      `class vector { r(): f32 { return 0.; } }
class velocity extends vector { r(): f32 { return time; } }
function q(o: vector): f32 { return o.r(); }
${g('return q(new velocity());')}`,
    ],
    [
      'a function of another block of its namespace, beside one of the file',
      `function r(): f32 { return 1.; }
namespace N { export function r(): f32 { return time; } }
namespace N { export function s<U>(x: U): f32 { return r(); } }
${g('return N.s(x);')}`,
    ],
  ])('as %s', (_, declared) => {
    bothTake(program(`${setter}\n${declared}\n${readsTime}`));
  });

  it('when a default value of the unlowered function itself writes', () => {
    bothTake(
      program(`let time: f32 = 0;
function put(q: f32): f32 { time = q; return 0.; }
export function g<U>(x: U, y: f32 = put(5.)): f32 { return time; }
${readsTime}`),
    );
  });

  it('when another block of the namespace names a function that reads the array', () => {
    bothTake(
      program(`let a: array<f32, 4>;
export function put(v: f32): void { a[0] = v; }
function n(x: array<f32, 4>): f32 { return 1.; }
namespace N { export function n(x: array<f32, 4>): f32 { return x[0]; } }
namespace N { export function s<U>(x: U): f32 { return n(a); } }
export function g<U>(x: U, v: f32): f32 { put(v); return N.s(x); }
${entryReads('a[0]')}`),
    );
  });
});

describe('TS8082 counts an argument of a host function as a read (change 0209)', () => {
  const type = { kind: 'array', elem: { kind: 'scalar', scalar: 'f32' }, size: 2 } as const;

  it('in the IR, where the call has no declaration', () => {
    const fn: FuncDecl = {
      name: 'f',
      params: [],
      ret: voidT,
      body: [
        {
          s: 'call',
          expr: {
            op: 'call',
            type: voidT,
            fn: 'host',
            host: true,
            args: [{ op: 'varref', type, name: 'a' }],
          },
        },
      ],
    };
    const uses = usesOf([fn], new Set(['a'])).get(fn)!;
    expect(uses.writes).toEqual([]);
    expect(uses.steps.map((s) => [...s.reads])).toEqual([['a']]);
  });

  it('in the source of a function that nothing instantiates', () => {
    const sourceFile = parseSourceFile(
      'a.shade.ts',
      program(`declare function host(x: array<f32, 2>): f32;
let a: array<f32, 2>;
export function g<U>(x: U): f32 { return host(a); }`),
    );
    const found = referencesOfUnlowered(sourceFile, sourceFile.statements, {
      holds: () => false,
      answers: () => false,
      ignoresArgument: () => false,
    }).map(({ read }) => [...read].map((n) => n.getText(sourceFile)));
    expect(found).toEqual([
      [],
      ['declare function host(x: array<f32, 2>): f32;', 'a: array<f32, 2>'],
    ]);
  });
});

describe('TS8082 resolves a name of a namespace as TypeScript does (#3100)', () => {
  const setter = `let time: f32 = 0;
export function setTime(v: f32) { time = v; }`;
  const g = (read: string): string =>
    `export function g<U>(x: U, v: f32): f32 { setTime(v); return ${read}; }`;
  const file = 'function r(): f32 { return time; }';
  const one = 'export function r(): f32 { return 1.; }';
  const calls = 'export function s<U>(x: U): f32 { return r(); }';

  it.each([
    [
      'a member that another block does not export',
      `namespace N { const time = 1.; }
namespace N { export function s<U>(x: U): f32 { return time; } }
${g('N.s(x)')}`,
    ],
    [
      'a namespace of the same last name in another one',
      `${file}
namespace P { export namespace M { ${one} } }
namespace Q { export namespace M { ${calls} } }
${g('Q.M.s(x)')}`,
    ],
    [
      'a dotted namespace of the same last name',
      `${file}\nnamespace P.M { ${one} }\nnamespace Q.M { ${calls} }\n${g('Q.M.s(x)')}`,
    ],
    [
      'the outer namespace of a dotted one',
      `function r(): f32 { return 1.; }
namespace A { export ${file} }
namespace A.B { ${calls} }
${g('A.B.s(x)')}`,
    ],
  ])('silent beside %s', (_, declared) => {
    bothTake(program(`${setter}\n${declared}\n${readsTime}`));
  });
});

describe('TS8082 counts a method of an object literal as a function (#3100)', () => {
  it.each([
    [
      'given back by a function',
      `export function setTime(v: f32) { time = v; }
interface P { r(): f32 }
function mk(): P { return { r(): f32 { return time; } }; }
export function g<U>(x: U, v: f32): f32 { setTime(v); return mk().r(); }`,
    ],
    [
      'that writes',
      `const o = { set(v: f32): void { time = v; } };
export function g<U>(x: U, v: f32): f32 { o.set(v); return time; }`,
    ],
  ])('silent for one %s', (_, declared) => {
    bothTake(program(`let time: f32 = 0;\n${declared}\n${readsTime}`));
  });
});

describe('TS8082 reads the types of a called function from the IR (#3100)', () => {
  const setter = `let time: f32 = 0;
export function setTime(v: f32) { time = v; }
class K { r(): f32 { return time; } }
class Q { r(): f32 { return 1.; } }`;
  const rest = `export function g<U>(x: U): f32 { setTime(1.); return q(1.); }
${readsTime}`;

  it.each([
    ['leaves out its result type', 'function q(v: f32) { return 2. * new Q().r() * v; }'],
    ['is an arrow with no result type', 'const q = (v: f32) => new Q().r() * v;'],
    [
      'names its types by an alias',
      'type Meters = f32;\nfunction q(v: Meters): Meters { return new Q().r() * v; }',
    ],
    [
      'holds a comment in its type',
      'function q(v: f32 /* a-b */): f32 /* c-d */ { return new Q().r() * v; }',
    ],
  ])('warns when it %s', (_, declared) => {
    warnsBoth(
      program(`${setter}\n${declared}\n${rest}`),
      [message('time', 'setTime', 'uniform<f32>')],
      ['time = v'],
    );
  });

  it('silent for a class whose name is one of a value type', () => {
    bothTake(
      program(`${setter}
class mat2i { r(): f32 { return 0.; } }
class turn extends mat2i { r(): f32 { return time; } }
function q(o: mat2i): f32 { return o.r(); }
export function g<U>(x: U): f32 { setTime(1.); return q(new turn()); }
${readsTime}`),
    );
  });

  it('warns beside a closure that nothing calls', () => {
    warnsBoth(
      program(`${setter}
function mk(): () => f32 { const u = () => time; return () => 1.; }
export function g<U>(x: U): f32 { setTime(1.); return mk()(); }
${readsTime}`),
      [message('time', 'setTime', 'uniform<f32>')],
      ['time = v'],
    );
  });
});

describe('TS8082 counts only the member that an unlowered function uses (#3100)', () => {
  const setter = `let time: f32 = 0;
export function setTime(v: f32) { time = v; }`;
  const g = (read: string): string =>
    `export function g<U>(x: U): f32 { setTime(1.); return ${read}; }`;
  const reads = 'r(): f32 { return time; }';
  const other = 'r(): f32 { return 1.; }';

  it.each([
    [
      'another method of a constant object',
      `const o = { ${reads}, s(): f32 { return 1.; } };`,
      'o.s()',
    ],
    [
      'another method of a returned object',
      `interface O { r(): f32; s(): f32 }\nfunction mk(): O { return { ${reads}, s(): f32 { return 1.; } }; }`,
      'mk().s()',
    ],
    [
      'a method of that name of another class',
      `class A { ${reads} }\nclass B { ${other} }`,
      'new B().r()',
    ],
  ])('warns beside %s', (_, declared, read) => {
    warnsBoth(
      program(`${setter}\n${declared}\n${g(read)}\n${readsTime}`),
      [message('time', 'setTime', 'uniform<f32>')],
      ['time = v'],
    );
  });

  it.each([
    [
      'a constant object of a namespace, beside a function of that name',
      `namespace N { export function ${other} export const o = { ${reads} }; }`,
      'N.o.r()',
    ],
    [
      'a method that calls another one through this',
      `const o = { ${reads}, s(): f32 { return this.r(); } };`,
      'o.s()',
    ],
    [
      'an arrow of a returned object',
      `interface O { r: () => f32 }\nfunction mk(): O { return { r: () => time }; }`,
      'mk().r()',
    ],
  ])('silent through %s', (_, declared, read) => {
    bothTake(program(`${setter}\n${declared}\n${g(read)}\n${readsTime}`));
  });

  it('silent when an assignment to an accessor of a constant object writes', () => {
    bothTake(
      program(`let time: f32 = 0;
const o = { get t(): f32 { return time; }, set t(v: f32) { time = v; } };
export function g<U>(x: U, v: f32): f32 { o.t = v; return time; }
${readsTime}`),
    );
  });
});

describe('TS8082 stays silent for a function that an object literal holds (#3100)', () => {
  const setter = `let time: f32 = 0;
export function setTime(v: f32) { time = v; }`;
  const g = (body: string): string =>
    `export function g<U>(x: U, v: f32): f32 { setTime(v); ${body} }`;
  const types = 'interface M { r: () => f32 }\ninterface S { m: M }';

  it.each([
    [
      'which another method calls through this, inside a class',
      `class C {
  static r(): f32 { return 1.; }
  static m<V>(q: V): f32 {
    const o = { r(): f32 { return time; }, s(): f32 { return this.r(); } };
    return o.s();
  }
}
${g('return C.m(x);')}`,
    ],
    [
      'which a parameter of a written type gives as a value',
      `function u<V>(z: V, p: { r: () => f32 }): f32 { const f = p.r; return f(); }
${g('return u(x, { r: () => time });')}`,
    ],
    [
      'which a nested pattern takes out',
      `${types}\n${g('const q: S = { m: { r: () => time } }; const { m: { r } } = q; return r();')}`,
    ],
    [
      'which an array pattern takes out',
      `${types}\n${g('const [{ r }]: array<M, 1> = [{ r: () => time }]; return r();')}`,
    ],
  ])('%s', (_, declared) => {
    bothTake(program(`${setter}\n${declared}\n${readsTime}`));
  });

  it('which a function of the host gives to another one', () => {
    bothTake(
      program(`${setter}
interface P { r: () => f32 }
function u(p: P): f32 { return p.r(); }
export function host(v: f32): f32 { setTime(v); return u({ r: () => time }); }
${readsTime}`),
    );
  });

  it.each(['f', 'a'])('beside a copy that captures an array, for a parameter %s', (f) => {
    bothTake(
      program(`${setter}
function rd(): f32 { return time; }
function ap(${f}: () => f32): f32 { return ${f}(); }
export function w(k: f32): f32 {
  let a: array<f32, 2> = [k, k];
  const q = ap(() => { a[0] = 1.; return 1.; });
  return q + a[0];
}
${g('return ap(rd);')}
${readsTime}`),
    );
  });
});

describe('TS8082 beside a function that the host supplies (change 0209)', () => {
  const setter = `declare function host(x: f32): f32;
let time: f32 = 0;
export function setTime(v: f32) { time = v; }`;

  it.each([
    ['gives the variable to it', '', 'host(time)'],
    ['calls one that does', 'function q(k: f32): f32 { return host(time) * k; }', 'q(1.)'],
    [
      'leaves out a default value that does',
      'function d(y: f32 = host(time)): f32 { return y; }',
      'd()',
    ],
  ])('silent when an unlowered function %s', (_, declared, read) => {
    bothTake(
      program(`${setter}\n${declared}
export function g<U>(x: U, v: f32): f32 { setTime(v); return ${read}; }
${readsTime}`),
    );
  });

  it('warns when it gives it another value', () => {
    warnsBoth(
      program(`${setter}
export function g<U>(x: U, v: f32): f32 { setTime(v); return host(2.); }
${readsTime}`),
      [message('time', 'setTime', 'uniform<f32>')],
      ['time = v'],
    );
  });

  it('suggests no name that it has', () => {
    const source = program(`declare function out(x: f32): f32;
declare const gain: extern<f32>;
class K { static out: f32 = 0; static gain: f32 = 0; static put(v: f32): void { K.out = v; K.gain = v; } }
${entryReads('K.out + K.gain + out(1.) * gain')}`);
    expect(lostIn(source).map(isGeneral)).toEqual([true, true]);
  });
});

describe('TS8082 where a parameter has the name of a module variable', () => {
  it('names a static field as written when a parameter has its emitted name', () => {
    warnsBoth(
      program(`class Voice { static count: f32 = 3.; }
export function set(v: f32): void { Voice.count = v; }
@fragment export function fs(Voice_count: location<0, f32>): vec4 { return vec4(Voice.count + Voice_count); }`),
      [message('Voice.count', 'set', 'uniform<f32>', 'a static field')],
      ['Voice.count = v'],
    );
  });

  it('reads a lowered function through its IR when its parameter took another name', () => {
    warnsBoth(
      program(`let G = 7.;
let S = 0.;
function w(v: f32): f32 { S = v; return v; }
function d(x: f32 = G): f32 { return x; }
function h(G: f32): f32 { const g = w; return d() + G; }
export function u<T>(t: T): f32 { return h(1.) + S; }
@fragment export function fs(x: location<0, f32>): vec4 { return vec4(S + G + h(x)); }`),
      [message('S', 'w', 'uniform<f32>')],
      ['S = v'],
    );
  });
});
