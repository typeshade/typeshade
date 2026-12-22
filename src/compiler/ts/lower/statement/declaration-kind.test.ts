// Verifies: Rule 8.8, Rule 8.17, Rule 12.4 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { dispatchCompute } from '../../../../core/debug/dispatch.js';
import type { CpuValue } from '../../../../core/cpu-runtime.js';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { load } from '../../../../testing/growing-load.js';

const compute = (body: string): string => `"use typeshade";
declare const xs: storage<array<f32>, "read_write">;
function ap(h: () => f32): f32 { return h(); }
@compute([1]) export function main(): void {
  ${body}
}
`;

const secondName = (name: string): string =>
  `"${name}" is a second name of an object that already has a name, and a function inside ` +
  `this one uses "${name}". A second name that a local function captures is not supported ` +
  `yet (change 0142, stage 2). Use the first name in that function.`;

const madeArray =
  '"out" is an array that this function makes, and a function inside this one uses it, ' +
  'which is not supported yet. Use "out" outside that function.';

const oracle = (source: string): number[] => {
  const halves = bothTake(source);
  const bindings = { xs: [5, 6, 7] } as unknown as Record<string, CpuValue>;
  dispatchCompute(halves.result.module, 'main', 1, bindings);
  return bindings.xs as unknown as number[];
};

describe('a second name of a storage array that a local function uses is refused (Rule 8.8)', () => {
  const cases: readonly (readonly [string, string, string])[] = [
    ['an arrow that reads it', 'const ys = xs; const g = (): f32 => ys[0]; xs[1] = g();', 'ys'],
    ['an arrow handed to a call', 'const ys = xs; xs[1] = ap(() => ys[0]);', 'ys'],
    [
      'a function declaration that reads it',
      'const ys = xs; function g(): f32 { return ys[0]; } xs[1] = g();',
      'ys',
    ],
    [
      'an arrow that writes it',
      'const ys = xs; const g = (): void => { ys[1] = ys[0]; }; g();',
      'ys',
    ],
    [
      'an arrow in a for-of over it',
      'const ys = xs; let s = 0.; for (const y of ys) { const g = (): f32 => y + ys[0]; s += g(); } xs[2] = s;',
      'ys',
    ],
    [
      'a second name of a second name',
      'const ys = xs; const zs = ys; const g = (): f32 => zs[0]; xs[1] = g();',
      'zs',
    ],
  ];
  for (const [name, body, alias] of cases) {
    it(name, () => {
      bothRefuse(compute(body), 'TS8099', secondName(alias));
    });
  }

  it('in a fragment entry, where GLSL reads the binding as a texture', () => {
    bothRefuse(
      `"use typeshade";
declare const xs: storage<array<f32>, "read">;
@fragment export function fs(): vec4 {
  const ys = xs; const g = (): f32 => ys[1]; return vec4(g(), 0., 0., 1.);
}
`,
      'TS8099',
      secondName('ys'),
    );
  });
});

describe('a use that is no capture adds no second diagnostic (Rule 12.4)', () => {
  it('a method of a local class, which is refused itself', () => {
    bothRefuse(
      compute('const ys = xs; class C { get(): f32 { return ys[0]; } } xs[1] = new C().get();'),
      'TS8099',
      'Unsupported statement "class C { get(): f32 { return ys[0]; } }".',
    );
  });

  it('a type that names it', () => {
    bothRefuse(
      compute('const ys = xs; const g = (a: f32): typeof ys[0] => a + 1.; xs[1] = g(2.);'),
      'TS8002',
      'Unsupported type syntax "typeof ys[0]".',
    );
  });
});

describe('the forms next to the refusal keep their meaning (Rule 8.8, Rule 8.17)', () => {
  const typescript = (write: (xs: number[]) => void): number[] => {
    const xs = [5, 6, 7];
    write(xs);
    return xs;
  };

  it('a second name that no local function uses', () => {
    const ys = (xs: number[]): number[] => xs;
    expect(oracle(compute('const ys = xs; xs[1] = ys[0];'))).toEqual(
      typescript((xs) => {
        xs[1] = ys(xs)[0]!;
      }),
    );
    expect(bothTake(compute('const ys = xs; xs[1] = ys[0];')).result.wgsl).toContain(
      '  xs[1] = xs[0];',
    );
  });

  it('a local function that reads the first name', () => {
    expect(oracle(compute('const g = (): f32 => xs[0]; xs[1] = g();'))).toEqual(
      typescript((xs) => {
        const g = (): number => xs[0]!;
        xs[1] = g();
      }),
    );
  });

  it('a local function that writes the first name', () => {
    const source = compute('const g = (): void => { xs[1] = xs[0]; }; g();');
    expect(oracle(source)).toEqual(
      typescript((xs) => {
        xs[1] = xs[0]!;
      }),
    );
    expect(bothTake(source).result.wgsl).toContain('fn main_g() {\n  xs[1] = xs[0];\n}');
  });

  it('a second name read in a fragment entry keeps the GLSL texture fetch', () => {
    const halves = bothTake(`"use typeshade";
declare const xs: storage<array<f32>, "read">;
@fragment export function fs(): vec4 {
  const ys = xs; return vec4(ys[1], 0., 0., 1.);
}
`);
    expect(halves.result.wgsl).toContain('return vec4<f32>(xs[1], 0.0, 0.0, 1.0);');
    expect(halves.result.glsl?.fragment).toContain(
      '_ret = vec4(_sfetch(xs, int(1)), 0.0, 0.0, 1.0);',
    );
  });
});

describe('a made array that a local function uses is refused (Rule 8.17, Rule 8.23)', () => {
  const kernel = (made: string, body: string): string => `"use typeshade";
export function k(n: u32): u32[] {
  const out${made};
  ${body}
  return out;
}
`;

  it('a growing array that an arrow pushes onto', () => {
    bothRefuse(
      kernel(
        ': u32[] = []',
        'const g = (k: u32): void => { out[out.length] = k; }; for (let i: u32 = 0; i < n; i++) { g(i); }',
      ),
      'TS8099',
      madeArray,
    );
  });

  it('a filled array that an arrow writes', () => {
    bothRefuse(
      kernel(
        ' = new Array(n).fill(0)',
        'const g = (i: u32): void => { out[i] = i + 1; }; for (let i: u32 = 0; i < n; i++) { g(i); }',
      ),
      'TS8099',
      madeArray,
    );
  });

  it('a growing array that no local function uses', async () => {
    const source = kernel(
      ': u32[] = []',
      'for (let i: u32 = 0; i < n; i++) { out[out.length] = i; }',
    );
    const halves = bothHalves(source);
    expect(halves.compiler).toEqual([]);
    expect(halves.editor.map((d) => d.slice(0, 26))).toEqual(['typeshade TS8070: This loo']);
    const m = await load(source);
    try {
      const typescript: number[] = [];
      for (let i = 0; i < 3; i++) typescript.push(i);
      expect([...((await m.call.k!(3)) as Uint32Array)]).toEqual(typescript);
    } finally {
      m.dispose();
    }
  });
});
