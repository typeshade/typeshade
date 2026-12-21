// Verifies: Rule 12.7

import { describe, it, expect } from 'bun:test';
import { createTypeshadeLanguageService } from './service.js';
import { TS_CODES } from '../compiler/ts/codes.js';
import { compileTsSource } from '../compiler/ts/index.js';
import { compile } from '../compiler/ts/compile.js';

describe("getHover: a runtime-sized array's length is the compiler's u32", () => {
  const program = (body: string): string =>
    [
      '"use typeshade";',
      'class Buf {',
      '  scale: f32;',
      '  xs: array<f32>;',
      '}',
      'declare const ro: storage<array<f32>>',
      'declare const rw: storage<array<u32>, "read_write">',
      'declare const b: storage<Buf>',
      '@compute([64, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {',
      body,
      '}',
    ].join('\n');
  const source = program(
    [
      '  const fixed: array<f32, 4> = [1., 2., 3., 4.];',
      '  if (gid.x >= ro.length || gid.x >= b.xs.length) {',
      '    return;',
      '  }',
      '  rw[gid.x] = rw.length + u32(fixed.length);',
    ].join('\n'),
  );

  function hoverAfter(prefix: string): string | undefined {
    const service = createTypeshadeLanguageService();
    service.openDocument('len.ts', source);
    const offset = source.indexOf(prefix) + prefix.length;
    return service.getHover('len.ts', service.positionAt('len.ts', offset))?.contents;
  }

  it.each([
    ['a read binding', 'ro.len'],
    ['a read_write binding', 'rw.len'],
    ["a binding's trailing struct member", 'b.xs.len'],
  ])('is a u32 on %s in the editor', (_label, prefix) => {
    expect(hoverAfter(prefix)).toContain('length: u32');
  });

  it("keeps a sized array's length its size, which is what separates the sizes", () => {
    expect(hoverAfter('fixed.len')).toContain('length: 4');
  });

  it('is a u32 to the compiler, and the editor refuses what the compiler refuses', () => {
    expect(compileTsSource(source).diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const service = createTypeshadeLanguageService();
    service.openDocument('len.ts', source);
    expect(service.getDiagnostics('len.ts')).toEqual([]);

    const f32Source = program('  const n: f32 = ro.length;\n  rw[gid.x] = u32(n);');
    const compiler = compileTsSource(f32Source).diagnostics.filter((d) => d.category === 'error');
    expect(compiler.map((d) => d.code)).toEqual([TS_CODES.TYPE_MISMATCH]);
    expect(compiler[0]!.message).toContain('u32');
    service.openDocument('f32.ts', f32Source);
    expect(service.getDiagnostics('f32.ts').map((d) => d.code)).toEqual([TS_CODES.TYPE_MISMATCH]);
  });
});

describe('getHover: a module variable says let, the keyword it is declared with', () => {
  const source = [
    '"use typeshade";',
    'declare const out: storage<array<u32>, "read_write">;',
    'let hits: u32;',
    'let tile: workgroup<array<u32, 64>>;',
    '@compute([64, 1, 1]) export function cs(lid: builtin<"local_invocation_id">): void {',
    '  hits += 1;',
    '  tile[lid.x] = hits;',
    '  out[lid.x] = tile[lid.x];',
    '}',
  ].join('\n');

  function hoverAt(offset: number): string | undefined {
    const service = createTypeshadeLanguageService();
    service.openDocument('mv.ts', source);
    return service.getHover('mv.ts', service.positionAt('mv.ts', offset))?.contents;
  }

  it('is a program both halves accept', () => {
    expect(compile(source).diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([]);
    const service = createTypeshadeLanguageService();
    service.openDocument('mv.ts', source);
    expect(service.getDiagnostics('mv.ts').map((d) => `${d.code} ${d.message}`)).toEqual([]);
  });

  it('says let for a per-invocation variable and for workgroup memory', () => {
    expect(hoverAt(source.indexOf('hits += 1'))).toContain('let hits: u32');
    expect(hoverAt(source.indexOf('tile[lid.x] = hits'))).toContain('let tile: array<u32, 64>');
  });

  it('still says const for the binding beside them', () => {
    expect(hoverAt(source.indexOf('out[lid.x]'))).toContain('const out: array<u32>');
  });
});

describe("getHover: an array's length is the type the compiler reads", () => {
  const source = [
    '"use typeshade";',
    'declare const src: storage<array<f32>>;',
    'declare const dst: storage<array<f32>, "read_write">;',
    'declare const four: storage<array<f32, 4>>;',
    '@compute([64, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {',
    '  const xs: array<f32, 3> = [1., 2., 3.];',
    '  dst[gid.x] = f32(src.length) + f32(dst.length) + f32(four.length) + f32(xs.length);',
    '}',
  ].join('\n');

  function lengthHoverAfter(receiver: string): string | undefined {
    const service = createTypeshadeLanguageService();
    service.openDocument('l.ts', source);
    const offset = source.indexOf(`${receiver}.length`) + receiver.length + 2;
    return service.getHover('l.ts', service.positionAt('l.ts', offset))?.contents;
  }

  it('is u32 on a runtime-sized array, read and read_write alike', () => {
    expect(lengthHoverAfter('src')).toContain('(property) length: u32');
    expect(lengthHoverAfter('dst')).toContain('(property) length: u32');
  });

  it('keeps the literal on a sized array, a binding or a local', () => {
    expect(lengthHoverAfter('four')).toContain('(property) length: 4');
    expect(lengthHoverAfter('xs')).toContain('(property) length: 3');
  });

  it("is the u32 the compiler refuses in f32 arithmetic, and the editor says only the compiler's sentence", () => {
    const service = createTypeshadeLanguageService();
    const program = [
      '"use typeshade";',
      'declare const src: storage<array<f32>>;',
      'declare const dst: storage<array<f32>, "read_write">;',
      '@compute([64, 1, 1]) export function cs(): void {',
      '  dst[0] = src.length * 0.5;',
      '}',
    ].join('\n');
    service.openDocument('m.ts', program);
    const at = program.indexOf('src.length') + 5;
    expect(service.getHover('m.ts', service.positionAt('m.ts', at))?.contents).toContain(
      '(property) length: u32',
    );
    expect(
      service.getDiagnostics('m.ts').map((d) => `${d.source} ${d.code}: ${d.message}`),
    ).toEqual([
      'typeshade TS8003: Type mismatch: cannot * u32 and f32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).',
    ]);
  });
});

describe('getHover: a symbol declared in another document', () => {
  it('reads the type the compiler gave it in the program, as the declaring document does', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument(
      '/lib.ts',
      '"use typeshade"\nexport const K = 1.\nexport function k(): f32 {\n  return 1.\n}\n',
    );
    const main =
      '"use typeshade"\nimport { k, K } from "./lib.ts"\nexport function f(): f32 {\n  return k() * K\n}\n';
    service.openDocument('/main.ts', main);
    const hover = service.getHover(
      '/main.ts',
      service.positionAt('/main.ts', main.indexOf('* K') + 2),
    );
    expect(hover?.contents).toBe('```ts\nconst K: f32\n```');
    const lib = service.getHover('/lib.ts', { line: 1, character: 13 });
    expect(lib?.contents).toBe('```ts\nconst K = 1. (f32 or f64 where it is read)\n```');
  });
});

describe('getHover: class members (#86 step 3)', () => {
  const source = `"use typeshade";
class Ray {
  origin: vec3;
  dir: vec3;
  constructor(origin: vec3, dir: vec3) {
    this.origin = origin;
    this.dir = dir;
  }
  at(t: f32): vec3 {
    return this.origin + this.dir * t;
  }
  advance(t: f32): void {
    this.origin = this.at(t);
  }
  static up(): vec3 {
    return vec3(0., 1., 0.);
  }
}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  let r = new Ray(vec3(uv, 0.), vec3(0., 0., 1.));
  r.advance(1.);
  return vec4(r.at(2.) + Ray.up(), 1.);
}
`;
  const service = createTypeshadeLanguageService();
  service.openDocument('m.ts', source);
  const hoverAt = (needle: string, plus = 0) =>
    service.getHover('m.ts', service.positionAt('m.ts', source.indexOf(needle) + plus))?.contents;

  it('a method reads as the class member at its declaration and at a call', () => {
    expect(hoverAt('at(t: f32)')).toBe('```ts\n(method) Ray.at(t: f32): vec3\n```');
    expect(hoverAt('r.at(2.)', 2)).toBe('```ts\n(method) Ray.at(t: f32): vec3\n```');
    expect(hoverAt('r.advance(1.)', 2)).toBe('```ts\n(method) Ray.advance(t: f32): void\n```');
    expect(hoverAt('Ray.up()', 4)).toBe('```ts\n(method) Ray.up(): vec3\n```');
  });

  it('the constructor, a field through this, and a local holding the class', () => {
    expect(hoverAt('new Ray(', 4)).toBe(
      '```ts\nconstructor Ray(origin: vec3, dir: vec3): Ray\n```',
    );
    expect(hoverAt('this.origin = origin', 5)).toBe('```ts\n(property) Ray.origin: vec3<f32>\n```');
    expect(hoverAt('let r', 4)).toBe('```ts\nlet r: Ray\n```');
  });

  it('go to definition from a call lands on the method', () => {
    const defs = service.getDefinition(
      'm.ts',
      service.positionAt('m.ts', source.indexOf('r.at(2.)') + 2),
    );
    expect(defs).toEqual([
      { uri: 'm.ts', range: { start: { line: 8, character: 2 }, end: { line: 8, character: 4 } } },
    ]);
    expect(service.getDiagnostics('m.ts')).toEqual([]);
  });
});
