import { describe, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const OUT = 'declare const out: storage<array<f32, 4>, "read_write">;';

const compute = (decl: string, body: string): string =>
  `"use typeshade"\n${decl}\n@compute([1]) export function main(): void {\n  ${body}\n}\n`;

const count = (type: string, elements: number, holder?: string): string =>
  `${holder === undefined ? `${type} has` : `${holder} holds ${type}, which has`} ${elements} ` +
  `elements, and a list outside storage holds at most 65535: larger lists are not supported yet ` +
  `outside storage<…>.`;

const bytes = (type: string, size: string): string =>
  `${type} takes ${size} bytes, and a list takes at most 4294967295.`;

const F32_65536 = 'array<f32, 65536>';

describe('a list of 65536 elements outside storage', () => {
  it.each<[string, string, string, string?]>([
    ['a private variable', `let p: ${F32_65536};`, 'p[0] = 1.; out[0] = p[1];'],
    ['a workgroup variable', `let w: workgroup<${F32_65536}>;`, 'w[0] = 1.; out[0] = w[1];'],
    [
      'a uniform binding',
      'declare const u: uniform<array<vec4, 65536>>;',
      'out[0] = u[1].x;',
      'array<vec4, 65536>',
    ],
    ['a module constant', `const C: ${F32_65536} = new Array(65536).fill(1.);`, 'out[0] = C[2];'],
    ['a local constant', '', `const a: ${F32_65536} = new Array(65536).fill(0.); out[0] = a[2];`],
    [
      'a result',
      `declare const x: storage<${F32_65536}, "read_write">;\nfunction f(): ${F32_65536} { return x; }`,
      'out[0] = f()[2];',
    ],
  ])('is refused as %s', (_, decl, body, type = F32_65536) => {
    bothRefuse(compute(`${OUT}\n${decl}`, body), 'TS8002', count(type, 65536));
  });

  it.each([
    ['a private variable', 'let p: array<f32, 65535>;', 'p[0] = 1.; out[0] = p[1];'],
    ['a workgroup variable', 'let w: workgroup<array<f32, 65535>>;', 'w[0] = 1.; out[0] = w[1];'],
    ['a uniform binding', 'declare const u: uniform<array<vec4, 65535>>;', 'out[0] = u[1].x;'],
    ['a nested list of 256 by 256', 'let p: array<array<f32, 256>, 256>;', 'p[0][1] = 1.;'],
  ])('takes the 65535 elements below it as %s', (_, decl, body) => {
    bothTake(compute(`${OUT}\n${decl}`, body));
  });

  it('is refused as the outer list and as the inner list of a nested list', () => {
    bothRefuse(
      compute(`${OUT}\nlet p: array<array<f32, 2>, 65536>;`, 'p[0][1] = 1.;'),
      'TS8002',
      count('array<array<f32, 2>, 65536>', 65536),
    );
    bothRefuse(
      compute(`${OUT}\nlet p: array<array<f32, 65536>, 2>;`, 'p[0][1] = 1.;'),
      'TS8002',
      count(F32_65536, 65536),
    );
  });

  it('is taken as a local constant of 65535 elements, one below it', () => {
    bothTake(
      compute(OUT, 'const a: array<f32, 65535> = new Array(65535).fill(0.); out[0] = a[2];'),
    );
  });

  it.each([
    ['a list in storage', `declare const x: storage<${F32_65536}, "read_write">;`, 'x[0] = 1.;'],
    [
      'a list of vectors in storage',
      'declare const x: storage<array<vec4, 65536>, "read_write">;',
      'x[0] = vec4(1.);',
    ],
    [
      'the outer list in storage',
      'declare const x: storage<array<array<f32, 2>, 65536>, "read_write">;',
      'x[0][1] = 1.;',
    ],
    [
      'the inner list in storage',
      'declare const x: storage<array<array<f32, 65536>, 2>, "read_write">;',
      'x[0][1] = 1.;',
    ],
    [
      'a field of a struct in storage',
      `interface S { a: ${F32_65536}; }\ndeclare const x: storage<S, "read_write">;`,
      'x.a[0] = 1.;',
    ],
    [
      'a list of 1073741823 elements in storage',
      'declare const x: storage<array<f32, 1073741823>, "read_write">;',
      'x[0] = 1.;',
    ],
    [
      'a parameter that takes a list of storage',
      `declare const x: storage<${F32_65536}, "read_write">;\nfunction f(a: ${F32_65536}): f32 { return a[2]; }`,
      'out[0] = f(x);',
    ],
    [
      'a parameter that a function writes',
      `declare const x: storage<${F32_65536}, "read_write">;\nfunction f(a: ${F32_65536}): void { a[2] = 3.; }`,
      'f(x);',
    ],
  ])('is taken as %s', (_, decl, body) => {
    bothTake(compute(`${OUT}\n${decl}`, body));
  });
});

describe('a struct that holds a list of 65536 elements', () => {
  const struct = `interface S { a: ${F32_65536}; }\ndeclare const x: storage<S, "read_write">;`;

  it('is refused where it is a private variable, and taken where only storage holds it', () => {
    bothRefuse(
      compute(`${OUT}\n${struct}\nlet p: S;`, 'x.a[0] = 1.; p.a[0] = 2.;'),
      'TS8002',
      count(F32_65536, 65536, 'S'),
    );
    bothTake(compute(`${OUT}\n${struct}`, 'x.a[0] = 1.;'));
  });

  it('is refused where a uniform binding holds it', () => {
    bothRefuse(
      compute(
        `${OUT}\ninterface U { a: array<vec4, 65536>; }\ndeclare const u: uniform<U>;`,
        'out[0] = u.a[0].x;',
      ),
      'TS8002',
      count('array<vec4, 65536>', 65536, 'U'),
    );
  });

  it('names the struct that holds the list when structs are nested', () => {
    bothRefuse(
      compute(
        `${OUT}\ninterface In { a: ${F32_65536}; }\ninterface Out { b: In; }\nlet p: Out;`,
        'p.b.a[0] = 1.;',
      ),
      'TS8002',
      count(F32_65536, 65536, 'In'),
    );
  });

  it('is refused for a class, whose constructor gives the struct back as a value', () => {
    bothRefuse(
      compute(
        `${OUT}\nclass S { a: ${F32_65536} = new Array(65536).fill(0.); }\ndeclare const x: storage<S, "read_write">;`,
        'x.a[0] = 1.;',
      ),
      'TS8002',
      count(F32_65536, 65536, 'S'),
    );
  });
});

describe('a list above 4294967295 bytes', () => {
  it.each([
    ['f32', 1073741823, 1073741824, '4294967296'],
    ['vec4', 268435455, 268435456, '4294967296'],
    ['vec3', 268435455, 268435456, '4294967296'],
    ['mat4x4', 67108863, 67108864, '4294967296'],
  ])(
    'is refused for %s in storage at %i elements and taken one below',
    (elem, below, above, aboveBytes) => {
      const decl = (n: number): string => `declare const x: storage<array<${elem}, ${n}>, "read">;`;
      bothTake(compute(`${OUT}\n${decl(below)}`, 'out[0] = 1.;'));
      bothRefuse(
        compute(`${OUT}\n${decl(above)}`, 'out[0] = 1.;'),
        'TS8002',
        bytes(`array<${elem}, ${above}>`, aboveBytes),
      );
    },
  );

  it('counts a nested list by the size of its elements', () => {
    const decl = (n: number): string =>
      `declare const x: storage<array<array<f32, 65535>, ${n}>, "read">;`;
    bothTake(compute(`${OUT}\n${decl(16384)}`, 'out[0] = 1.;'));
    bothRefuse(
      compute(`${OUT}\n${decl(16385)}`, 'out[0] = 1.;'),
      'TS8002',
      bytes('array<array<f32, 65535>, 16385>', '4295163900'),
    );
  });

  it('is refused outside storage before the element count is read', () => {
    bothRefuse(
      compute(`${OUT}\nlet p: array<f32, 1073741824>;`, 'p[0] = 1.;'),
      'TS8002',
      bytes('array<f32, 1073741824>', '4294967296'),
    );
  });

  it('is refused for a list of structs that is above the limit', () => {
    bothRefuse(
      compute(
        `${OUT}\ninterface S { a: array<f32, 1073741823>; }\ndeclare const x: storage<array<S, 2>, "read">;`,
        'out[0] = 1.;',
      ),
      'TS8002',
      bytes('array<S, 2>', '8589934584'),
    );
  });

  it('is refused for a struct that is above the limit although each list is below it', () => {
    bothRefuse(
      compute(
        `${OUT}\ninterface S { a: array<f32, 1073741823>; b: f32; }\ndeclare const x: storage<S, "read">;`,
        'out[0] = 1.;',
      ),
      'TS8002',
      'S takes 4294967296 bytes, and a struct takes at most 4294967295.',
    );
    bothTake(
      compute(
        `${OUT}\ninterface S { a: array<f32, 1073741823>; }\ndeclare const x: storage<S, "read">;`,
        'out[0] = 1.;',
      ),
    );
  });
});

describe('a list above 4294967295 bytes that a constructor call writes', () => {
  it.each([
    ['a local', '', 'const a = array<f32, 2147483647>(); out[0] = a[2];'],
    ['a module constant', 'const C = array<f32, 2147483647>();', 'out[0] = C[2];'],
    ['a nested list', '', 'const a = array<array<f32, 2147483647>, 2>(); out[0] = a[1][2];'],
  ])('is refused with a diagnostic as %s', (_where, decl, body) => {
    bothRefuse(
      compute(`${OUT}\n${decl}`, body),
      'TS8002',
      bytes('array<f32, 2147483647>', '8589934588'),
    );
  });
});

describe('a list whose length an override gives', () => {
  it('is taken in workgroup memory above 65535 elements', () => {
    bothTake(
      compute(
        `${OUT}\nconst N: override<u32> = 70000;\nlet tile: workgroup<array<f32, N>>;`,
        'tile[0] = 1.; out[0] = tile[1];',
      ),
    );
  });
});
