// Verifies: Rule 12.7 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'bun:test';
import { exampleSource } from '../../examples/_example-file.js';
import {
  Files,
  compiled,
  errorsOf,
  opened,
  hoverAt,
  bare,
  LIB,
  MAIN,
  ONE,
} from './imported-symbol-hover-fixtures.js';

describe('an override in the file that declares it reads the compiler’s type', () => {
  it('override<bool> is `bool`, and an exported override has no `export` line', () => {
    const SOLO = '/p/solo.shade.ts';
    const files: Files = {
      [SOLO]: `"use typeshade";
export const flag: override<bool> = true;
const bias: override<f32> = 0.5;
export { bias };
@fragment
export function fs(): vec4 {
  return vec4(flag ? bias : 0., 0., 0., 1.);
}
`,
    };
    expect(errorsOf(files, SOLO)).toEqual([]);
    const wgsl = compiled(files, SOLO).wgsl!;
    expect(wgsl).toContain('override flag: bool = true;');
    expect(wgsl).toContain('override bias: f32 = 0.5;');
    const service = opened(files);
    expect(hoverAt(service, files, SOLO, 'flag: override')).toBe(bare('const flag: bool'));
    expect(hoverAt(service, files, SOLO, 'flag ?')).toBe(bare('const flag: bool'));
    expect(hoverAt(service, files, SOLO, 'bias }')).toBe(bare('const bias: f32'));
    expect(hoverAt(service, files, SOLO, 'bias :')).toBe(bare('const bias: f32'));
  });
});

describe('a function’s parameters are joined by their declaration', () => {
  const DECLS = `
export class Cell {
  x: f32;
}
export function apply(f: (x: f32) => f32, v: Cell, k: f32): void {
  v.x = f(v.x) * k;
}
export function both(g: (x: f32) => f32, v: Cell, h: (x: f32) => f32, w: Cell): void {
  v.x = g(v.x);
  w.x = h(v.x);
}
`;
  const USES = `
function dbl(x: f32): f32 {
  return x * 2.;
}
@fragment
export function fs(): vec4 {
  let a = new Cell();
  a.x = 1.;
  let b = new Cell();
  apply(dbl, a, 2.);
  both(dbl, a, dbl, b);
  return vec4(a.x, b.x, 0., 1.);
}
`;
  const files: Files = {
    [ONE]: `"use typeshade";${DECLS}${USES}`,
    [LIB]: `"use typeshade";${DECLS}`,
    [MAIN]: `"use typeshade";\nimport { apply, both, Cell } from "./lib.shade.ts";${USES}`,
  };
  it('a function-typed parameter before an object one does not move it', () => {
    const service = opened(files);
    for (const name of [ONE, MAIN]) {
      expect(errorsOf(files, name)).toEqual([]);
      const wgsl = compiled(files, name).wgsl!;
      expect(wgsl).toMatch(/fn apply\w*\(v: ptr<function, \w*Cell>, k: f32\)/);
      expect(wgsl).toMatch(/fn both\w*\(v: ptr<function, \w*Cell>, w: ptr<function, \w*Cell>\)/);
      expect(hoverAt(service, files, name, 'apply(dbl', 0, 'fs()'), name).toBe(
        bare('function apply(v: Cell, k: f32): void'),
      );
      expect(hoverAt(service, files, name, 'both(dbl', 0, 'fs()'), name).toBe(
        bare('function both(v: Cell, w: Cell): void'),
      );
    }
    expect(hoverAt(service, files, ONE, 'apply(f')).toBe(
      bare('function apply(v: Cell, k: f32): void'),
    );
  });
});

describe('a declaration that holds symbols of more than one kind or struct', () => {
  it('a parameter property is a field where it is read as one, in one file and imported', () => {
    const DECLS = `
export class Ring {
  constructor(public center: vec2, public r: f32) {}
}
`;
    const USES = `
@fragment
export function fs(): vec4 {
  const ring = new Ring(vec2(1., 2.), 3.);
  return vec4(ring.center.x, ring.r, 0., 1.);
}
`;
    const files: Files = {
      [ONE]: `"use typeshade";${DECLS}${USES}`,
      [LIB]: `"use typeshade";${DECLS}`,
      [MAIN]: `"use typeshade";\nimport { Ring } from "./lib.shade.ts";${USES}`,
    };
    const service = opened(files);
    for (const name of [ONE, MAIN]) {
      expect(errorsOf(files, name)).toEqual([]);
      expect(compiled(files, name).wgsl).toContain('  center: vec2<f32>,');
      expect(hoverAt(service, files, name, 'ring.center', 5, 'fs()'), name).toBe(
        bare('(property) Ring.center: vec2<f32>'),
      );
      expect(hoverAt(service, files, name, 'ring.r,', 5, 'fs()'), name).toBe(
        bare('(property) Ring.r: f32'),
      );
    }
  });

  it('a field of a generic class whose type is no type parameter keeps the compiler’s type', () => {
    const DECLS = `
export class Box<T extends f32 | vec3> {
  v: T;
  n: vec2;
}
`;
    const USES = `
@fragment
export function fs(): vec4 {
  const bf = new Box<f32>();
  const bv = new Box<vec3>();
  return vec4(bf.v + bv.v.x, bf.n.x + bv.n.y, 0., 1.);
}
`;
    const files: Files = {
      [ONE]: `"use typeshade";${DECLS}${USES}`,
      [LIB]: `"use typeshade";${DECLS}`,
      [MAIN]: `"use typeshade";\nimport { Box } from "./lib.shade.ts";${USES}`,
    };
    const service = opened(files);
    for (const name of [ONE, MAIN]) {
      expect(errorsOf(files, name)).toEqual([]);
      const wgsl = compiled(files, name).wgsl!;
      expect(wgsl).toContain('struct Box_f32 {');
      expect(wgsl).toContain('struct Box_vec3 {');
      expect(wgsl).toContain('  n: vec2<f32>,');
      expect(hoverAt(service, files, name, 'bf.n', 3, 'fs()'), name).toBe(
        bare('(property) Box<f32>.n: vec2<f32>'),
      );
      const second = hoverAt(service, files, name, 'bv.n', 3, 'fs()');
      expect(second, name).toMatch(/^```ts\n\(property\) Box<.*>\.n: vec2<f32>\n```$/);
      expect(second, name).not.toContain('f32>.n');
      expect(hoverAt(service, files, name, 'bv.v', 3, 'fs()'), name).toBe(
        bare('(property) Box<vec3>.v: vec3'),
      );
    }
  });

  it('a field of a mixin, which two classes hold, keeps the compiler’s type in one file', () => {
    const MIXIN = 'examples/mixin-surface.shade.ts';
    const files: Files = { [MIXIN]: exampleSource('mixin-surface') };
    expect(errorsOf(files, MIXIN)).toEqual([]);
    expect(compiled(files, MIXIN).wgsl!.match(/^ {2}tint: vec3<f32>,$/gm)).toHaveLength(2);
    const service = opened(files);
    expect(hoverAt(service, files, MIXIN, 'this.tint', 5)).toBe(
      bare('(property) (Anonymous class).tint: vec3<f32>'),
    );
  });

  it('an instance of a generic class that the module emits under a generated name', () => {
    const files: Files = {
      [LIB]: `"use typeshade";
export class Box<T extends f32 | vec3> {
  v: T;
}
export function open(b: Box<f32>): f32 {
  return b.v;
}
`,
      [MAIN]: `"use typeshade";
import { Box as Crate, open } from "./lib.shade.ts";
const Box = 2.;
@fragment
export function fs(): vec4 {
  const c = new Crate<f32>();
  return vec4(open(c), c.v, Box, 1.);
}
`,
    };
    expect(errorsOf(files, MAIN)).toEqual([]);
    expect(compiled(files, MAIN).wgsl).toContain('struct lib_Box_f32 {');
    const service = opened(files);
    const at = (needle: string, skip = 0) => hoverAt(service, files, MAIN, needle, skip, 'fs()');
    expect(at('c.v', 2)).toBe(bare('(property) Crate_f32.v: f32'));
    expect(at('open(c')).toBe(bare('function open(b: Crate_f32): f32'));
    expect(at('Box, 1.')).toBe(bare('const Box: f32'));
    expect(hoverAt(service, files, LIB, 'open(b')).toBe(bare('function open(b: Box_f32): f32'));
  });

  it('two instances of a generic function that differ in a parameter only', () => {
    const files: Files = {
      [ONE]: `"use typeshade";
function weight<T extends f32 | vec3>(x: T, k: f32): f32 {
  return k;
}
@fragment
export function fs(): vec4 {
  return vec4(weight(1., 2.), weight(vec3(1.), 3.), 0., 1.);
}
`,
    };
    expect(errorsOf(files, ONE)).toEqual([]);
    const wgsl = compiled(files, ONE).wgsl!;
    expect(wgsl).toContain('fn weight_f32(');
    expect(wgsl).toContain('fn weight_vec3(');
    const service = opened(files);
    expect(hoverAt(service, files, ONE, 'weight(vec3', 0, 'fs()')).toBe(
      bare('function weight<vec3>(x: vec3, k: f32): f32'),
    );
  });
});
