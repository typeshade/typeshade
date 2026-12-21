// Verifies: Rule 12.7

import { describe, it, expect } from 'bun:test';
import { createTypeshadeLanguageService } from './service.js';
import { TS_CODES } from '../compiler/ts/codes.js';

describe('getHover', () => {
  it('documents a GPU type name in a type position', () => {
    const service = createTypeshadeLanguageService();
    const source =
      '"use typeshade";\nexport function f(): vec4 {\n  return vec4(0., 0., 0., 1.)\n}\n';
    service.openDocument('a.ts', source);
    const offset = source.indexOf('vec4');
    const position = service.positionAt('a.ts', offset);
    const hover = service.getHover('a.ts', position);
    expect(hover?.contents).toContain('four-component');
  });

  it('documents every matrix type name, not only mat4', () => {
    const service = createTypeshadeLanguageService();
    const source = '"use typeshade";\nexport function f(m: mat3x2): f32 {\n  return m[0].x\n}\n';
    service.openDocument('m.ts', source);
    const position = service.positionAt('m.ts', source.indexOf('mat3x2') + 2);
    expect(service.getHover('m.ts', position)?.contents).toContain('3x2 matrix');
  });

  it('documents an attribute name', () => {
    const service = createTypeshadeLanguageService();
    const source = '"use typeshade";\n@vertex\nexport function vs(): f32 {\n  return 1\n}\n';
    service.openDocument('b.ts', source);
    const offset = source.indexOf('@vertex') + 2;
    const position = service.positionAt('b.ts', offset);
    const hover = service.getHover('b.ts', position);
    expect(hover?.contents).toContain('vertex');
    expect(hover?.contents.toLowerCase()).toContain('entry point');
  });

  it('documents a builtin name inside @builtin("...")', () => {
    const service = createTypeshadeLanguageService();
    const source = '"use typeshade";\nclass Clip {\n  @builtin("vertex_index") i: u32\n}\n';
    service.openDocument('c.ts', source);
    const offset = source.indexOf('vertex_index') + 2;
    const position = service.positionAt('c.ts', offset);
    const hover = service.getHover('c.ts', position);
    expect(hover?.contents).toContain('vertex');
  });

  it('falls back to TypeScript quick info for a user-defined function', () => {
    const service = createTypeshadeLanguageService();
    const source = '"use typeshade";\nexport function origin(): f32 {\n  return 1\n}\n';
    service.openDocument('d.ts', source);
    const offset = source.indexOf('origin');
    const position = service.positionAt('d.ts', offset);
    const hover = service.getHover('d.ts', position);
    expect(hover?.contents).toContain('origin');
    expect(hover?.contents).toContain('f32');
  });

  it('returns undefined off in whitespace with nothing to document', () => {
    const service = createTypeshadeLanguageService();
    const source = '"use typeshade";\n\n\nexport function f(): f32 {\n  return 1\n}\n';
    service.openDocument('e.ts', source);
    const position = service.positionAt('e.ts', source.indexOf('\n\n\n') + 1);
    expect(service.getHover('e.ts', position)).toBeUndefined();
  });
});

describe('getHover: resource bindings (from the cached front-end analysis, §8)', () => {
  const source =
    '"use typeshade";\n' +
    'class Camera {\n' +
    '  position: vec4\n' +
    '}\n' +
    'declare const camera: uniform<Camera>\n' +
    '@fragment export function fs(): vec4 {\n' +
    '  const local = camera\n' +
    '  return camera.position\n' +
    '}\n';

  it('adds the address space and @group/@binding slot under the quick info of a binding', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument('r.ts', source);
    const position = service.positionAt('r.ts', source.lastIndexOf('camera.position'));
    const hover = service.getHover('r.ts', position);
    expect(hover?.contents).toContain('const camera: Camera');
    expect(hover?.contents).toContain('uniform resource at @group(0) @binding(0)');
  });

  it('says nothing about a binding for a local that merely holds one', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument('r.ts', source);
    const position = service.positionAt('r.ts', source.indexOf('local'));
    const hover = service.getHover('r.ts', position);
    expect(hover?.contents).toContain('local');
    expect(hover?.contents).not.toContain('@binding');
  });
});

describe("getHover: the compiler's type for a symbol declared in this document", () => {
  const source = [
    '"use typeshade";',
    'class Vertex {',
    '  @location(0) pos: vec3',
    '}',
    'declare const camera: uniform<Vertex>',
    'const K: f32 = 2.;',
    'export function clamp01(x: f32): f32 {',
    '  return x;',
    '}',
    '@fragment',
    'export function fs(v: vec3, p: Vertex): vec4 {',
    '  let x = 1.;',
    '  const half = 0.5;',
    '  let n = u32(1);',
    '  {',
    '    let x = u32(7);',
    '    n = x;',
    '  }',
    '  return vec4(x * K, half, p.pos.x, clamp01(v.x));',
    '}',
  ].join('\n');

  function hoverAt(offset: number): string | undefined {
    const service = createTypeshadeLanguageService();
    service.openDocument('t.ts', source);
    return service.getHover('t.ts', service.positionAt('t.ts', offset))?.contents;
  }

  it('shows f32, not number, for a local bound to a numeric literal', () => {
    const declaration = hoverAt(source.indexOf('let x = 1.') + 4);
    expect(declaration).toContain('let x: f32');
    expect(declaration).not.toContain('number');
  });

  it('shows the same f32 at a use of that local', () => {
    const use = hoverAt(source.indexOf('x * K'));
    expect(use).toContain('let x: f32');
    expect(use).not.toContain('number');
  });

  it('shows a const bound to a fractional literal in the language words, not the literal type', () => {
    expect(hoverAt(source.indexOf('const half') + 6)).toContain(
      'const half = 0.5 (f32 or f64 where it is read)',
    );
    expect(hoverAt(source.lastIndexOf('half'))).toContain('const half: f32');
  });

  it('shows u32 for a local bound to a u32 conversion', () => {
    expect(hoverAt(source.indexOf('let n = u32') + 4)).toContain('let n: u32');
  });

  it('spells a parameter with the WGSL element type', () => {
    expect(hoverAt(source.indexOf('v: vec3'))).toContain('(parameter) v: vec3<f32>');
    expect(hoverAt(source.indexOf('v.x'))).toContain('(parameter) v: vec3<f32>');
  });

  it('shows a module const with the compiler type', () => {
    expect(hoverAt(source.indexOf('const K') + 6)).toContain('const K: f32');
    expect(hoverAt(source.indexOf('K, half'))).toContain('const K: f32');
  });

  it('shows a function signature with the compiler types', () => {
    expect(hoverAt(source.indexOf('function clamp01') + 9)).toContain(
      'function clamp01(x: f32): f32',
    );
    expect(hoverAt(source.indexOf('clamp01(v.x)'))).toContain('function clamp01(x: f32): f32');
  });

  it('resolves a shadowing declaration by position, outer and inner', () => {
    expect(hoverAt(source.indexOf('let x = u32(7)') + 4)).toContain('let x: u32');
    expect(hoverAt(source.indexOf('n = x') + 4)).toContain('let x: u32');
    expect(hoverAt(source.indexOf('let x = 1.') + 4)).toContain('let x: f32');
  });

  it('shows a struct field access with the field type the compiler collected', () => {
    expect(hoverAt(source.indexOf('p.pos.x') + 2)).toContain('(property) Vertex.pos: vec3<f32>');
  });

  it('keeps the resource line under a binding, and names its struct', () => {
    const hover = hoverAt(source.indexOf('camera'));
    expect(hover).toContain('const camera: Vertex');
    expect(hover).toContain('uniform resource at @group(0) @binding(0)');
  });

  it("leaves TypeScript's quick info for a data class name", () => {
    expect(hoverAt(source.indexOf('class Vertex') + 6)).toContain('class Vertex');
  });
});

describe("getHover: the touching rule at a name's end position (#56)", () => {
  const source = [
    '"use typeshade";',
    'class Vertex {',
    '  @location(0) pos: vec3',
    '}',
    '@vertex',
    'export function vs(i: u32, p: Vertex): vec4 {',
    '  let k = 1.;',
    '  return vec4(k, p.pos.x, f32(i), 1.);',
    '}',
  ].join('\n');

  function hoverAt(offset: number): string | undefined {
    const service = createTypeshadeLanguageService();
    service.openDocument('touch.ts', source);
    return service.getHover('touch.ts', service.positionAt('touch.ts', offset))?.contents;
  }

  it.each([
    ['a local, at its declaration', 'let k'.length, 'let k', 'let k: f32'],
    ['a local, at a use', 'vec4(k'.length, 'vec4(k', 'let k: f32'],
    ['a parameter', 'vs(i'.length, 'vs(i', '(parameter) i: u32'],
    ['a struct field', 'p.pos'.length, 'p.pos', '(property) Vertex.pos: vec3<f32>'],
  ])('answers for %s at name.end', (_label, length, prefix, expected) => {
    const end = source.indexOf(prefix) + length;
    expect(/[A-Za-z0-9_]/.test(source[end]!)).toBe(false);
    expect(hoverAt(end)).toContain(expected);
  });

  it('still answers for the name the position is INSIDE, never the one after it', () => {
    const p = source.indexOf('p.pos');
    expect(hoverAt(p)).toContain('(parameter) p: Vertex');
  });

  it('leaves a position that touches no name alone', () => {
    const brace = source.indexOf('vec4 {') + 'vec4 {'.length;
    expect(hoverAt(brace)).toBeUndefined();
  });
});

describe('getHover: an ambient name this document declares nothing of', () => {
  const source = [
    '"use typeshade";',
    'export function f(a: f32, b: f32): f32 {',
    '  return max(a, b);',
    '}',
  ].join('\n');

  it("keeps TypeScript's quick info for a builtin, and the compiler's for the args", () => {
    const service = createTypeshadeLanguageService();
    service.openDocument('m.ts', source);
    const hoverAt = (offset: number) =>
      service.getHover('m.ts', service.positionAt('m.ts', offset))?.contents;
    expect(hoverAt(source.indexOf('max(a, b)'))).toContain('function max');
    expect(hoverAt(source.indexOf('a, b'))).toContain('(parameter) a: f32');
  });
});

describe('getHover: a function with no return annotation', () => {
  const source = [
    '"use typeshade";',
    'export function helperNoRet(a: f32) {',
    '  return a;',
    '}',
  ].join('\n');

  it('hovers as the type its body returns, with no warning', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument('v.ts', source);
    const offset = source.indexOf('helperNoRet') + 3;
    const hover = service.getHover('v.ts', service.positionAt('v.ts', offset));
    expect(hover?.contents).toContain('function helperNoRet(a: f32): f32');
    expect(service.getDiagnostics('v.ts').some((d) => d.code === TS_CODES.RETURN_SHAPE)).toBe(
      false,
    );
  });
});

describe('getHover: a resource binding, and where its access mode shows', () => {
  const source = [
    '"use typeshade";',
    'declare const ro: storage<array<f32>>',
    'declare const rw: storage<array<f32>, "read_write">',
    '@compute([64, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {',
    '  rw[gid.x] = ro[gid.x];',
    '}',
  ].join('\n');

  function hoverAt(offset: number): string | undefined {
    const service = createTypeshadeLanguageService();
    service.openDocument('w.ts', source);
    return service.getHover('w.ts', service.positionAt('w.ts', offset))?.contents;
  }

  it('says const for both, because a binding is declared const', () => {
    expect(hoverAt(source.indexOf('rw[gid.x]'))).toContain('const rw: array<f32>');
    expect(hoverAt(source.indexOf('ro[gid.x]'))).toContain('const ro: array<f32>');
  });

  it('names the access mode on the resource line, which is what tells the two apart', () => {
    expect(hoverAt(source.indexOf('rw[gid.x]'))).toContain(
      'read_write storage resource at @group(0) @binding(1)',
    );
    expect(hoverAt(source.indexOf('ro[gid.x]'))).toContain(
      'read storage resource at @group(0) @binding(0)',
    );
  });

  it('still adds the resource line under both', () => {
    expect(hoverAt(source.indexOf('rw[gid.x]'))).toContain(
      'storage resource at @group(0) @binding(1)',
    );
    expect(hoverAt(source.indexOf('ro[gid.x]'))).toContain(
      'storage resource at @group(0) @binding(0)',
    );
  });
});
