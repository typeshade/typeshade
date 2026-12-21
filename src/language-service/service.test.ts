// Verifies: Rule 6.7, Rule 7.1

import { describe, it, expect } from 'bun:test';
import { withoutDecoratedForm } from '../core/testing/decorated-form.js';
import { createTypeshadeLanguageService } from './service.js';
import { exampleSource } from '../../examples/_example-file.js';

const HELLO = exampleSource('hello');

describe('document lifecycle', () => {
  it('returns no diagnostics for a document that was never opened', () => {
    const service = createTypeshadeLanguageService();
    expect(service.getDiagnostics('never-opened.ts')).toEqual([]);
  });

  it('opens, updates and closes a document, tracking versions so a stale request never hits new text', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument('a.ts', '"use typeshade";\nconst x = 1', 1);
    const firstDiagnostics = service.getDiagnostics('a.ts');
    service.updateDocument('a.ts', '"use typeshade";\nconst x = 1', 2);
    const secondDiagnostics = service.getDiagnostics('a.ts');
    expect(firstDiagnostics).toEqual(secondDiagnostics);
    service.closeDocument('a.ts');
    expect(service.getDiagnostics('a.ts')).toEqual([]);
  });

  it('reflects an update when the adapter does not track versions itself', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument('b.ts', '"use typeshade";\nexport function f(): f32 {\n  return 1\n}');
    expect(
      service
        .getDiagnostics('b.ts')
        .some((d) => d.source === 'typeshade' && d.severity === 'error'),
    ).toBe(false);
    service.updateDocument(
      'b.ts',
      '"use typeshade";\nexport function f(): f32 {\n  return true\n}',
    );
    expect(
      service
        .getDiagnostics('b.ts')
        .some((d) => d.source === 'typeshade' && d.severity === 'error'),
    ).toBe(true);
  });
});

describe('getDiagnostics: a broken program', () => {
  it('reports a real TypeScript diagnostic and a real TypeShade diagnostic, both with correct ranges', () => {
    const service = createTypeshadeLanguageService();
    const text =
      '"use typeshade";\n' +
      'export function f(): vec4 {\n' +
      '  let bad: f32 = "nope"\n' +
      '  return vec4(1., 2.)\n' +
      '}\n';
    service.openDocument('broken.ts', text);
    const diagnostics = service.getDiagnostics('broken.ts');

    const tsDiag = diagnostics.find(
      (d) => d.source === 'typescript' && d.message.includes('not assignable'),
    );
    expect(tsDiag, 'expected a "not assignable" TypeScript diagnostic').toBeDefined();
    expect(tsDiag!.severity).toBe('error');
    expect(tsDiag!.range.start.line).toBe(2);
    expect(tsDiag!.span.length).toBeGreaterThan(0);

    const shadeDiag = diagnostics.find((d) => d.source === 'typeshade' && d.code === 'TS8019');
    expect(shadeDiag, 'expected the vector-arity TypeShade diagnostic').toBeDefined();
    expect(shadeDiag!.severity).toBe('error');
    expect(shadeDiag!.message).toContain('component count mismatch');
    expect(shadeDiag!.range.start.line).toBe(3);
  });

  it('lists the two halves in document order: span start, then length, then source (#25 of the site review)', () => {
    const service = createTypeshadeLanguageService();
    const text =
      '"use typeshade";\n' +
      'export function f(): vec4 {\n' +
      '  let v: vec4 = vec4(1., 2.)\n' +
      '  let bad: f32 = "nope"\n' +
      '  return v\n' +
      '}\n';
    service.openDocument('order.ts', text);
    const diagnostics = service.getDiagnostics('order.ts');

    const sources = diagnostics.map((d) => d.source);
    expect(sources, 'both halves must report').toContain('typeshade');
    expect(sources, 'both halves must report').toContain('typescript');
    const starts = diagnostics.map((d) => d.span.start);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    expect(
      sources.indexOf('typeshade'),
      'the line-2 TypeShade row precedes the line-3 TypeScript row',
    ).toBeLessThan(sources.lastIndexOf('typescript'));
    for (let i = 1; i < diagnostics.length; i++) {
      const a = diagnostics[i - 1]!;
      const b = diagnostics[i]!;
      if (a.span.start !== b.span.start) continue;
      expect(a.span.length <= b.span.length).toBe(true);
      if (a.span.length === b.span.length) expect(a.source <= b.source).toBe(true);
    }
  });

  it('never reports TS1206 for @vertex/@fragment/@builtin/@location on the entry grammar', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument('hello.ts', HELLO);
    const ts1206 = service
      .getDiagnostics('hello.ts')
      .filter((d) => d.source === 'typescript' && d.code === 1206);
    expect(ts1206).toEqual([]);
  });

  it('never reports TS1206 for @vertex/@fragment on a non-exported top-level function either', () => {
    const service = createTypeshadeLanguageService();
    const text =
      '"use typeshade";\n' +
      'interface Clip {\n' +
      '  pos: builtin<"position">\n' +
      '}\n' +
      '@vertex function vs(i: builtin<"vertex_index">): Clip {\n' +
      '  return { pos: vec4(0., 0., 0., 1.) }\n' +
      '}\n';
    service.openDocument('unexported.ts', text);
    const ts1206 = service
      .getDiagnostics('unexported.ts')
      .filter((d) => d.source === 'typescript' && d.code === 1206);
    expect(ts1206).toEqual([]);
  });

  it('says a decorator on a declaration once, as the compiler does', () => {
    const service = createTypeshadeLanguageService();
    const text =
      '"use typeshade";\n' +
      'class U { a: f32 }\n' +
      '@group(2) @binding(5) declare const u: uniform<U>;\n' +
      '@id(7) declare const k: override<f32>;\n' +
      '@bogus const K: f32 = 1.;\n' +
      'namespace N { @group(1) export const J: f32 = 1.; }\n' +
      '@fragment\n' +
      'export function fs(): vec4 { @bogus const l = 1.; return vec4(u.a + k + K + N.J + l); }\n';
    service.openDocument('decorated.ts', text);
    const diagnostics = withoutDecoratedForm(service.getDiagnostics('decorated.ts'));
    expect(
      diagnostics.map((d) => [
        d.source,
        d.code,
        text.slice(d.span.start, d.span.start + d.span.length),
      ]),
    ).toEqual([
      ['typeshade', 'TS8028', '@group(2)'],
      ['typeshade', 'TS8028', '@binding(5)'],
      ['typeshade', 'TS8028', '@id(7)'],
      ['typeshade', 'TS8028', '@bogus'],
      ['typeshade', 'TS8028', '@group(1)'],
      ['typeshade', 'TS8028', '@bogus'],
    ]);
  });

  it("says a WGSL attribute on a field once, without TypeScript's unresolved name", () => {
    const service = createTypeshadeLanguageService();
    const text =
      '"use typeshade";\n' +
      'class S { @size(16) x: f32; @align(16) y: f32; @locaton(0) z: f32 }\n' +
      'declare const u: uniform<S>;\n' +
      '@fragment\n' +
      'export function fs(): vec4 { return vec4(u.x + u.y + u.z); }\n';
    service.openDocument('field.ts', text);
    expect(
      withoutDecoratedForm(service.getDiagnostics('field.ts')).map((d) => [
        d.source,
        d.code,
        text.slice(d.span.start, d.span.start + d.span.length),
      ]),
    ).toEqual([
      ['typeshade', 'TS8028', '@size(16)'],
      ['typeshade', 'TS8010', '@align(16)'],
      ['typeshade', 'TS8028', '@locaton(0)'],
    ]);
  });

  it('says an operator WGSL has no overload for once, as the compiler does', () => {
    const service = createTypeshadeLanguageService();
    const text =
      '"use typeshade";\n' +
      'class A { x: f32 = 0.; }\n' +
      'export function k(): f32 { const a = new A(); const b = new A(); return (a + b).x; }\n' +
      'export function m(p: bool, q: bool): bool { return p * q; }\n';
    service.openDocument('operators.ts', text);
    expect(
      service
        .getDiagnostics('operators.ts')
        .map((d) => [d.source, d.code, text.slice(d.span.start, d.span.start + d.span.length)]),
    ).toEqual([
      ['typeshade', 'TS8003', 'a + b'],
      ['typeshade', 'TS8003', 'p * q'],
    ]);
  });

  it("says a refused operator once, without TypeScript's report about its value", () => {
    const service = createTypeshadeLanguageService();
    const text =
      '"use typeshade";\n' +
      'class A { x: f32 = 0.; }\n' +
      'declare const t: texture_2d<f32>;\n' +
      'export function f(a: A, b: A): f32 { return (a & b).x; }\n' +
      'export function g(a: A): f32 { return (-a).x; }\n' +
      'export function h(a: array<f32, 2>): f32 { const b = -a; return b[0]; }\n' +
      'export function i(p: bool, q: bool): bool { const c = p * q; return c; }\n' +
      'export function j(a: A): f32 { let v = a; v += new A(); return v.x; }\n' +
      'export function l(a: A): f32 { const b = +a; return b.x; }\n' +
      'export function m(): vec4f { return textureLoad(+t, vec2i(0, 0), 0); }\n';
    service.openDocument('knock-on.ts', text);
    expect(
      service
        .getDiagnostics('knock-on.ts')
        .map((d) => [d.source, d.code, text.slice(d.span.start, d.span.start + d.span.length)]),
    ).toEqual([
      ['typeshade', 'TS8003', 'a & b'],
      ['typeshade', 'TS8003', '-a'],
      ['typeshade', 'TS8003', '-a'],
      ['typeshade', 'TS8003', 'p * q'],
      ['typeshade', 'TS8003', 'v'],
      ['typeshade', 'TS8003', '+a'],
      ['typeshade', 'TS8003', '+t'],
    ]);
  });

  it('says a decorator on a local function, a static field or a method once', () => {
    const service = createTypeshadeLanguageService();
    const text =
      '"use typeshade";\n' +
      'class A { @bogus static K: f32 = 2.; x: f32 = 0.; @bogus m(): f32 { return 1.; } }\n' +
      'namespace N { @bogus export function f(): f32 { return 1.; } }\n' +
      '@fragment\n' +
      'export function fs(): vec4 { @bogus function g(): f32 { return 1.; } ' +
      'return vec4(A.K + N.f() + g()); }\n';
    service.openDocument('unread.ts', text);
    expect(
      withoutDecoratedForm(service.getDiagnostics('unread.ts')).map((d) => [
        d.source,
        d.code,
        text.slice(d.span.start, d.span.start + d.span.length),
      ]),
    ).toEqual([
      ['typeshade', 'TS8028', '@bogus'],
      ['typeshade', 'TS8035', '@bogus'],
      ['typeshade', 'TS8028', '@bogus'],
      ['typeshade', 'TS8028', '@bogus'],
    ]);
  });

  it('says a decorator on a constructor, an abstract method or a helper parameter once', () => {
    const service = createTypeshadeLanguageService();
    const text =
      '"use typeshade";\n' +
      'class M { x: f32 = 0.; @bogus constructor() { this.x = 1.; } @a @b f(): f32 { return 1.; } ' +
      '@fragment g(): f32 { return 2.; } }\n' +
      'abstract class B { x: f32 = 0.; @bogus abstract f(): f32; }\n' +
      'class C extends B { f(): f32 { return this.x; } }\n' +
      '@fragment\n' +
      'export function fs(@builtin("position") p: vec4): vec4 {\n' +
      '  function g(@location(0) x: f32): f32 { return x; }\n' +
      '  const m = new M();\n' +
      '  return vec4(g(p.x) + m.f() + m.g() + new C().f());\n' +
      '}\n';
    service.openDocument('unread2.ts', text);
    expect(
      withoutDecoratedForm(service.getDiagnostics('unread2.ts')).map((d) => [
        d.source,
        d.code,
        text.slice(d.span.start, d.span.start + d.span.length),
      ]),
    ).toEqual([
      ['typeshade', 'TS8028', '@bogus'],
      ['typeshade', 'TS8035', '@a'],
      ['typeshade', 'TS8035', '@fragment'],
      ['typeshade', 'TS8028', '@bogus'],
      ['typeshade', 'TS8028', '@location(0)'],
    ]);
  });

  it("says nothing about a namespace entry's decorators", () => {
    const service = createTypeshadeLanguageService();
    const text =
      '"use typeshade";\n' +
      'namespace N {\n' +
      '  @fragment export function fs(p: builtin<"position">): vec4 { return p; }\n' +
      '}\n';
    service.openDocument('ns-entry.ts', text);
    expect(service.getDiagnostics('ns-entry.ts')).toEqual([]);
    expect(service.getCompiledOutput('ns-entry.ts', 'wgsl')?.text).toContain('@fragment');
  });
});

describe('getDiagnostics: a syntax error', () => {
  it('shows the parse error once, from TypeScript, with no cascaded TypeShade diagnostics', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument(
      'syntax.ts',
      '"use typeshade";\nexport function f(): vec4 {\n  return vec4(3.14;\n}\n',
    );
    const all = service.getDiagnostics('syntax.ts');
    const parse = all.filter((d) => d.source === 'typescript' && d.code === 1005);
    expect(parse).toHaveLength(1);
    expect(parse[0]!.range.start.line).toBe(2);
    expect(all.filter((d) => d.source === 'typeshade')).toEqual([]);
    expect(all.filter((d) => /'\)' expected/.test(d.message))).toHaveLength(1);
    expect(service.getCompiledOutput('syntax.ts', 'wgsl')?.text ?? '').not.toMatch(/fn f/);
  });
});
