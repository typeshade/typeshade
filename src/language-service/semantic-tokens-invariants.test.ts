import { describe, expect, it } from 'bun:test';
import { createTypeshadeLanguageService } from './service.js';

const SOURCE =
  '"use typeshade";\n' +
  'declare const data: storage<array<f32>, "read_write">;\n' +
  '@vertex\n' +
  'export function vs(@builtin("vertex_index") i: u32): vec4 {\n' +
  '  return vec4(1., 0., 0., 1.)\n' +
  '}\n' +
  '@compute([8])\n' +
  'export function cs(@builtin("global_invocation_id") g: vec3<u32>) {\n' +
  '  data[g.x] = 1.\n' +
  '}\n';

function open() {
  const service = createTypeshadeLanguageService();
  service.openDocument('a.ts', SOURCE);
  return service;
}

function offsetOf(service: ReturnType<typeof open>, token: { line: number; character: number }) {
  return service.offsetAt('a.ts', { line: token.line, character: token.character });
}

describe('getSemanticTokens layers', () => {
  it('lists the tokens in document order, none overlapping the one before it', () => {
    const service = open();
    const offsets = service.getSemanticTokens('a.ts').map((t) => [offsetOf(service, t), t.length]);
    for (let i = 1; i < offsets.length; i++) {
      expect(offsets[i]![0]!).toBeGreaterThanOrEqual(offsets[i - 1]![0]!);
    }
    expect(offsets.length).toBeGreaterThan(10);
  });

  it('types a builtin id as builtin and leaves no string token on the same text', () => {
    const service = open();
    const tokens = service.getSemanticTokens('a.ts');
    for (const id of ['vertex_index', 'global_invocation_id']) {
      const start = SOURCE.indexOf(id);
      const covering = tokens.filter((t) => {
        const from = offsetOf(service, t);
        return from < start + id.length && from + t.length > start;
      });
      expect(covering.map((t) => t.type)).toEqual(['builtin']);
      expect(covering[0]!.length).toBe(id.length);
    }
  });

  it('types a decorator name as decorator, with and without a call', () => {
    const service = open();
    const tokens = service.getSemanticTokens('a.ts');
    for (const name of ['vertex', 'compute']) {
      const token = tokens.find((t) => offsetOf(service, t) === SOURCE.indexOf(`@${name}`) + 1);
      expect(token?.type).toBe('decorator');
    }
  });

  it('marks the name of each entry function with entry and no other function', () => {
    const service = open();
    const tokens = service.getSemanticTokens('a.ts');
    const entries = tokens.filter((t) => t.modifiers.includes('entry'));
    expect(entries.map((t) => offsetOf(service, t)).sort((a, b) => a - b)).toEqual([
      SOURCE.indexOf('vs('),
      SOURCE.indexOf('cs('),
    ]);
  });

  it('keeps a GPU type a type with the gpu modifier and types a resource name as resource', () => {
    const service = open();
    const tokens = service.getSemanticTokens('a.ts');
    const vec4 = tokens.find((t) => offsetOf(service, t) === SOURCE.indexOf('vec4'));
    expect(vec4?.type).toBe('type');
    expect(vec4?.modifiers).toContain('gpu');
    const use = tokens.find((t) => offsetOf(service, t) === SOURCE.indexOf('data['));
    expect(use?.type).toBe('resource');
  });
});

describe('getSemanticTokens over a range', () => {
  it('returns only tokens inside the range, builtin ids included', () => {
    const service = open();
    const from = SOURCE.indexOf('export function cs');
    const range = {
      start: service.positionAt('a.ts', from),
      end: service.positionAt('a.ts', SOURCE.length),
    };
    const inRange = service.getSemanticTokens('a.ts', range);
    expect(inRange.length).toBeGreaterThan(0);
    for (const token of inRange) expect(offsetOf(service, token)).toBeGreaterThanOrEqual(from);
    const types = inRange.map((t) => t.type);
    expect(types.filter((type) => type === 'builtin')).toHaveLength(1);
    const all = service.getSemanticTokens('a.ts');
    expect(inRange.length).toBeLessThan(all.length);
  });
});

describe('getSemanticTokens over a builtin type', () => {
  it('colours the id of builtin<"…", T> as builtin and leaves no string token on it', () => {
    const source =
      '"use typeshade";\n' +
      'interface Out { pos: builtin<"position", vec4> }\n' +
      '@vertex export function vs(vi: builtin<"vertex_index", u32>): Out {\n' +
      '  return { pos: vec4(f32(vi), 0., 0., 1.) }\n' +
      '}\n';
    const service = createTypeshadeLanguageService();
    service.openDocument('a.ts', source);
    const tokens = service.getSemanticTokens('a.ts');
    for (const id of ['position', 'vertex_index']) {
      const start = source.indexOf(`"${id}"`) + 1;
      const covering = tokens.filter((t) => {
        const from = service.offsetAt('a.ts', { line: t.line, character: t.character });
        return from < start + id.length && from + t.length > start;
      });
      expect(covering.map((t) => t.type)).toEqual(['builtin']);
      expect(covering[0]!.length).toBe(id.length);
    }
  });
});
