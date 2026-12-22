import { describe, expect, it } from 'bun:test';
import { createTypeshadeLanguageService } from '../service.js';
import type { TypeshadeLocation } from '../types.js';

const MAIN = '/p/main.shade.ts';
const LIB = '/p/lib.shade.ts';

const LIB_TEXT = `"use typeshade";
export class Ray {
  constructor(o: vec3, d: vec3) {}
}
export function bump(v: f32): f32;
export function bump(v: f32): f32 {
  return v;
}
export interface Light { power: f32 }
`;

const MAIN_TEXT = `"use typeshade";
import { bump, Ray, Light } from './lib.shade.ts';
function local(v: f32): f32 { return v; }
@fragment
export function fs(): vec4 {
  const ray = new Ray(vec3(0.), vec3(1.));
  const lit: Light = { power: 1. };
  const power = 2.;
  const both = { power };
  return vec4(bump(1.) + local(2.) + lit.power + both.power, 0., 0., 1.);
}
`;

const definitionAt = (
  needle: string,
  skip = 0,
  ambientLibUri?: string,
): readonly TypeshadeLocation[] => {
  const service = createTypeshadeLanguageService({
    readDocument: (uri) => (uri === LIB ? LIB_TEXT : undefined),
    ...(ambientLibUri === undefined ? {} : { ambientLibUri }),
  });
  service.openDocument(MAIN, MAIN_TEXT);
  try {
    return service.getDefinition(MAIN, service.positionAt(MAIN, MAIN_TEXT.indexOf(needle) + skip));
  } finally {
    service.closeDocument(MAIN);
  }
};

const lines = (found: readonly TypeshadeLocation[]): string[] =>
  found.map((l) => `${l.uri.split('/').pop()}:${l.range.start.line}:${l.range.start.character}`);

describe('go to definition', () => {
  it('goes from a call to the overload the call resolves, and from an import to the same place', () => {
    expect(lines(definitionAt('bump(1.'))).toEqual(['lib.shade.ts:4:16']);
    expect(lines(definitionAt('bump,'))).toEqual(['lib.shade.ts:4:16', 'lib.shade.ts:5:16']);
  });

  it('goes from a local call to the local function', () => {
    expect(lines(definitionAt('local(2.'))).toEqual(['main.shade.ts:2:9']);
  });

  it('goes from the class of a new expression to the class and its constructor', () => {
    expect(lines(definitionAt('Ray(vec3'))).toEqual(['lib.shade.ts:1:13', 'lib.shade.ts:2:2']);
  });

  it('goes from a property of an object literal to the property of its type', () => {
    expect(lines(definitionAt('power: 1.'))).toEqual(['lib.shade.ts:8:25']);
  });

  it('goes from a shorthand property to the value, then to the property of its type', () => {
    expect(lines(definitionAt('power }'))).toEqual(['main.shade.ts:7:8']);
  });

  it('goes from a return to the function', () => {
    expect(lines(definitionAt('return vec4'))).toEqual(['main.shade.ts:4:16']);
  });

  it('says nothing at a decorator of a function, a literal or whitespace', () => {
    expect(definitionAt('fragment')).toEqual([]);
    expect(definitionAt('1.)')).toEqual([]);
    expect(definitionAt('\n', 0)).toEqual([]);
  });

  it('drops the ambient site of an ambient name while no ambientLibUri is set', () => {
    expect(definitionAt('vec4(bump')).toEqual([]);
  });

  it('lands an ambient name on its declaration in the file ambientLibUri names', () => {
    const found = definitionAt('vec4(bump', 0, '/ext/lib.typeshade.d.ts');
    expect(found).toHaveLength(1);
    expect(found[0]!.uri).toBe('/ext/lib.typeshade.d.ts');
  });
});
