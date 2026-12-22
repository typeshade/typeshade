// Verifies: Rule 8.8
import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { withSharedApi } from '../../program/session.js';

function typescriptValue(source: string): number {
  const js = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: {
        module: ModuleKind.CommonJS,
        target: ScriptTarget.ES2022,
      },
    }),
  ).outputText;
  const exports: Record<string, () => number> = {};
  new Function('exports', 'f32', 'u32', js)(exports, Math.fround, (v: number) => v >>> 0);
  return exports['f']!();
}

const program = (top: string, body: string): string =>
  `"use typeshade";\n${top}\nexport function f(): f32 {\n  ${body}\n}\n`;

const MODULE = 'let g = [u32(1), u32(2)];';

describe('for-of over xs.slice() iterates a copy (issue #2466, Rule 8.8)', () => {
  const agreeing: readonly (readonly [string, string, string])[] = [
    [
      'a write to a module array in the body',
      MODULE,
      'let s = 0.0; for (const v of g.slice()) { g[1] = u32(9); s += f32(v); } return s;',
    ],
    [
      'a write to a local array in the body',
      '',
      'let a = [u32(1), u32(2)]; let s = 0.0; for (const v of a.slice()) { a[1] = u32(9); s += f32(v); } return s;',
    ],
    [
      'a let element written in the body',
      MODULE,
      'let s = 0.0; for (let v of g.slice()) { v += u32(1); g[1] = u32(9); s += f32(v); } return s + f32(g[1]) * 100.0;',
    ],
    [
      'a write to the module array through a function of the file',
      `${MODULE}\nfunction poke(): void { g[1] = u32(9); }`,
      'let s = 0.0; for (const v of g.slice()) { poke(); s += f32(v); } return s;',
    ],
    [
      'a write that the loop keeps after it ends',
      MODULE,
      'let s = 0.0; for (const v of g.slice()) { g[0] = g[0] + v; s += f32(v); } return s + f32(g[0]) * 10.0;',
    ],
    [
      'a copy without a write in the body',
      MODULE,
      'let s = 0.0; for (const v of g.slice()) { s += f32(v); } return s;',
    ],
    [
      'a copy inside a loop over a copy',
      MODULE,
      'let s = 0.0; for (const v of g.slice()) { for (const w of g.slice()) { g[1] = u32(9); s += f32(w); } s += f32(v) * 10.0; } return s;',
    ],
    [
      'a whole new array assigned to the source in the body',
      '',
      'let a = [u32(1), u32(2)]; let s = 0.0; for (const v of a.slice()) { a = [u32(5), u32(6)]; s += f32(v); } return s;',
    ],
    [
      'a source in parentheses',
      MODULE,
      'let s = 0.0; for (const v of (g.slice())) { g[1] = u32(9); s += f32(v); } return s;',
    ],
    [
      'a loop over a copy as the unbraced body of an outer loop',
      MODULE,
      'let s = 0.0; for (let k = 0; k < 2; k++) for (const v of g.slice()) { g[1] = g[1] + u32(5); s += f32(v); } return s;',
    ],
    [
      'a field of a local object as the source',
      'class Q { a: array<f32, 2> = [1.0, 2.0]; }',
      'const q = new Q(); let s = 0.0; for (const v of q.a.slice()) { q.a[1] = 9.0; s += v; } return s;',
    ],
    [
      'a loop too long to unroll',
      '',
      `let a = [${Array.from({ length: 64 }, (_, i) => `${i}.0`).join(', ')}]; let s = 0.0; for (const v of a.slice()) { a[63] = 1000.0; s += v; } return s;`,
    ],
    [
      'the source itself, which the loop reads in place',
      MODULE,
      'let s = 0.0; for (const v of g) { s += f32(v); } g[1] = u32(9); return s + f32(g[1]);',
    ],
  ];
  for (const [what, top, body] of agreeing) {
    it(`gives what TypeScript gives: ${what}`, () => {
      const source = program(top, body);
      expect(bothTake(source).result.eval('f')).toBe(typescriptValue(source));
    });
  }

  it('copies an array of vectors, which are values', () => {
    const { result } = bothTake(
      program(
        'let h = [vec2f(1.0, 2.0), vec2f(3.0, 4.0)];',
        'let s = 0.0; for (const v of h.slice()) { h[1] = vec2f(9.0, 9.0); h[0].x = 7.0; s += v.x; } return s;',
      ),
    );
    expect(result.eval('f')).toBe(1 + 3);
    expect(result.wgsl ?? '').toMatch(/var _copy\w*: array<vec2<f32>, 2> = h;/);
  });

  it('reads a module copy taken before the loop in WGSL and GLSL', () => {
    const { result } = bothTake(program(MODULE, agreeing[0]![2]));
    const wgsl = result.wgsl ?? '';
    const copy = /var (_copy\w*): array<u32, 2> = g;/.exec(wgsl)?.[1];
    expect(copy).toBeDefined();
    expect(wgsl).toContain(`${copy}[`);
    expect(wgsl).not.toMatch(/= g\[\w+\];/);
    const glsl = result.glsl?.fragment ?? '';
    expect(glsl).toMatch(/uint\[2\] _copy\w* = g;/);
    expect(glsl).not.toMatch(/= g\[\w+\];/);
  });

  it('reads a local copy taken before the loop in WGSL', () => {
    const { result } = bothTake(program('', agreeing[1]![2]));
    expect(result.wgsl ?? '').toMatch(/var _copy\w*: array<u32, 2> = a;/);
  });

  it('takes no copy for the source itself', () => {
    const { result } = bothTake(
      program(MODULE, agreeing.find(([what]) => what.startsWith('the source itself'))![2]),
    );
    expect(result.wgsl ?? '').not.toContain('_copy');
  });

  it('copies a fixed-length storage array before the loop', () => {
    const { result } = bothTake(
      program(
        'declare const buf: storage<array<u32, 2>, "read_write">;',
        'let s = 0.0; for (const v of buf.slice()) { buf[1] = u32(9); s += f32(v); } return s;',
      ),
    );
    expect(result.wgsl ?? '').toMatch(/var _copy\w*: array<u32, 2> = buf;/);
    expect(result.wgsl ?? '').not.toMatch(/= buf\[\w+\];/);
  });

  it('takes no copy of a read-only storage array, which nothing writes', () => {
    for (const size of [4, 64]) {
      const { result } = bothTake(
        program(
          `declare const B: storage<array<f32, ${size}>, "read">;`,
          'let s = 0.0; for (const v of B.slice()) { s += v; } return s;',
        ),
      );
      expect(result.wgsl ?? '').not.toContain('_copy');
      const glsl = result.glsl?.fragment ?? '';
      expect(glsl).toContain('_sfetch(B, ');
      expect(glsl).not.toMatch(/\bB\[/);
    }
  });

  it('takes no copy of a uniform array, which nothing writes', () => {
    const { result } = bothTake(
      program(
        'declare const U: uniform<array<vec4f, 4>>;',
        'let s = 0.0; for (const v of U.slice()) { s += v.x; } return s;',
      ),
    );
    expect(result.wgsl ?? '').not.toContain('_copy');
  });

  it('still refuses the other copies in a for-of head', () => {
    bothRefuse(
      program(
        MODULE,
        'let s = 0.0; for (const v of [...g]) { g[1] = u32(9); s += f32(v); } return s;',
      ),
      'TS8013',
      '"...g" spreads a list into a list, which a shader array does not do: write its elements, g[0], g[1], or g.slice() for a copy of the whole array.',
    );
    bothRefuse(
      program(
        MODULE,
        'let s = 0.0; for (const v of g.map((x) => x)) { g[1] = u32(9); s += f32(v); } return s;',
      ),
      'TS8006',
      'for-of reads its array on every trip, so the array has to be a name: bind it first, `const xs = …; for (const x of xs)`.',
    );
  });

  it('still refuses a copy of an array of objects, which shares its elements', () => {
    bothRefuse(
      program(
        'class P { x = 0.0; constructor(x: f32) { this.x = x; } }',
        'let g = [new P(1.0), new P(2.0)]; let s = 0.0; for (const v of g.slice()) { g[1].x = 9.0; s += v.x; } return s;',
      ),
      'TS8099',
      '"g.slice()" gives a new array of the same objects, each one shared with "g". Sharing the elements of two arrays is not supported yet (change 0142, stage 3). To copy each element, build the new array in a loop.',
    );
  });

  it('still refuses a copy of a runtime-sized array', () => {
    bothRefuse(
      program(
        'declare const buf: storage<array<u32>, "read_write">;',
        'let s = 0.0; for (const v of buf.slice()) { buf[1] = u32(9); s += f32(v); } return s;',
      ),
      'TS8099',
      '".slice" is not one of an array\'s methods here, which are map, forEach, some, every, reduce, fill, findIndex, findLastIndex, indexOf, lastIndexOf, includes and slice() with no argument, which copies it. An array\'s length is fixed, so a change of length is a loop: "for (const x of xs) { … }".',
    );
  });
});
