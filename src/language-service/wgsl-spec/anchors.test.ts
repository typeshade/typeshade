import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import {
  WGSL_ATTRIBUTE_ANCHORS,
  WGSL_BUILTIN_VALUE_ANCHORS,
  WGSL_FUNCTION_ANCHORS,
  WGSL_SPEC_COMMIT,
  WGSL_TYPE_ANCHORS,
} from './anchors.js';

interface Fixture {
  specCommit: string;
  builtinFunctions: { names: string[] };
  predeclaredTypes: { names: string[] };
  typeGenerators: { names: string[] };
  attributes: { names: string[] };
  builtinValues: { values: { name: string }[] };
}

const fixture = JSON.parse(
  readFileSync(
    join(
      dirname(fileURLToPath(import.meta.url)),
      '../../core/spec-conformance/fixtures/wgsl-names.json',
    ),
    'utf8',
  ),
) as Fixture;

describe('the anchors of the WGSL specification', () => {
  it('are at the commit of the name fixture', () => {
    expect(WGSL_SPEC_COMMIT).toBe(fixture.specCommit);
  });

  it('name each built-in function of the fixture, and only those', () => {
    expect(Object.keys(WGSL_FUNCTION_ANCHORS).sort()).toEqual([...fixture.builtinFunctions.names]);
  });

  it('name each predeclared type and type generator of the fixture, and only those', () => {
    const names = [...fixture.predeclaredTypes.names, ...fixture.typeGenerators.names].sort();
    expect(Object.keys(WGSL_TYPE_ANCHORS).sort()).toEqual(names);
  });

  it('name each attribute of the fixture, and only those', () => {
    expect(Object.keys(WGSL_ATTRIBUTE_ANCHORS).sort()).toEqual([...fixture.attributes.names]);
  });

  it('name each built-in value of the fixture, and only those', () => {
    const names = fixture.builtinValues.values.map((v) => v.name).sort();
    expect(Object.keys(WGSL_BUILTIN_VALUE_ANCHORS).sort()).toEqual(names);
  });

  it('hold ids as the specification spells them, not as a pattern computes them', () => {
    expect(WGSL_FUNCTION_ANCHORS['clamp']).toBe('clamp');
    expect(WGSL_FUNCTION_ANCHORS['normalize']).toBe('normalize-builtin');
    expect(WGSL_FUNCTION_ANCHORS['atomicAdd']).toBe('atomic-add');
    expect(WGSL_FUNCTION_ANCHORS['textureSample']).toBe('texturesample');
    expect(WGSL_ATTRIBUTE_ANCHORS['fragment']).toBe('fragment-attr');
    expect(WGSL_BUILTIN_VALUE_ANCHORS['position']).toBe('position-builtin-value');
    expect(WGSL_BUILTIN_VALUE_ANCHORS['num_workgroups']).toBe('num-workgroups-index-builtin-value');
    expect(WGSL_TYPE_ANCHORS['vec3']).toBe('vector-types');
    expect(WGSL_TYPE_ANCHORS['mat3x2']).toBe('matrix-types');
    expect(WGSL_TYPE_ANCHORS['f32']).toBe('floating-point-types');
  });

  it('are ids a link can carry', () => {
    const all = [
      ...Object.values(WGSL_FUNCTION_ANCHORS),
      ...Object.values(WGSL_TYPE_ANCHORS),
      ...Object.values(WGSL_ATTRIBUTE_ANCHORS),
      ...Object.values(WGSL_BUILTIN_VALUE_ANCHORS),
    ];
    for (const id of all) expect(id).toMatch(/^[A-Za-z][\w-]*$/);
  });
});
