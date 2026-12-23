import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';

const take = (main: string, files: Record<string, string>): string => {
  const halves = bothTake(`"use typeshade";\n${main}`, {
    compile: { readDocument: (name) => files[name] },
  });
  return halves.result.wgsl!;
};

const reading = (plain: string, body: string, names = 'A'): string =>
  take(`import { ${names} } from "./p";\n${body}`, { 'p.ts': plain });

const written = (body: string): string => take(body, {});

const u32 = (expression: string): string =>
  `export function f(id: u32): u32 {\n  return ${expression};\n}\n`;

const i32 = (expression: string): string =>
  `export function f(): i32 {\n  return ${expression};\n}\n`;

const f32 = (expression: string): string =>
  `export function f(x: f32): f32 {\n  return ${expression};\n}\n`;

describe('a number of a plain file is the literal of its value at each use (Rule 3.9)', () => {
  const layout = 'export const LAYOUT = { shift: 8, mask: (1 << 8) - 1 } as const;';

  it('takes the fields of an object', () => {
    const wgsl = reading(layout, u32('(id >> LAYOUT.shift) & LAYOUT.mask'), 'LAYOUT');
    expect(wgsl).toContain('return ((id >> 8u) & 255u);');
  });

  it('follows the type of each use', () => {
    const plain = 'export const A = 255;';
    expect(reading(plain, u32('id & A'))).toContain('(id & 255u)');
    expect(reading(plain, f32('x * A'))).toContain('(x * 255.0)');
  });

  it('is the whole double where an f64 is wanted (Rule 5.2)', () => {
    const plain =
      'export const A = Math.PI / 180;\nexport const L = { origin: 4294967296.5, n: 16777217 };';
    const f64 = (expression: string): string =>
      `export function f(x: f64): f64 {\n  const start: f64 = ${expression};\n  return x * ${expression} + start;\n}\n`;
    for (const [read, value] of [
      ['A', '0.017453292519943295'],
      ['L.origin', '4294967296.5'],
      ['L.n', '16777217'],
    ] as const) {
      expect(reading(plain, f64(read), 'A, L')).toBe(written(f64(value)));
    }
  });

  it('computes with the meaning of ECMAScript', () => {
    const plain =
      'export enum E { A = 5 }\nexport const A = E.A / 2;\nexport const B = Math.round(2.5);\n' +
      'export const C = 1 << 31;\nexport const D = -1 >>> 0;';
    const wgsl = reading(plain, f32('x * A + x * B + x * C + x * f32(D)'), 'A, B, C, D');
    expect(wgsl).toContain('(x * 2.5)');
    expect(wgsl).toContain('(x * 3.0)');
    expect(wgsl).toContain('(x * -2147483648.0)');
    expect(wgsl).toContain('4294967295');
  });

  it('reads a negative number and a minus zero as the written ones', () => {
    const plain = 'export const A = -5;\nexport const Z = -0;';
    expect(reading(plain, f32('x + Z - A'), 'A, Z')).toBe(written(f32('x + (-0) - (-5)')));
  });

  it('takes a boolean', () => {
    const plain = 'export const A = 2 > 1 && !false;';
    expect(reading(plain, i32('select(0, 1, A)'))).toBe(written(i32('select(0, 1, true)')));
  });

  it('reads a nested field, a quoted key, a bracketed key and a member of an enum', () => {
    const plain =
      'export const A = { n: { "a b": 3, c: 4 } };\nexport enum M { X, Y, Z = Y + 10, W }';
    const wgsl = reading(plain, i32('A.n["a b"] + A.n.c + M.X + M.Z + M.W + M["Y"]'), 'A, M');
    expect(wgsl).toBe(written(i32('3 + 4 + 0 + 11 + 12 + 1')));
  });

  it('reads a constant where it sizes an array, and in a module constant', () => {
    const body = (n: string): string =>
      `const K = ${n} * 2;\nexport function f(i: u32): i32 {\n` +
      `  let a: array<i32, ${n}> = [1, 2, 3];\n  return a[i] + i32(K);\n}\n`;
    const wgsl = reading('export const A = 3;', body('A'));
    expect(wgsl).toBe(written(body('3')));
    expect(wgsl).toContain('array<i32, 3>');
  });

  it('never reports a field that is not read', () => {
    const plain =
      'export const A = { id: "x", f: () => 1, get g() { return 2; }, big: 1n, n: null, ok: 7 };';
    expect(reading(plain, i32('A.ok'))).toContain('return 7;');
  });

  it('reads an enum that holds a string member', () => {
    expect(reading('export enum M { X = "x", Y = 2 }', i32('M.Y'), 'M')).toContain('return 2;');
  });

  it('reads a namespace import of a plain file', () => {
    const wgsl = take(`import * as P from "./p";\n${i32('P.A + P.O.b')}`, {
      'p.ts': 'export const A = 1;\nexport const O = { b: 2 };',
    });
    expect(wgsl).toBe(written(i32('1 + 2')));
  });
});

describe('an array of a plain file is the list of its values', () => {
  it('is indexed at run time, and has a length', () => {
    const wgsl = reading('export const A = [1, 2, 3] as const;', u32('u32(A[id]) + u32(A.length)'));
    const own = `const A = [1, 2, 3];\n${u32('u32(A[id]) + u32(3)')}`;
    expect(wgsl).toBe(written(own));
  });

  it('is all float-written when it holds a fraction', () => {
    const wgsl = reading('export const A = [1, 2.5];', u32('u32(A[id])'));
    expect(wgsl).toContain('array<f32, 2>(1.0, 2.5)');
  });

  it('is passed where an array of its length is wanted', () => {
    const body = `function g(a: array<i32, 3>): i32 {\n  return a[0];\n}\n${i32('g(A)')}`;
    for (const assertion of ['', ' as const']) {
      expect(reading(`export const A = [1, 2, 3]${assertion};`, body)).toContain('array<i32, 3>');
    }
  });

  it('is a field of an object', () => {
    const wgsl = reading('export const A = { w: [4, 5] };', u32('u32(A.w[id])'));
    expect(wgsl).toContain('const A_w: array<f32, 2> = array<f32, 2>(4.0, 5.0);');
  });

  it('keeps its name apart from a declaration of the shader', () => {
    const wgsl = take(
      `import { A } from "./p";\nimport { g } from "./q";\n${u32('u32(A[id]) + g()')}`,
      {
        'p.ts': 'export const A = [1, 2];',
        'q.ts': '"use typeshade";\nconst A = 9;\nexport function g(): u32 {\n  return A;\n}\n',
      },
    );
    expect(wgsl).toContain('const a_A: array<f32, 2>');
    expect(wgsl).toContain('const A: f32 = 9.0;');
  });
});

describe('what a value is computed from', () => {
  it('takes operators, conditionals, spreads, destructuring and Math', () => {
    const plain =
      'const base = { a: 2, list: [1, 2] } as const;\n' +
      'export const { a, list: [first, second = 9] } = base;\n' +
      'const more = { ...base, b: a ** 3, c: [...base.list, 3] };\n' +
      'export const A = more.b + (a > 1 ? Math.max(...more.c) : 0) + (null ?? 1) + Math.imul(3, 4);\n' +
      'export const B = `${a}` === "2" && typeof a === "number" ? first + second : 0;\n' +
      'export const C = (a satisfies number) + (base.list.length as number) + Math.PI * 0;';
    const wgsl = reading(plain, i32('A + B + C + a'), 'A, B, C, a');
    expect(wgsl).toBe(written(i32('24 + 3 + 4 + 2')));
  });

  it('follows another constant, a re-export and a default export between plain files', () => {
    const wgsl = take(`import { A, B, C, ns } from "./p";\n${i32('A + B + C + ns.D')}`, {
      'p.ts':
        'import D from "./d";\nimport * as all from "./q";\nexport { X as A } from "./q";\n' +
        'export * from "./r";\nexport * as ns from "./s";\nexport const C = D + all.X;',
      'd.ts': 'export default 100;',
      'q.ts': 'export const X = 1;',
      'r.ts': 'export const B = 2;',
      's.ts': 'export const D = 4;',
    });
    expect(wgsl).toBe(written(i32('1 + 2 + 101 + 4')));
  });

  it('runs no other statement, and reads no import that no constant reads', () => {
    const plain =
      'import "./gone";\nimport { nothing } from "./missing";\ndocument.title = "x";\n' +
      'export function f() { return nothing; }\nexport const A = 1;';
    expect(reading(plain, i32('A'))).toContain('return 1;');
  });

  it('reads across a cycle of files where the host has declared the value', () => {
    const wgsl = take(`import { A } from "./a";\n${i32('A')}`, {
      'a.ts': 'import { B } from "./b";\nexport const A = B + 1;',
      'b.ts': 'import "./a";\nexport const B = 1;',
    });
    expect(wgsl).toContain('return 2;');
  });

  it('tries the written .js where there is no .ts', () => {
    const wgsl = take(`import { A } from "./p.js";\n${i32('A')}`, {
      'p.js': 'export * from "./q.js";',
      'q.js': 'export const A = 7;',
    });
    expect(wgsl).toContain('return 7;');
  });

  it('reads a file of a package', () => {
    const wgsl = take(`import { A } from "lib";\nimport { B } from "lib/b.js";\n${i32('A + B')}`, {
      'node_modules/lib/package.json': '{"name":"lib","exports":{".":"./i.js","./b.js":"./b.js"}}',
      'node_modules/lib/i.js': 'export const A = 7;',
      'node_modules/lib/b.js': 'export const B = 8;',
    });
    expect(wgsl).toBe(written(i32('7 + 8')));
  });

  it('serves a shader module that another imports', () => {
    const wgsl = take(`import { g } from "./q";\n${i32('g()')}`, {
      'p.ts': 'export const A = 5;',
      'q.ts':
        '"use typeshade";\nimport { A } from "./p";\nexport const K = A;\n' +
        'export function g(): i32 {\n  return K + A;\n}\n',
    });
    expect(wgsl).toContain('5');
  });
});

describe('the editor reads an imported constant', () => {
  it('gives its TypeScript hover', () => {
    const halves = bothTake(
      '"use typeshade";\nimport { LAYOUT } from "./p";\n' + u32('id & LAYOUT.mask'),
      { compile: { readDocument: () => 'export const LAYOUT = { mask: 255 } as const;' } },
    );
    expect(halves.hover('LAYOUT.mask')).toContain('LAYOUT');
    expect(halves.hover('mask;')).toContain('255');
  });
});

describe('the editor hover on an imported constant (Rule 12.7)', () => {
  const source = '"use typeshade";\nimport { LAYOUT } from "./p";\n' + u32('id >> LAYOUT.shift');
  const files: Record<string, string> = {
    'p.ts': 'export const LAYOUT = { shift: 8 } as const;',
  };

  it('shows the declaration that the plain file holds', () => {
    const halves = bothTake(source, { compile: { readDocument: (name) => files[name] } });
    expect(halves.hover('LAYOUT.shift')).toContain('const LAYOUT: {\n    readonly shift: 8;');
    expect(halves.hover('shift;')).toContain('(property) shift: 8');
  });
});
