import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'bun:test';
import { createTypeshadeLanguageService } from '../service.js';

const service = createTypeshadeLanguageService();

function helpAt(source: string, needle: string, shift: number) {
  service.openDocument('/a.shade.ts', source);
  return service.getSignatureHelp(
    '/a.shade.ts',
    service.positionAt('/a.shade.ts', source.indexOf(needle) + shift),
  );
}

const wrap = (body: string) => `"use typeshade";\n${body}\n`;

describe('getSignatureHelp: the written type arguments', () => {
  it('lists the type parameters of a type, with their constraints and defaults', () => {
    const source = wrap('declare const data: storage<f32, "read_write">');
    const help = helpAt(source, 'storage<', 'storage<'.length);
    expect(help?.signatures).toHaveLength(1);
    expect(help?.signatures[0]?.label).toBe(
      'storage<T, A extends StorageBufferAccess = "read_write">',
    );
    expect(help?.signatures[0]?.parameters.map((p) => p.label)).toEqual([
      'T',
      'A extends StorageBufferAccess = "read_write"',
    ]);
    expect(help?.activeParameter).toBe(0);
  });

  it('moves the active parameter past each comma of the type arguments', () => {
    const source = wrap('declare const data: storage<f32, "read_write">');
    expect(helpAt(source, '"read_write"', 0)?.activeParameter).toBe(1);
  });

  it('gives nothing after the closing angle bracket', () => {
    const source = wrap('declare const data: storage<f32, "read_write">');
    expect(helpAt(source, '>', 1)).toBeUndefined();
  });

  it('lists the type parameters of a generic function in a call', () => {
    const source = wrap(
      'function twice<T extends vec2 | vec3>(a: T): T {\n  return a\n}\n' +
        'export function f(v: vec3): vec3 {\n  return twice<vec3>(v)\n}',
    );
    const help = helpAt(source, 'twice<vec3>', 'twice<'.length);
    expect(help?.signatures[0]?.label).toBe('twice<T extends vec2 | vec3>(a: T): T');
    expect(help?.signatures[0]?.parameters.map((p) => p.label)).toEqual(['T extends vec2 | vec3']);
  });
});

describe('getSignatureHelp: the parameters of a function written in an argument', () => {
  const SOURCE = wrap(
    'export function f(a: array<f32, 3>): f32 {\n' +
      '  return a.reduce((acc, x, i, all) => acc + x, 0.)\n}',
  );

  it('shows the signature that the context gives the function', () => {
    const help = helpAt(SOURCE, '(acc', 1);
    expect(help?.signatures).toHaveLength(1);
    expect(help?.signatures[0]?.label).toMatch(/^callbackfn\(previousValue: .*\): /);
    expect(help?.activeParameter).toBe(0);
  });

  it('follows the commas of the parameter list', () => {
    expect(helpAt(SOURCE, ', x', 1)?.activeParameter).toBe(1);
  });

  it('gives nothing inside a block that a call of the context encloses', () => {
    const source = wrap(
      'export function f(a: array<f32, 3>): f32 {\n' +
        '  return a.reduce((acc, x) => {\n    const y = acc + x\n    return y\n  }, 0.)\n}',
    );
    expect(helpAt(source, 'const y', 'const '.length)).toBeUndefined();
  });
});

describe('getSignatureHelp: the form of a builtin that the arguments choose', () => {
  it.each([
    ['mix(v, v, a)', 'mix(a: vec3f64, b: vec3f64, t: f64): vec3f64'],
    ['mix(v, v, x)', 'mix(a: vec3f64, b: vec3f64, t: f32): vec3f64'],
    ['refract(v, v, a)', 'refract(i: vec3f64, n: vec3f64, eta: f64): vec3f64'],
    ['refract(v, v, x)', 'refract(i: vec3f64, n: vec3f64, eta: f32): vec3f64'],
    ['ldexp(a, n)', 'ldexp(x: f64, e: i32): f64'],
    ['length(v)', 'length(v: vec3f64): f64'],
    ['distance(v, v)', 'distance(a: vec3f64, b: vec3f64): f64'],
    ['dot(v, v)', 'dot(a: vec3f64, b: vec3f64): f64'],
    ['atan(a, a)', 'atan(y: f64, x: f64): f64'],
    ['atan(x, x)', 'atan(y: f32, x: f32): f32'],
    ['atan(x)', 'atan(x: f32): f32'],
    ['sin(v)', 'sin(x: vec3f64): vec3f64'],
  ])('%s shows %s at each argument', (call, line) => {
    const source = wrap(
      `export function f(a: f64, x: f32, n: i32, v: vec3f64): void {\n  const r = ${call};\n}`,
    );
    const starts = [...call.matchAll(/[(] ?|, /g)].map((m) => m.index + m[0].length);
    for (const [k, start] of [...starts, call.length - 1].entries()) {
      const help = helpAt(source, call, start);
      expect(help?.signatures[help.activeSignature]?.label).toBe(line);
      expect(help?.activeParameter).toBe(Math.min(k, starts.length - 1));
    }
    service.openDocument('/a.shade.ts', source);
    const hover = service.getHover(
      '/a.shade.ts',
      service.positionAt('/a.shade.ts', source.indexOf(call)),
    );
    expect(hover?.contents).toContain(`function ${line}\n`);
  });
});

describe('getSignatureHelp: the arguments of a call', () => {
  it('keeps the signature of the call when an argument holds a comparison', () => {
    const source = wrap(
      'export function f(q: vec2, a: f32, b: f32): f32 {\n  return min(a, q.y < 0 ? a : b)\n}',
    );
    expect(helpAt(source, 'a : b', 0)?.signatures[0]?.label).toMatch(/^min\(/);
  });

  it('shows the instantiated form of the overload that the call resolves to', () => {
    const source = wrap('export function f(x: f32, y: f32): f32 {\n  return atan(y, x)\n}');
    const labels = helpAt(source, 'x)', 0)?.signatures.map((s) => s.label);
    expect(labels?.some((label) => label.startsWith('atan('))).toBe(true);
  });

  it('shows a base class constructor at a super call', () => {
    const source = wrap(
      'class A {\n  v: f32\n  constructor(v: f32) {\n    this.v = v\n  }\n}\n' +
        'class B extends A {\n  constructor(v: f32) {\n    super(v)\n  }\n}',
    );
    expect(helpAt(source, 'super(v)', 'super('.length)?.signatures[0]?.label).toBe('A(v: f32): A');
  });

  it('caps the active parameter at a rest parameter', () => {
    const source = wrap(
      'function total(...xs: f32[]): f32 {\n  return 0.\n}\n' +
        'export function f(): f32 {\n  return total(1., 2., 3., )\n}',
    );
    const help = helpAt(source, '3., )', '3., '.length);
    expect(help?.signatures[0]?.label).toBe('total(...xs: f32[]): f32');
    expect(help?.activeParameter).toBe(0);
  });
});

describe('getSignatureHelp: the size of a label', () => {
  it('stays small where 7.1 infers a mapped type for a uniform member', () => {
    const source = readFileSync('examples/gallery/separable-blur/separable-blur.shade.ts', 'utf8');
    service.openDocument('/blur.shade.ts', source);
    const help = service.getSignatureHelp('/blur.shade.ts', {
      line: 35,
      character: 21,
    });
    expect(help?.signatures.length).toBeGreaterThan(0);
    for (const signature of help!.signatures) {
      expect(signature.label.length).toBeLessThanOrEqual(20_000);
    }
  });
});

describe('getSignatureHelp: the documentation of a parameter', () => {
  it('keeps the {@link} of a @param as it is written', () => {
    const source = wrap(
      'class Light {\n  c: f32 = 1.\n}\n' +
        '/**\n * Scales a value.\n * @param y the factor, see {@link Light}\n */\n' +
        'function scale(x: f32, y: f32): f32 {\n  return x * y\n}\n' +
        'export function f(q: f32): f32 {\n  return scale(q, 2.)\n}',
    );
    const help = helpAt(source, 'scale(q, ', 'scale(q, '.length);
    expect(help?.signatures[0]?.parameters[1]?.documentation).toBe('the factor, see {@link Light}');
  });
});
