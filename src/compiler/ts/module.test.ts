import { describe, expect, it } from 'bun:test';
import { compileTsSources } from './module.js';
import { compile } from './compile.js';
import { TS_CODES } from './codes.js';
import { keepHelpers } from '../../core/testing/keep-helpers.js';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';

describe('compileTsSources import', () => {
  it('resolves relative named import onto declRef', () => {
    const r = compileTsSources([
      {
        fileName: 'math.ts',
        source: `
          "use typeshade";
          export function square(x: f32): f32 {
            return x * x;
          }
        `,
      },
      {
        fileName: 'app.ts',
        source: `
          "use typeshade";
          import { square } from "./math";
          export function foo(x: f32): f32 {
            return square(x) + 1;
          }
        `,
      },
    ]);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const foo = r.funcs.find((f) => f.name === 'foo');
    expect(foo).toBeTruthy();
    const ret = foo!.body[0];
    expect(ret!.s).toBe('return');
    if (ret!.s === 'return' && ret.expr && ret.expr.op === 'binop' && ret.expr.a.op === 'call') {
      expect(ret.expr.a.fn).toBe('square');
      expect(ret.expr.a.declRef?.name).toBe('square');
    }
    expect(r.wgsl).toMatch(/fn square/);
    expect(r.wgsl).toMatch(/fn foo/);
  });

  it('rejects a missing module', () => {
    const r = compileTsSources([
      {
        fileName: 'app.ts',
        source: `
          "use typeshade";
          import { square } from "./nope";
          export function foo(x: f32): f32 { return square(x); }
        `,
      },
    ]);
    expect(r.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([
      `${TS_CODES.IMPORT} Cannot find the shader module "./nope" (looked for "nope.ts").`,
    ]);
    expect(
      bothHalves(
        `"use typeshade";\nimport { square } from "./nope";\nexport function foo(x: f32): f32 { return square(x); }`,
        { fileName: 'app.ts' },
      ).editor,
    ).toEqual([
      `typeshade ${TS_CODES.IMPORT}: Cannot find the shader module "./nope" (looked for "nope.ts").`,
    ]);
  });
});

describe('compileTsSources syntax errors', () => {
  it('reports a parse error in any file as SYNTAX, naming the file, and lowers nothing', () => {
    const r = compileTsSources([
      {
        fileName: 'math.ts',
        source: `"use typeshade";\nexport function square(x: f32): f32 { return x * x; }`,
      },
      {
        fileName: 'app.ts',
        source: `"use typeshade";\nimport { square } from "./math";\nexport function foo(x: f32): f32 { return square(x; }`,
      },
    ]);
    expect(r.diagnostics.length).toBeGreaterThan(0);
    expect(r.diagnostics.every((d) => d.code === TS_CODES.SYNTAX)).toBe(true);
    expect(r.diagnostics[0]!.fileName).toBe('app.ts');
    expect(r.diagnostics[0]!.line).toBe(3);
    expect(r.funcs).toEqual([]);
    expect(r.wgsl).toBeUndefined();
  });
});

describe('compileTsSources — what the merge carried over', () => {
  it('collects module constants from the entry file and emits them', () => {
    const r = compileTsSources(
      [
        {
          fileName: 'app.ts',
          source: `
          "use typeshade";
          const K: f32 = 2.;
          export function f(x: f32): f32 { return x * K; }
        `,
        },
      ],
      'app.ts',
    );
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.consts.map((c) => c.name)).toEqual(['K']);
    bothTake(
      `"use typeshade";\nconst K: f32 = 2.;\nexport function f(x: f32): f32 { return x * K; }`,
      {
        fileName: 'app.ts',
      },
    );
    expect(r.wgsl).toMatch(/const K/);
  });

  it('runs the statement-level semantic check on every file, not just the entry', () => {
    const r = compileTsSources([
      {
        fileName: 'lib.ts',
        source: `"use typeshade";\nvar loose = 1;\nexport function g(x: f32): f32 { return x; }`,
      },
      {
        fileName: 'app.ts',
        source: `"use typeshade";\nimport { g } from "./lib";\nexport function f(x: f32): f32 { return g(x); }`,
      },
    ]);
    const errors = r.diagnostics.filter((d) => d.category === 'error');
    expect(
      errors.map((d) => d.fileName),
      'a top-level statement in a NON-entry file must still be reported — it was not, before ' +
        'the merge, so the documentation gate accepted in a multi-file fence what it rejects ' +
        'in a single-file one',
    ).toContain('lib.ts');
    bothRefuse(
      `"use typeshade";\nvar loose = 1;\nexport function g(x: f32): f32 { return x; }`,
      'TS8014',
      'Top-level var is not allowed. Use `let` for a per-invocation variable or `const` for a module constant.',
      { fileName: 'lib.ts' },
    );
  });

  it('a top-level let is a module variable in whichever file declares it (Rule 3.9)', () => {
    const lib = {
      fileName: 'lib.ts',
      source: `"use typeshade";\nlet loose = 1;\nexport function g(x: f32): f32 { return x + loose; }`,
    };
    const app = {
      fileName: 'app.ts',
      source: `"use typeshade";\nimport { g } from "./lib";\nexport function f(x: f32): f32 { return g(x); }`,
    };
    for (const entry of ['lib.ts', 'app.ts']) {
      const r = compileTsSources([lib, app], entry);
      expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
      expect(r.wgsl).toContain('var<private> loose: f32 = 1.0;');
    }
  });

  it('reports an entry that is not in the source set', () => {
    const r = compileTsSources(
      [
        {
          fileName: 'app.ts',
          source: `"use typeshade";\nexport function f(x: f32): f32 { return x; }`,
        },
      ],
      'nope.ts',
    );
    expect(
      r.diagnostics.some((d) => /Entry "nope.ts" is not in the source set/.test(d.message)),
    ).toBe(true);
  });
});

describe('compileTsSources keeps the structs and bindings compileTsSource accepts (#74, roadmap 0.5 item 14)', () => {
  const STRUCT = `"use typeshade";

interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}

@vertex export function vs(p: location<0, vec2>): VsOut {
  const o: VsOut = { pos: vec4(p, 0., 1.), uv: p * 0.5 + 0.5 };
  return o;
}
`;
  const TEXTURE = `"use typeshade";
declare const atlas: texture_2d<f32>;
declare const smp: sampler;
@fragment export function fs(uv: location<0, vec2>): vec4 {
  return textureSample(atlas, smp, uv);
}
`;
  const STORAGE = `"use typeshade";
declare const heights: storage<array<f32>, "read_write">;
@compute([64, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  heights[gid.x] = 1.;
}
`;
  const errors = (r: { diagnostics: readonly { category: string; message: string }[] }) =>
    r.diagnostics.filter((d) => d.category === 'error').map((d) => d.message);

  it('compiles the three programs the issue measured, to the WGSL compile() emits', () => {
    for (const source of [STRUCT, TEXTURE, STORAGE]) {
      const multi = compileTsSources([{ fileName: 'x.shade.ts', source }], 'x.shade.ts');
      expect(errors(multi)).toEqual([]);
      const single = compile(source);
      expect(errors(single)).toEqual([]);
      expect(bothTake(source, { fileName: 'x.shade.ts' }).result.wgsl).toBe(multi.wgsl);
      expect(multi.wgsl).toBe(single.wgsl);
    }
  });

  it('reports the structs, bindings and overrides it collected', () => {
    const r = compileTsSources([{ fileName: 'x.shade.ts', source: TEXTURE }]);
    expect(r.bindings.map((b) => [b.name, b.group, b.binding])).toEqual([
      ['atlas', 0, 0],
      ['smp', 0, 1],
    ]);
    const s = compileTsSources([{ fileName: 'x.shade.ts', source: STRUCT }]);
    expect(s.structs.map((d) => d.name)).toEqual(['VsOut']);
  });

  it(
    'a struct declared in one file is the type a function in another file receives',
    keepHelpers(() => {
      const r = compileTsSources(
        [
          {
            fileName: 'types.ts',
            source: `"use typeshade";
interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
export function make(p: vec2): VsOut {
  const o: VsOut = { pos: vec4(p, 0., 1.), uv: p };
  return o;
}
`,
          },
          {
            fileName: 'main.ts',
            source: `"use typeshade";
import { make } from "./types";
@fragment export function fs(p: location<0, vec2>): vec4 {
  const o = make(p);
  return vec4(o.uv, 0., 1.);
}
`,
          },
        ],
        'main.ts',
      );
      expect(errors(r)).toEqual([]);
      expect(r.wgsl).toContain('struct VsOut');
      expect((r.wgsl!.match(/struct VsOut/g) ?? []).length).toBe(1);
      expect(r.wgsl).toContain('make_into(&o, p);');
    }),
  );

  it('numbers the declare bindings of every file in file order, so two firsts do not collide', () => {
    const r = compileTsSources([
      {
        fileName: 'a.ts',
        source: `"use typeshade";
declare const atlas: texture_2d<f32>;
declare const smp: sampler;
export function tap(uv: vec2): vec4 { return textureSample(atlas, smp, uv); }
`,
      },
      {
        fileName: 'b.ts',
        source: `"use typeshade";
declare const lut: texture_2d<f32>;
declare const smp2: sampler;
import { tap } from "./a";
@fragment export function fs(uv: location<0, vec2>): vec4 { return tap(uv) + textureSample(lut, smp2, uv); }
`,
      },
    ]);
    expect(errors(r)).toEqual([]);
    expect(r.bindings.map((b) => [b.name, b.binding])).toEqual([
      ['atlas', 0],
      ['smp', 1],
      ['lut', 2],
      ['smp2', 3],
    ]);
    expect(r.wgsl).toContain('@group(0) @binding(2) var lut: texture_2d<f32>;');
  });

  it('two files that each declare a struct P have two structs, the later one renamed (Rule 3.2)', () => {
    const cls = `class P {\n  x: f32\n}\n`;
    const r = compileTsSources([
      {
        fileName: 'a.ts',
        source: `"use typeshade"\n${cls}export function fa(p: P): f32 { return p.x }\n`,
      },
      {
        fileName: 'b.ts',
        source: `"use typeshade"\n${cls}export function fb(p: P): f32 { return p.x }\n`,
      },
    ]);
    expect(errors(r)).toEqual([]);
    expect(r.wgsl).toContain('struct P {');
    expect(r.wgsl).toContain('struct b_P {');
    expect(r.wgsl).toContain('fn fa(p: P) -> f32');
    expect(r.wgsl).toContain('fn fb(p: b_P) -> f32');
  });

  it('reports two files whose explicit slots collide, in either spelling', () => {
    const r = compileTsSources([
      {
        fileName: 'a.ts',
        source: `"use typeshade"\nconst gain = uniform<f32>(3)\nexport function ga(): f32 { return gain }\n`,
      },
      {
        fileName: 'b.ts',
        source: `"use typeshade"\nconst bias = uniform<f32>({ group: 0, binding: 3 })\nexport function gb(): f32 { return bias }\n`,
      },
    ]);
    expect(r.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([
      `${TS_CODES.UNSUPPORTED} @binding(3) in group 0 is used by "gain" and "bias".`,
    ]);
  });
});
