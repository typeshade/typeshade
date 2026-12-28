import { describe, expect, it } from 'bun:test';
import { ATTRIBUTE_DOCS, BUILTIN_DOCS, TYPE_DOCS } from '../docs.js';
import { WGSL_TYPE_ANCHORS } from '../wgsl-spec/anchors.js';
import {
  attributeSee,
  referenceUrl,
  typeSee,
  wgslAttributeAnchor,
  wgslBuiltinValueAnchor,
  wgslTypeAnchor,
} from './reference-links.js';

describe('the section of the WGSL specification that a type links', () => {
  it('is the anchor of the name where the specification declares it', () => {
    expect(wgslTypeAnchor('vec3')).toBe('vector-types');
    expect(wgslTypeAnchor('mat2x3')).toBe('matrix-types');
    expect(wgslTypeAnchor('f32')).toBe('floating-point-types');
    expect(wgslTypeAnchor('texture_2d')).toBe('sampled-texture-type');
  });

  it('is the anchor of the base type for a predeclared alias', () => {
    for (const [alias, base] of [
      ['vec2f', 'vec2'],
      ['vec3i', 'vec3'],
      ['vec4u', 'vec4'],
      ['vec2b', 'vec2'],
      ['mat3x4f', 'mat3x4'],
      ['mat2', 'mat2x2'],
      ['mat3', 'mat3x3'],
      ['mat4', 'mat4x4'],
    ] as const) {
      expect(wgslTypeAnchor(alias), alias).toBe(WGSL_TYPE_ANCHORS[base]);
    }
  });

  it('is none for a TypeShade extension: the f64 family and workgroup', () => {
    for (const name of ['f64', 'vec2d', 'vec3f64', 'vec4d', 'workgroup'])
      expect(wgslTypeAnchor(name), name).toBeUndefined();
  });

  it('gives each documented type the reference link, and the specification link where it has one', () => {
    for (const name of Object.keys(TYPE_DOCS)) {
      const links = typeSee(name).map((l) => l.url);
      expect(links.at(-1), name).toBe(referenceUrl('types', name));
      expect(links.length, name).toBe(wgslTypeAnchor(name) === undefined ? 1 : 2);
    }
  });
});

describe('the sections of attributes and built-in values', () => {
  it('give every documented attribute an anchor of the specification', () => {
    for (const name of Object.keys(ATTRIBUTE_DOCS)) {
      if (name === 'pure') continue;
      expect(wgslAttributeAnchor(name), name).toMatch(/-attr$/);
      expect(attributeSee(name), name).toHaveLength(2);
    }
  });

  it("give TypeShade's own attribute the reference link alone", () => {
    expect(attributeSee('pure').map((l) => l.url)).toEqual([referenceUrl('attributes', 'pure')]);
  });

  it('give every documented built-in value an anchor of the specification', () => {
    for (const name of Object.keys(BUILTIN_DOCS))
      expect(wgslBuiltinValueAnchor(name), name).toMatch(/-builtin-value$/);
  });
});
