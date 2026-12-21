// Verifies: Rule 12.7 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'vitest';
import type { ts } from '../compiler/ts/api/index.js';
import { analyzeSourceFile, createTypeshadeLanguageServiceWith } from './service.js';
import {
  Files,
  compiled,
  errorsOf,
  opened,
  hoverAt,
  signaturesAt,
  bare,
  lines,
  LIB,
  MAIN,
  ONE,
  VIA,
  NS,
  FILES,
} from './imported-symbol-hover-fixtures.js';

const IMPORTERS = [MAIN, VIA, NS] as const;

interface Use {
  readonly needle: string;
  readonly skip: number;
  readonly ns?: readonly [needle: string, skip: number];
}

const useOf = (name: string, use: Use): readonly [string, number] =>
  name === NS && use.ns !== undefined ? use.ns : [use.needle, use.skip];

describe('the hover of a symbol another document declares is the compiler’s (Rule 12.7)', () => {
  const service = opened(FILES);
  const inFs = (name: string, use: Use): string => {
    const [needle, skip] = useOf(name, use);
    return hoverAt(service, FILES, name, needle, skip, 'export function fs');
  };

  it('the four programs compile, and emit the declarations the hovers are held to', () => {
    for (const name of [ONE, ...IMPORTERS]) {
      expect(errorsOf(FILES, name), name).toEqual([]);
      expect(
        service.getDiagnostics(name).filter((d) => d.severity === 'error'),
        name,
      ).toEqual([]);
      const wgsl = compiled(FILES, name).wgsl!;
      for (const declaration of [
        'override tint: f32 = 0.85;',
        'const HALF: f32 = 0.5;',
        'const AXIS: vec3<f32> = vec3<f32>(0.0, 1.0, 0.0);',
        '  dir: vec3<f32>,',
        '  a: vec2<f32>,',
        '  origin: vec3<f32>,',
        'var<private> frame: u32 = 0u;',
        '@group(0) @binding(0) var<uniform> scene: Light;',
        '@group(0) @binding(1) var<storage, read> data: array<f32>;',
        'fn shade(n: vec3<f32>, steps: i32) -> f32 {',
        'fn bump(v: ptr<function, Cell>, w: ptr<function, Cell>, k: f32) {',
        'fn twice_f32(x: f32) -> f32 {',
      ])
        expect(wgsl, `${name}: ${declaration}`).toContain(declaration);
    }
  });

  const rows: readonly (readonly [what: string, use: Use, text: string])[] = [
    [
      'a field of an interface',
      { needle: 'l.dir', skip: 2 },
      bare('(property) Light.dir: vec3<f32>'),
    ],
    ['a field of a type alias', { needle: 'w.a.x', skip: 2 }, bare('(property) Pair.a: vec2<f32>')],
    [
      'a field of a class',
      { needle: 'r.origin', skip: 2 },
      bare('(property) Ray.origin: vec3<f32>'),
    ],
    [
      'a field read through an imported binding',
      { needle: 'scene.power', skip: 6, ns: ['lib.scene.power', 10] },
      bare('(property) Light.power: f32'),
    ],
    [
      'a function',
      { needle: 'shade(l', skip: 0, ns: ['lib.shade(l', 4] },
      bare('function shade(n: vec3<f32>, steps: i32): f32'),
    ],
    [
      'a function that writes its object parameters',
      { needle: 'bump(c', skip: 0, ns: ['lib.bump(c', 4] },
      bare('function bump(v: Cell, w: Cell, k: f32): void'),
    ],
    [
      'an instance of a generic function',
      { needle: 'twice(a', skip: 0, ns: ['lib.twice(a', 4] },
      bare('function twice(x: f32): f32'),
    ],
    [
      'a module constant written as a number',
      { needle: 'HALF }', skip: 0, ns: ['lib.HALF }', 4] },
      bare('const HALF: f32'),
    ],
    [
      'a module constant that is a vector',
      { needle: 'AXIS,', skip: 0, ns: ['lib.AXIS,', 4] },
      bare('const AXIS: vec3<f32>'),
    ],
    [
      'a module variable',
      { needle: 'frame)', skip: 0, ns: ['lib.frame)', 4] },
      bare('let frame: u32'),
    ],
    ['an override', { needle: 'tint;', skip: 0, ns: ['lib.tint;', 4] }, bare('const tint: f32')],
    [
      'a uniform binding, with its slot',
      { needle: 'scene.power', skip: 0, ns: ['lib.scene.power', 4] },
      lines('const scene: Light', 'uniform resource at @group(0) @binding(0)'),
    ],
    [
      'a storage binding, with its access mode and its slot',
      { needle: 'data[0]', skip: 0, ns: ['lib.data[0]', 4] },
      lines('const data: array<f32>', 'read storage resource at @group(0) @binding(1)'),
    ],
  ];
  for (const [what, use, text] of rows)
    it(`${what}: one text in the declaring file and across an import`, () => {
      expect(inFs(ONE, use), 'declared in the hovered file').toBe(text);
      for (const name of IMPORTERS) expect(inFs(name, use), name).toBe(text);
    });

  it('the declaration in the library reads the same text as the use in the importing file', () => {
    const atDeclaration = (needle: string, skip = 0): string =>
      hoverAt(service, FILES, LIB, needle, skip);
    expect(atDeclaration('dir: vec3;')).toBe(bare('(property) Light.dir: vec3<f32>'));
    expect(atDeclaration('a: vec2;')).toBe(bare('(property) Pair.a: vec2<f32>'));
    expect(atDeclaration('origin: vec3;')).toBe(bare('(property) Ray.origin: vec3<f32>'));
    expect(atDeclaration('shade(n')).toBe(bare('function shade(n: vec3<f32>, steps: i32): f32'));
    expect(atDeclaration('bump(v')).toBe(bare('function bump(v: Cell, w: Cell, k: f32): void'));
    expect(atDeclaration('twice<T')).toBe(bare('function twice<T extends f32 | vec3>(x: T): T'));
    expect(atDeclaration('HALF = ')).toBe(bare('const HALF = 0.5 (f32 or f64 where it is read)'));
    expect(atDeclaration('AXIS = ')).toBe(bare('const AXIS: vec3<f32>'));
    expect(atDeclaration('frame: u32')).toBe(bare('let frame: u32'));
    expect(atDeclaration('tint: override')).toBe(bare('const tint: f32'));
    expect(atDeclaration('scene: uniform')).toBe(
      lines('const scene: Light', 'uniform resource at @group(0) @binding(0)'),
    );
    expect(atDeclaration('data: storage')).toBe(
      lines('const data: array<f32>', 'read storage resource at @group(0) @binding(1)'),
    );
  });

  it('a member keeps TypeScript’s quick info, as it does in one file', () => {
    const members: readonly (readonly [Use, string])[] = [
      [{ needle: 'r.reach', skip: 2 }, bare('(method) Ray.reach(k: f32): f32')],
      [{ needle: 'r.far', skip: 2 }, bare('(property) Ray.far: f32')],
      [{ needle: 'Ray.unit', skip: 4, ns: ['lib.Ray.unit', 8] }, bare('(method) Ray.unit(): f32')],
      [{ needle: 'Tone.GAMMA', skip: 5, ns: ['lib.Tone.GAMMA', 9] }, bare('const Tone.GAMMA: f32')],
      [
        { needle: 'Tone.map', skip: 5, ns: ['lib.Tone.map', 9] },
        bare('function Tone.map(x: f32): f32'),
      ],
      [
        { needle: 'Mode.Lit', skip: 5, ns: ['lib.Mode.Lit', 9] },
        bare('(enum member) Mode.Lit = 1'),
      ],
    ];
    for (const [use, text] of members)
      for (const name of [ONE, ...IMPORTERS]) expect(inFs(name, use), name).toBe(text);
  });

  it('a static field keeps TypeScript’s quick info, as it does in one file', () => {
    const declarations = `
export class Ray {
  t: f32;
  static readonly UP = vec3(0., 1., 0.);
}
`;
    const body = `
@fragment
export function fs(): vec4 {
  const r = new Ray();
  return vec4(r.t + Ray.UP.y, 0., 0., 1.);
}
`;
    const files: Files = {
      [ONE]: `"use typeshade";${declarations}${body}`,
      [LIB]: `"use typeshade";${declarations}`,
      [MAIN]: `"use typeshade";\nimport { Ray } from "./lib.shade.ts";${body}`,
    };
    const statics = opened(files);
    for (const name of [ONE, MAIN]) {
      expect(errorsOf(files, name)).toEqual([]);
      expect(compiled(files, name).wgsl).toContain(
        'const Ray_UP: vec3<f32> = vec3<f32>(0.0, 1.0, 0.0);',
      );
      expect(hoverAt(statics, files, name, 'Ray.UP', 4, 'fs()'), name).toBe(
        bare('(property) Ray.UP: vec3'),
      );
    }
  });

  it('signature help of an imported function shows its parameters (change 0142)', () => {
    const label = ['bump(v: Cell, w: Cell, k: f32): void'];
    expect(signaturesAt(service, FILES, ONE, '  bump(')).toEqual(label);
    expect(signaturesAt(service, FILES, MAIN, '  bump(')).toEqual(label);
    expect(signaturesAt(service, FILES, VIA, '  bump(')).toEqual(label);
    expect(signaturesAt(service, FILES, NS, '  lib.bump(')).toEqual([
      'bump(v: lib.Cell, w: lib.Cell, k: f32): void',
    ]);
    expect(signaturesAt(service, FILES, MAIN, '= shade(')).toEqual(
      signaturesAt(service, FILES, ONE, '= shade('),
    );
  });
});

describe('the hover of an imported symbol runs no analysis that the service does not keep', () => {
  it('one analysis of the hovered document, and none after it', () => {
    let runs: string[] = [];
    const analyze = (sf: ts.SourceFile, imports?: Parameters<typeof analyzeSourceFile>[1]) => {
      runs.push(sf.fileName);
      return analyzeSourceFile(sf, imports);
    };
    const files: Files = { [LIB]: FILES[LIB]!, [MAIN]: FILES[MAIN]! };
    const service = opened(files, createTypeshadeLanguageServiceWith({}, analyze));
    runs = [];
    for (const needle of ['HALF }', 'shade(l', 'scene.power', 'frame)'])
      hoverAt(service, files, MAIN, needle, 0, 'fs()');
    expect(runs).toEqual([MAIN]);
  });
});

describe('a declaration lowered as more than one instance keeps TypeScript’s quick info', () => {
  const GENERIC = `
export function twice<T extends f32 | vec3>(x: T): T {
  return x;
}
export class Box<T extends f32 | vec3> {
  v: T;
}
`;
  const USES = `
@fragment
export function fs(): vec4 {
  const q = twice(vec3(2.));
  const p = twice(1.);
  const bf = new Box<f32>();
  const bv = new Box<vec3>();
  return vec4(q.x + p + bf.v + bv.v.x, 0., 0., 1.);
}
`;
  const files: Files = {
    [ONE]: `"use typeshade";${GENERIC}${USES}`,
    [LIB]: `"use typeshade";${GENERIC}`,
    [MAIN]: `"use typeshade";\nimport { twice, Box } from "./lib.shade.ts";${USES}`,
  };
  const service = opened(files);
  const at = (name: string, needle: string, skip = 0) =>
    hoverAt(service, files, name, needle, skip, 'fs()');

  it('both programs emit both instances', () => {
    for (const name of [ONE, MAIN]) {
      expect(errorsOf(files, name)).toEqual([]);
      const wgsl = compiled(files, name).wgsl!;
      for (const declaration of [
        'fn twice_vec3(x: vec3<f32>) -> vec3<f32> {',
        'fn twice_f32(x: f32) -> f32 {',
        'struct Box_f32 {',
        'struct Box_vec3 {',
      ])
        expect(wgsl, `${name}: ${declaration}`).toContain(declaration);
    }
  });

  it('each call of a generic function names its own instance', () => {
    expect(at(MAIN, 'twice(vec3')).toBe(bare('(alias) twice<vec3>(x: vec3): vec3\nimport twice'));
    expect(at(MAIN, 'twice(1.')).toBe(bare('(alias) twice<1>(x: 1): 1\nimport twice'));
    expect(at(ONE, 'twice(vec3')).toBe(bare('function twice<vec3>(x: vec3): vec3'));
    expect(at(ONE, 'twice(1.')).toBe(bare('function twice<1>(x: 1): 1'));
    expect(at(MAIN, 'twice(1.')).not.toContain('vec3');
    expect(at(ONE, 'twice(1.')).not.toContain('vec3');
  });

  it('each field of a generic class names its own instance', () => {
    for (const name of [ONE, MAIN]) {
      expect(at(name, 'bf.v', 3), name).toBe(bare('(property) Box<f32>.v: f32'));
      expect(at(name, 'bv.v', 3), name).toBe(bare('(property) Box<vec3>.v: vec3'));
    }
    expect(hoverAt(service, files, LIB, 'v: T')).toBe(
      bare('(property) Box<T extends f32 | vec3>.v: T extends f32 | vec3'),
    );
  });

  it('a generic function’s declaration in the library is not read in an importing program', () => {
    expect(hoverAt(service, files, LIB, 'twice<T')).toBe(
      bare('function twice<T extends f32 | vec3>(x: T): T'),
    );
  });
});
