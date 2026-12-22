// Verifies: Rule 8.19 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 12.6 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const D = '"use typeshade";\n';
const ID = 'id: builtin<"global_invocation_id">';

const said = (type: string, name = 'cs'): string =>
  `Entry function "${name}" is a compute entry, and a compute entry returns nothing (WGSL): ` +
  `it returns ${type}. Write the value to a storage binding.`;

const entry = (result: string, body: string): string =>
  `${D}@compute([8]) export function cs(${ID})${result} { ${body} }\n`;

describe('a compute entry that returns a value is refused with one sentence (#1297)', () => {
  it.each([
    ['no written type', '', 'return id.x * 2;', 'u32'],
    ['u32', ': u32', 'return id.x * 2;', 'u32'],
    ['number', ': number', 'return 1.;', 'f32'],
    ['bool', ': bool', 'return id.x > 1;', 'bool'],
    ['vec4', ': vec4', 'return vec4(1.);', 'vec4'],
    ['a location', ': location<0, f32>', 'return 1.;', 'f32'],
    ['a built-in value', ': builtin<"position">', 'return vec4(1.);', 'vec4'],
    ['an array', ': array<f32, 2>', 'return [1., 2.];', 'array<f32, 2>'],
    ['a body with no return', ': u32', '', 'u32'],
    ['a body of another number type', ': u32', 'return 1.5;', 'u32'],
  ])('%s', (_name, result, body, type) => {
    bothRefuse(entry(result, body), 'TS8021', said(type));
  });

  it('through a type alias, and in a namespace', () => {
    bothRefuse(
      `${D}type R = u32;\n@compute([8]) export function cs(): R { return 1; }\n`,
      'TS8021',
      said('u32'),
    );
    bothRefuse(
      `${D}namespace N { @compute([8]) export function cs(): u32 { return 1; } }\n`,
      'TS8021',
      said('u32', 'N_cs'),
    );
  });

  it('at the written type, and at the name where no type is written', () => {
    const at = (source: string): string => {
      const { start, length } = bothHalves(source).result.diagnostics[0]!;
      return source.slice(start, start + length);
    };
    expect(at(entry(': vec2u', 'return id.xy;'))).toBe('vec2u');
    expect(at(entry('', 'return id.xy;'))).toBe('cs');
  });

  it.each([
    [
      'a struct with a user-defined field',
      'interface S { a: f32 }\n@compute([8]) export function cs(): S { return { a: 1. }; }',
      'TS8029',
      'Struct "S" field "a" is a user-defined output and "S" is a compute entry output, which has no user IO: a compute shader reads its work from resources and the builtin<…> invocation ids.',
    ],
    [
      'an unknown type',
      '@compute([8]) export function cs(): Nope { return 1.; }',
      'TS8002',
      'Unknown type "Nope". Declare it in this file, or import it from another shader module.',
    ],
  ])('%s keeps its own sentence alone', (_name, source, code, sentence) => {
    bothRefuse(`${D}${source}\n`, code, sentence);
  });
});

describe('the neighbours stay accepted', () => {
  it.each([
    ['void', ': void', ''],
    ['no written type and no value', '', 'return;'],
  ])('a compute entry with %s', (_name, result, end) => {
    const { result: compiled } = bothTake(
      `${D}declare const out: storage<array<u32>, "read_write">;\n@compute([8]) export function cs(${ID})${result} { out[id.x] = id.x * 2; ${end} }\n`,
    );
    expect(compiled.wgsl).toMatch(/fn cs\(@builtin\(global_invocation_id\) id: vec3<u32>\) \{/);
  });

  it('a helper and a fragment entry that return a value', () => {
    const { result } = bothTake(
      `${D}export function twice(x: u32): u32 { return x * 2; }\n@fragment export function fs(): vec4 { return vec4(1.); }\n`,
    );
    expect(result.eval('twice', [4])).toBe(8);
  });
});
