// Verifies: Rule 12.7, Rule 6.2 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { compileTsSource } from '../compiler/ts/source-file.js';
import { ambientService } from './ambient-fixtures.js';

describe('a square matrix column is its vector in the editor, as in the compiler', () => {
  const bothLayers = (source: string): { compiler: string[]; editor: string[] } => {
    const service = ambientService();
    service.openDocument('a.ts', source);
    return {
      compiler: compile(source)
        .diagnostics.filter((d) => d.category === 'error')
        .map((d) => `${d.code} ${d.message}`),
      editor: service.getDiagnostics('a.ts').map((d) => `${d.source} ${d.code}: ${d.message}`),
    };
  };
  const program = (param: string, returns: string, body: string): string =>
    `"use typeshade";\nexport function f(m: ${param}): ${returns} {\n${body}\n}\n`;

  for (const n of [2, 3, 4] as const) {
    const [swizzle, swizzled] = n === 2 ? ['xy', 'vec2'] : ['xyz', 'vec3'];
    for (const type of [`mat${n}`, `mat${n}x${n}`]) {
      const cases: readonly (readonly [string, string])[] = [
        ['a column read', program(type, 'f32', `  return m[${n - 1}].x;`)],
        ['a column swizzle', program(type, swizzled, `  return m[${n - 1}].${swizzle};`)],
        ['a column write', program(type, type, `  let c = m;\n  c[0] = vec${n}(1.);\n  return c;`)],
      ];
      for (const [what, source] of cases) {
        it(`${what} on a ${type} is clean in both layers`, () => {
          expect(bothLayers(source)).toEqual({ compiler: [], editor: [] });
        });
      }
    }
  }

  it('a column of a mat3<f64> is still refused, by the compiler and by the editor', () => {
    expect(bothLayers(program('mat3<f64>', 'f64', '  return m[0].x;'))).toEqual({
      compiler: ['TS8003 Cannot index mat3x3<f64>.'],
      editor: [
        'typeshade TS8003: Cannot index mat3x3<f64>.',
        "typescript 2339: Property 'x' does not exist on type 'never'.",
      ],
    });
  });

  for (const n of [2, 3, 4] as const) {
    const type = `mat${n}<f64>`;
    it(`transpose and both products on a ${type} are clean in both layers`, () => {
      const source = `"use typeshade";
export function t(m: ${type}): ${type} {
  return transpose(m);
}
export function p(a: ${type}, b: ${type}): ${type} {
  return a * b;
}
export function v(m: ${type}, x: vec${n}f64): vec${n}f64 {
  return m * x;
}
`;
      expect(bothLayers(source)).toEqual({ compiler: [], editor: [] });
    });
  }

  it('a mat4<f64> where a mat4 is declared is refused by both layers', () => {
    const { compiler, editor } = bothLayers(`"use typeshade";
function g(m: mat4): mat4 {
  return m;
}
export function f(m: mat4<f64>): mat4 {
  return g(m);
}
`);
    expect(compiler).toEqual(['TS8003 Argument 1 of "g" type mismatch.']);
    expect(editor.filter((d) => d.startsWith('typescript 2345:'))).toHaveLength(1);
  });
});

describe('an index and a swizzle, as each layer answers them (Rule 12.7)', () => {
  const layers = (body: string): { typescript: string[]; compiler: string[] } => {
    const source = `"use typeshade";\n${body}\n`;
    const service = ambientService();
    service.openDocument('a.ts', source);
    return {
      typescript: service
        .getDiagnostics('a.ts')
        .filter((d) => d.source === 'typescript')
        .map((d) => `TS${d.code} ${d.message.split('\n')[0]!}`),
      compiler: compileTsSource(source)
        .diagnostics.filter((d) => d.category === 'error')
        .map((d) => `${d.code} ${d.message}`),
    };
  };

  const rows: readonly {
    what: string;
    body: string;
    typescript: readonly string[];
    compiler: readonly string[];
  }[] = [
    {
      what: 'a runtime column index on a square matrix',
      body: 'export function f(m: mat4, i: u32): vec4 { return m[i]; }',
      typescript: [],
      compiler: [],
    },
    {
      what: 'a runtime column index on a non-square matrix',
      body: 'export function f(m: mat2x3, i: i32): vec3 { return m[i]; }',
      typescript: [],
      compiler: [],
    },
    {
      what: 'a loop counter as the column index, which TypeScript types number',
      body:
        'export function f(m: mat4): vec4 {\n' +
        '  let s = vec4(0.);\n' +
        '  for (let i = 0; i < 4; i++) {\n' +
        '    s = s + m[i];\n' +
        '  }\n' +
        '  return s;\n' +
        '}',
      typescript: [],
      compiler: [],
    },
    {
      what: 'a lane of a column, by a constant and by a runtime index',
      body: 'export function f(m: mat4, i: u32): f32 { return m[1][2] + m[i].y + m[i][i]; }',
      typescript: [],
      compiler: [],
    },
    {
      what: 'a runtime index on a vector, read and written',
      body:
        'export function f(v: vec4, i: u32): vec4 {\n' +
        '  let w = v;\n' +
        '  w[i] = v[0];\n' +
        '  return w;\n' +
        '}',
      typescript: [],
      compiler: [],
    },
    {
      what: 'a runtime column index on a matrix of doubles',
      body: 'export function f(m: mat4<f64>, i: u32): f32 {\n  const c = m[i];\n  return 0.;\n}',
      typescript: [
        "TS7053 Element implicitly has an 'any' type because expression of type 'u32' can't be used to index type 'mat4<f64>'.",
      ],
      compiler: ['TS8003 Cannot index mat4x4<f64>.'],
    },
    {
      what: 'a runtime lane index on a vector of doubles',
      body: 'export function f(v: vec4f64, i: u32): f64 { return v[i]; }',
      typescript: [
        "TS7053 Element implicitly has an 'any' type because expression of type 'u32' can't be used to index type 'vec4f64'.",
      ],
      compiler: [
        'TS8003 A vec4f64 is indexed by a constant lane, since an emulated double is a pair of ' +
          'hi/lo planes and a lane of it is a swizzle of both; write v.x, v.y or a whole-number index.',
      ],
    },
    {
      what: 'a constant column index past the last column',
      body: 'export function f(m: mat4): vec4 { return m[4]; }',
      typescript: [],
      compiler: ['TS8016 Index 4 is out of range for length 4.'],
    },
    {
      what: 'a constant lane index past the last lane',
      body: 'export function f(v: vec4): f32 { return v[4]; }',
      typescript: [],
      compiler: ['TS8016 Index 4 is out of range for length 4.'],
    },
    {
      what: 'an f32 column index',
      body: 'export function f(m: mat4, j: f32): vec4 { return m[j]; }',
      typescript: [],
      compiler: ['TS8003 Index must be i32 or u32.'],
    },
    {
      what: 'a swizzle in another order',
      body: 'export function f(v: vec2): vec2 { return v.yx; }',
      typescript: [],
      compiler: [],
    },
    {
      what: 'a three-letter swizzle that is not a prefix',
      body: 'export function f(v: vec4): vec3 { return v.zyx; }',
      typescript: [],
      compiler: [],
    },
    {
      what: 'a prefix swizzle of each set',
      body:
        'export function f(v: vec4): vec4 {\n' +
        '  const a = vec4(v.xyz, v.a);\n' +
        '  return vec4(v.rg, a.b, a.w);\n' +
        '}',
      typescript: [],
      compiler: [],
    },
    {
      what: 'a swizzle that mixes the two sets',
      body: 'export function f(v: vec4): vec2 { return v.xg; }',
      typescript: ["TS2339 Property 'xg' does not exist on type 'vec4'."],
      compiler: ['TS8022 .xg mixes xyzw and rgba sets (WGSL forbids, e.g. ".xg").'],
    },
  ];

  for (const row of rows) {
    it(row.what, () => {
      expect<unknown>(layers(row.body)).toEqual({
        typescript: row.typescript,
        compiler: row.compiler,
      });
    });
  }
});
