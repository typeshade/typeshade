import { describe, expect, it } from 'bun:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';

const from = (files: Record<string, string>): object => ({
  compile: { readDocument: (file: string) => files[file] },
});

const layout = (text: string): object => from({ 'layout.ts': text });
const PLANE = layout('export const PLANE = { layer: { at: 13, bits: 11 } };');

const GET =
  'function get(w: u32, f: { at: u32; bits: u32 }): u32 { return extractBits(w, f.at, f.bits); }';
const F = 'interface F { at: u32; bits: u32 }';

const shader = (head: string, ...lines: string[]): string =>
  `"use typeshade";\nimport ${head} from "./layout";\n${lines.join('\n')}\n`;

const reads = (value: string, head = '{ PLANE }'): string =>
  shader(head, GET, `export function f(w: u32): u32 { return get(w, ${value}); }`);

const wgsl = (source: string, options: object): string =>
  bothTake(source, options).result.wgsl!.replace(/\s+/g, ' ');

const noStruct = (name: string): string =>
  `"${name}" of "./layout.ts" is an object, and the compiler finds no one struct of the ` +
  `program for its fields. Reading it as a whole here is not supported yet.`;

const written = (name: string): string =>
  `"${name}" of "./layout.ts" is a constant of a plain TypeScript file, and a shader cannot ` +
  `write it.`;

describe('an object of a plain file, read as a whole (Rule 3.9)', () => {
  it('is a module constant that the use names', () => {
    const out = wgsl(reads('PLANE.layer'), PLANE);
    expect(out).toMatch(/const PLANE_layer: (\w+) = \1\(13u, 11u\);/);
    expect(out).toContain('get_(w, PLANE_layer)');
  });

  it('is read by an alias, a namespace member and the imported name itself', () => {
    wgsl(reads('Q.layer', '{ PLANE as Q }'), PLANE);
    wgsl(reads('L.PLANE.layer', '* as L'), PLANE);
    wgsl(
      reads('LAYER', '{ LAYER }'),
      layout('export const LAYER = { at: 13, bits: 11 } as const;'),
    );
  });

  it('holds objects, lists, fractions, booleans and negative numbers', () => {
    const source = shader(
      '{ O }',
      'interface In { a: f32; b: f32 }',
      'interface S { in: In; on: bool; n: i32; xs: array<f32, 2>; type: u32 }',
      'function h(s: S): f32 { return s.in.a + s.xs[0]; }',
      'export function f(): f32 { return h(O); }',
    );
    const out = wgsl(
      source,
      layout(
        'const b = 2;\nexport const O = { in: { a: 1.5, b }, on: true, n: -3, xs: [1, 2.5], type: 4 };',
      ),
    );
    expect(out).toContain('S(In(1.5, 2.0), true, -3, array<f32, 2>(1.0, 2.5), 4u)');
  });

  it('gives a field of an f64 the whole double, in a list and in an object too (Rule 5.2)', () => {
    const source = shader(
      '{ O }',
      'interface In { a: f64; b: u32 }',
      'interface S { k: f64; v: array<f64, 2>; in: In }',
      'function h(s: S): f64 { return s.k * s.v[0] + s.v[1] + s.in.a; }',
      'export function f(): f64 { return h(O); }',
    );
    const plain = 'export const O = { k: 0.1, v: [3, 123456789.123], in: { a: Math.PI, b: 4 } };';
    const { result } = bothTake(source, layout(plain));
    expect(result.eval('f', [])).toBe(0.1 * 3 + 123456789.123 + Math.PI);
    bothRefuse(
      source,
      'TS8072',
      '"O.k" of "./layout.ts" is true, which a field of type f64 cannot hold.',
      layout(plain.replace('0.1', 'true')),
    );
  });

  it('takes a list field where the parameter states no struct name', () => {
    wgsl(
      shader(
        '{ O }',
        'function h(s: { xs: array<u32, 2> }): u32 { return s.xs[0]; }',
        'export function f(): u32 { return h(O); }',
      ),
      layout('export const O = { xs: [1, 2] as const };'),
    );
  });

  it('is written as a shorthand field, and copied by a spread', () => {
    const source = shader(
      '{ LAYER }',
      F,
      'interface W { LAYER: F }',
      'function h(s: W): u32 { const c: F = { ...LAYER }; return s.LAYER.at + c.bits; }',
      'export function f(): u32 { return h({ LAYER }); }',
    );
    wgsl(source, layout('const at = 13, bits = 11;\nexport const LAYER = { at, bits };'));
  });

  it('is one constant in each shader file that reads it', () => {
    const b = [
      '"use typeshade";',
      'import { PLANE } from "./layout";',
      'function low(w: u32, f: { at: u32; bits: u32 }): u32 { return w >> f.at; }',
      'export function h(w: u32): u32 { return low(w, PLANE.layer); }',
    ].join('\n');
    const source = shader(
      '{ PLANE }',
      'import { h } from "./b";',
      GET,
      'export function f(w: u32): u32 { return get(w, PLANE.layer) + h(w); }',
    );
    const files = {
      'layout.ts': 'export const PLANE = { layer: { at: 13, bits: 11 } };',
      'b.ts': b,
    };
    const out = wgsl(source, from(files));
    expect(out).toContain('get_(w, PLANE_layer)');
    expect(out).toContain('low(w, b_PLANE_layer)');
  });
});

describe('the constant of an object read as a whole (Rule 3.9)', () => {
  const BITS = `const layer = { at: 13, bits: 11 };
export const PLANE = { layer };
export function pack(value: number): number {
  return (value << PLANE.layer.at) >>> 0;
}
`;

  it('reads on the CPU what the host packed', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'plain-objects-'));
    try {
      const file = join(dir, 'layout.ts');
      await writeFile(file, BITS);
      const { pack } = (await import(file)) as { pack: (value: number) => number };
      const out = bothTake(reads('PLANE.layer'), layout(BITS)).result;
      for (const value of [0, 5, 2047]) expect(out.eval('f', [pack(value)])).toBe(value);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('is written once in WGSL and in GLSL where two functions read it', () => {
    const source = shader(
      '{ PLANE }',
      GET,
      'function low(w: u32): u32 { return get(w, PLANE.layer); }',
      'function high(w: u32): u32 { return get(w, PLANE.layer) * 2; }',
      '@fragment export function fs(): vec4 { return vec4(f32(low(5) + high(7)), 0., 0., 1.); }',
    );
    const { wgsl: module, glsl } = bothTake(source, PLANE).result;
    for (const [text, declared] of [
      [module!, /const PLANE_layer: (\w+) = \1\(13u, 11u\);/g],
      [glsl!.fragment, /const (\w+) PLANE_layer = \1\(13u, 11u\);/g],
    ] as const) {
      expect(text.match(declared)).toHaveLength(1);
      expect(text.match(/PLANE_layer\.at\b/g)).toHaveLength(2);
    }
  });
});

describe('a refusal of an object read as a whole (Rule 3.9)', () => {
  it('names the read where no struct, or two structs, take the fields', () => {
    const none = shader(
      '{ PLANE }',
      'export function f(): u32 { const l = PLANE.layer; const m = PLANE.layer; return 1; }',
    );
    const two = shader(
      '{ PLANE }',
      GET,
      'function h(s: { at: i32; bits: i32 }): i32 { return s.at; }',
      'export function f(w: u32): u32 { return get(w, PLANE.layer); }',
    );
    for (const source of [none, two]) {
      const halves = bothRefuse(source, 'TS8022', noStruct('PLANE.layer'), PLANE);
      const at = halves.result.diagnostics[0]!;
      expect(source.slice(at.start, at.start + at.length)).toBe('PLANE.layer');
    }
  });

  it('refuses a field that the struct does not have', () => {
    bothRefuse(
      reads('O', '{ O }'),
      'TS8022',
      noStruct('O'),
      layout('export const O = { at: 1, bits: 2, z: 3 };'),
    );
  });

  it('refuses an object that leaves out an optional field of the struct', () => {
    bothRefuse(
      shader(
        '{ O }',
        'interface Opt { at: u32; bits?: u32 }',
        'function h(s: Opt): u32 { return s.at; }',
        'export function f(): u32 { return h(O); }',
      ),
      'TS8022',
      noStruct('O'),
      layout('export const O = { at: 1 };'),
    );
  });

  it('names the field and its type where a value does not fit, with no cast to write', () => {
    const misfit = (name: string, value: string, type: string): string =>
      `"${name}" of "./layout.ts" is ${value}, which a field of type ${type} cannot hold.`;
    const refused = (object: string, sentence: string, struct = 'at: u32; bits: u32'): void => {
      bothRefuse(
        shader(
          '{ O }',
          `function h(s: { ${struct} }): u32 { return 1; }`,
          'export function f(): u32 { return h(O); }',
        ),
        'TS8072',
        sentence,
        layout(`export const O = ${object};`),
      );
    };
    refused('{ at: 1.5, bits: 2 }', misfit('O.at', '1.5', 'u32'));
    refused('{ at: -1, bits: 2 }', misfit('O.at', '-1', 'u32'));
    refused('{ at: 1, bits: true }', misfit('O.bits', 'true', 'u32'));
    refused(
      '{ at: [1, 2, 3], bits: 2 }',
      misfit('O.at', 'a list of 3 values', 'vec3'),
      'at: vec3f; bits: u32',
    );
    refused(
      '{ at: [1, 2, 3], bits: 2 }',
      misfit('O.at', 'a list of 3 values', 'array<u32, 2>'),
      'at: array<u32, 2>; bits: u32',
    );
    refused('{ at: { x: 1 }, bits: 2 }', misfit('O.at', 'an object', 'u32'));
    refused(
      '{ at: { x: 1.5 }, bits: 2 }',
      misfit('O.at.x', '1.5', 'u32'),
      'at: { x: u32 }; bits: u32',
    );
  });

  it('names the item of a list that does not fit, and a list of lists as such', () => {
    const refused = (xs: string, type: string, sentence: string): void => {
      bothRefuse(
        shader(
          '{ O }',
          `function h(s: { xs: ${type} }): u32 { return 1; }`,
          'export function f(): u32 { return h(O); }',
        ),
        'TS8072',
        sentence,
        layout(`export const O = { xs: ${xs} };`),
      );
    };
    refused(
      '[1, 2.5]',
      'array<u32, 2>',
      '"O.xs[1]" of "./layout.ts" is 2.5, which a field of type u32 cannot hold.',
    );
    refused(
      '[[1, 2], [3, 4.5]]',
      'array<array<f32, 2>, 2>',
      '"O.xs" of "./layout.ts" is a list of lists, which is not supported yet.',
    );
  });

  it('keeps the error of the editor where the object lacks a field of the parameter', () => {
    const halves = bothHalves(reads('O', '{ O }'), layout('export const O = { at: 1 };'));
    expect(halves.compiler).toEqual([`typeshade TS8022: ${noStruct('O')}`]);
    expect(halves.editor.filter((d) => d.startsWith('typescript 2741'))).toHaveLength(1);
  });

  it('names the field that a shader has no value for', () => {
    const field = (value: string, sentence: string): void => {
      bothRefuse(
        reads('O', '{ O }'),
        'TS8072',
        `"O.bits" of "./layout.ts" ${sentence}`,
        layout(`enum E { a }\nexport const O = { at: 1, bits: ${value} };`),
      );
    };
    field('"id"', 'is a string, which a shader has no value for.');
    field('undefined', 'is undefined, which a shader has no value for.');
    field('() => 1', 'is a function, which a shader has no value for.');
    field('Date.now()', 'has no value at compile time: it calls "Date.now()".');
    field('[{ a: 1 }]', 'is a list that holds objects, which is not supported yet.');
    field(
      'E',
      'is an object, and reading it as a whole is not supported yet. Read one field of it.',
    );
  });

  it('refuses a field name that no struct can hold, an enum and a namespace', () => {
    bothRefuse(
      reads('O', '{ O }'),
      'TS8072',
      '"O" of "./layout.ts" has a field "a b", and a field of that name is not supported yet.',
      layout('export const O = { at: 1, "a b": 2 };'),
    );
    bothRefuse(
      reads('E', '{ E }'),
      'TS8072',
      '"E" of "./layout.ts" is an object, and reading it as a whole is not supported yet. ' +
        'Read one field of it.',
      layout('export enum E { at, bits }'),
    );
    bothRefuse(
      reads('L', '* as L'),
      'TS8072',
      '"L" is a module namespace, read one name at a time (L.name). It is not a value.',
      PLANE,
    );
  });

  it('refuses a write by a parameter, by the field and by the object', () => {
    bothRefuse(
      shader(
        '{ PLANE }',
        F,
        'function bump(f: F): u32 { f.at += 1; return f.at; }',
        'export function f(): u32 { return bump(PLANE.layer); }',
      ),
      'TS8073',
      `"bump" writes its parameter "f", the caller's object (f: F), and ${written('PLANE.layer')}`,
      PLANE,
    );
    const write = (statement: string, name: string): void => {
      bothRefuse(
        shader('{ PLANE }', `export function f(): u32 { ${statement} return 1; }`),
        'TS8072',
        written(name),
        PLANE,
      );
    };
    write('PLANE.layer.at = 1;', 'PLANE.layer.at');
    write('PLANE.layer = { at: 1, bits: 1 };', 'PLANE.layer');
  });

  it('refuses a write through a local name, and names the read', () => {
    const through = (name: string, read: string): string =>
      `"${name}" may name the object of "${read}" of "./layout.ts", a constant of a plain ` +
      `TypeScript file, and the function writes an object after that. A shader cannot write that ` +
      `constant, and one object under two names is not supported yet (change 0142, stage 2).`;
    bothRefuse(
      shader(
        '{ PLANE }',
        F,
        'function id(f: F): u32 { return f.at; }',
        'export function f(): u32 { const l = PLANE.layer; l.at = 1; return id(l); }',
      ),
      'TS8099',
      through('l', 'PLANE.layer'),
      PLANE,
    );
  });

  it('refuses a write by a parameter of a list, with the same words', () => {
    bothRefuse(
      shader(
        '{ XS }',
        'function bump(a: array<u32, 2>): u32 { a[0] += 1; return a[0]; }',
        'export function f(): u32 { return bump(XS); }',
      ),
      'TS8073',
      `"bump" writes its parameter "a", the caller's object (a: array<u32, 2>), and ${written('XS')}`,
      layout('export const XS = [1, 2];'),
    );
  });
});

describe('two reads of one plain object (Rule 3.9)', () => {
  const DOTTED = layout(
    'export const P = { "a.b": { at: 1, bits: 2 }, a: { b: { at: 3, bits: 4 } } };',
  );

  it('are two constants where a key holds a dot', () => {
    const out = wgsl(
      shader(
        '{ P }',
        GET,
        'export function f(w: u32): u32 { return get(w, P["a.b"]) + get(w, P.a.b); }',
      ),
      DOTTED,
    );
    expect(out).toContain('(1u, 2u)');
    expect(out).toContain('(3u, 4u)');
  });

  const PAIR = layout('export const P = { a: { at: 1, bits: 2 }, b: { at: 3, bits: 4 } };');

  it('are named as they are written in a refusal', () => {
    const one = bothHalves(
      shader(
        '{ P }',
        F,
        'function bump(f: F): u32 { f.at += 1; return f.at; }',
        'export function f(w: u32): u32 { return bump(w > 1 ? P.a : P.b); }',
      ),
      PAIR,
    );
    expect(one.compiler.join()).toContain('"w > 1 ? P.a : P.b" may be an object');
    expect(one.editor).toEqual([...one.compiler]);
    const two = bothHalves(
      shader(
        '{ P }',
        F,
        'export function f(): u32 { const xs: array<F, 2> = [P.a, P.b]; xs[0].at = 1; return xs[0].at; }',
      ),
      PAIR,
    );
    expect(two.compiler.join()).toContain('"P.a" already has a name');
    expect(two.editor).toEqual([...two.compiler]);
  });

  it('is not claimed by a TS8099 where only a number of it is read', () => {
    const generic = (body: string, head = '{ XS }'): void => {
      const halves = bothHalves(
        shader(
          head,
          'interface In { at: u32; bits: u32 }',
          'interface W { q: In }',
          'function h(s: W): In { return s.q; }',
          body,
        ),
        layout('export const XS = [1, 2];'),
      );
      expect(halves.compiler.join()).toContain('TS8099');
      expect(halves.compiler.join()).not.toContain('plain TypeScript file');
      expect(halves.editor).toEqual([...halves.compiler]);
    };
    generic(
      'export function f(w: u32): u32 { const l = h({ q: { at: XS[1], bits: w } }); l.at += 1; return l.at; }',
    );
    generic(
      'export function f(w: u32): u32 { const XS = w; const l = h({ q: { at: XS, bits: w } }); l.at += 1; return l.at + h({ q: { at: XS, bits: 1 } }).at; }\nexport function g(): u32 { return XS[0]; }',
    );
  });
});

describe('a declared type of a plain object (Rule 12.7)', () => {
  it('has to fit the parameter in the editor, where the compiler reads the value', () => {
    const halves = bothHalves(
      reads('P', '{ P }'),
      layout('export const P: { at?: number; bits: number } = { at: 1, bits: 2 };'),
    );
    expect(halves.compiler).toEqual([]);
    expect(halves.editor).toHaveLength(1);
    expect(halves.editor[0]).toStartWith('typescript 2345');
  });
});
