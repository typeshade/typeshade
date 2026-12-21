import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { emitModuleAt } from '../../core/backends/wgsl.js';
import { compileModule } from '../../core/oracle.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';

const I32_MIN = -2147483648;

interface Case {
  readonly name: string;
  readonly type: 'u32' | 'i32';
  readonly consts?: string;
  readonly stmts?: string;
  readonly ret: string;
  readonly wgsl: string;
  readonly refused: readonly string[];
  readonly value: (x: number) => number;
}

const KV = 'const V = vec4(-1., 3., -3., 4294967296.);';
const KS = 'const S = vec2(0.5, -2.);';

const CASES: readonly Case[] = [
  {
    name: 'a divisor the optimizer folds to zero: x - x',
    type: 'u32',
    ret: '7 / (x - x)',
    wgsl: 'return 7u;',
    refused: ['/ 0u'],
    value: () => 7,
  },
  {
    name: 'a remainder by x ^ x',
    type: 'u32',
    ret: '7 % (x ^ x)',
    wgsl: 'return 0u;',
    refused: ['% 0u'],
    value: () => 0,
  },
  {
    name: 'a divisor x * 0',
    type: 'i32',
    ret: 'x / (x * 0)',
    wgsl: 'return x;',
    refused: ['/ 0)'],
    value: (x) => x,
  },
  {
    name: 'a module constant shifted into its sign bit',
    type: 'i32',
    consts: 'const S: i32 = 3;',
    ret: 'x + (S << 31)',
    wgsl: 'return (x + -2147483648);',
    refused: ['S << 31u'],
    value: (x) => (x + I32_MIN) | 0,
  },
  {
    name: 'a shift amount the optimizer folds past 31',
    type: 'u32',
    ret: 'x << ((x - x) + 33)',
    wgsl: 'return (x << 1u);',
    refused: ['<< 33u'],
    value: (x) => (x << 1) >>> 0,
  },
  {
    name: 'clamp bounds the optimizer folds to constants that cross',
    type: 'u32',
    ret: 'clamp(x, (x - x) + 5, (x - x) + 2)',
    wgsl: 'return min(max(x, 5u), 2u);',
    refused: ['clamp(x, 5u, 2u)'],
    value: () => 2,
  },
  {
    name: 'a select on a literal between constants, as a divisor',
    type: 'u32',
    ret: 'x / (true ? u32(0) : u32(1))',
    wgsl: 'return x;',
    refused: ['select(1u, 0u, true)'],
    value: (x) => x,
  },
  {
    name: 'a sum of i32 literals past the type',
    type: 'i32',
    ret: 'x + (i32(2147483647) + i32(1))',
    wgsl: 'return (x + -2147483648);',
    refused: ['2147483647 + 1'],
    value: (x) => (x + I32_MIN) | 0,
  },
  {
    name: "a float constant's conversion to u32, moved into a divisor by const-prop",
    type: 'u32',
    stmts: 'const k: f32 = -0.25;',
    ret: 'x / u32(k)',
    wgsl: 'return x;',
    refused: ['u32(-0.25)'],
    value: (x) => x,
  },
  {
    name: "a module float constant's conversion to u32, as a divisor",
    type: 'u32',
    consts: 'const K: f32 = 0.5;',
    ret: 'x % u32(K)',
    wgsl: 'return 0u;',
    refused: ['% u32(K)'],
    value: () => 0,
  },
  {
    name: 'a negative i32 constant converted to u32',
    type: 'u32',
    stmts: 'const n: i32 = -1;',
    ret: 'x + u32(n)',
    wgsl: 'return (x + 4294967295u);',
    refused: ['u32(-1)'],
    value: (x) => (x + 4294967295) >>> 0,
  },
  {
    name: 'a component of a module vector constant that converts to a u32 0, as a divisor (#578)',
    type: 'u32',
    consts: KV,
    ret: 'x / u32(V.x)',
    wgsl: 'return x;',
    refused: ['u32(V.x)'],
    value: (x) => x,
  },
  {
    name: 'a component of a module vector constant, saturating to 0, as a remainder',
    type: 'u32',
    consts: KV,
    ret: 'x % u32(V.z)',
    wgsl: 'return 0u;',
    refused: ['u32(V.z)'],
    value: () => 0,
  },
  {
    name: 'a module vector constant converted to a u32 vector, as a divisor',
    type: 'u32',
    consts: KV,
    ret: 'x / vec2u(V.xz).x',
    wgsl: 'return x;',
    refused: ['vec2<u32>(V.xz)'],
    value: (x) => x,
  },
  {
    name: 'a module float constant past the range, as a shift amount',
    type: 'u32',
    consts: KV,
    ret: 'x << u32(V.w)',
    wgsl: 'return (x << 0u);',
    refused: ['u32(V.w)'],
    value: (x) => x,
  },
  {
    name: 'the sign of a module float constant converted to i32, as a divisor',
    type: 'i32',
    consts: KS,
    ret: 'x / sign(i32(S.x))',
    wgsl: 'return x;',
    refused: ['sign(i32(S.x))'],
    value: (x) => x,
  },
  {
    name: 'the sign of a module float constant converted to i32, as a remainder',
    type: 'i32',
    consts: KS,
    ret: 'x % sign(i32(S.x))',
    wgsl: 'return 0;',
    refused: ['sign(i32(S.x))'],
    value: () => 0,
  },
  {
    name: 'u32() of a select of abstract integers on a condition Tint folds (#1291)',
    type: 'u32',
    consts: 'const KB = 1 | 2;',
    ret: 'x + u32(select(~6, 3, 0 >= KB))',
    wgsl: 'return (x + select(4294967289u, 3u, (0 >= KB)));',
    refused: ['u32(select(-7'],
    value: (x) => (x + 4294967289) >>> 0,
  },
  {
    name: 'the complement of a builtin over written integers, converted to u32 (issue 1261)',
    type: 'u32',
    ret: 'x + u32(~min((9 | 0), 5))',
    wgsl: 'return (x + 4294967290u);',
    refused: ['u32(~5)'],
    value: (x) => (x + 4294967290) >>> 0,
  },
];

const sourceOf = (c: Case): string => `"use typeshade";
${c.consts ?? ''}
export function f(x: ${c.type}): ${c.type} {
  ${c.stmts ?? ''}
  return ${c.ret};
}
`;

const returnLine = (wgsl: string): string =>
  wgsl
    .split('\n')
    .find((l) => l.includes('return'))!
    .trim();

const INPUTS = { u32: [0, 1, 7, 4294967295], i32: [0, 1, -7, I32_MIN, 2147483647] };

describe('compile() emits no constant expression Tint refuses (#368)', () => {
  for (const c of CASES) {
    it(c.name, () => {
      const source = sourceOf(c);
      const r = compile(source, { fileName: 'm.shade.ts' });
      expect(r.diagnostics).toEqual([]);
      expect(returnLine(r.wgsl!)).toBe(c.wgsl);
      for (const level of ['O0', 'O1', 'O2'] as const) {
        const wgsl = emitModuleAt(r.module, level);
        for (const spelling of c.refused) expect(wgsl, level).not.toContain(spelling);
      }
      const f = compileModule(r.module).fns.f!;
      for (const x of INPUTS[c.type]) expect(f(x as never), `f(${x})`).toBe(c.value(x));

      const service = createTypeshadeLanguageService();
      service.openDocument('m.shade.ts', source);
      expect(service.getDiagnostics('m.shade.ts')).toEqual([]);
    });
  }

  it('the neighbours Tint accepts keep their spelling', () => {
    const kept = [
      ['i32', 'const S: i32 = 2147483647;', 'x + (S + 1)', 'return (x + (S + 1));'],
      ['i32', 'const S: i32 = 3;', 'x + S * 1000000000', 'return (x + (S * 1000000000));'],
      ['i32', 'const S: i32 = -1;', 'x + (S << 31)', 'return (x + (S << 31u));'],
      ['u32', 'const S: u32 = 1;', 'x + (S << 31)', 'return (x + (S << 31u));'],
      ['u32', 'const N: i32 = -1;', 'x + u32(N)', 'return (x + u32(N));'],
      ['u32', KV, 'x / u32(V.y)', 'return (x / u32(V.y));'],
      ['u32', KV, 'x / u32(V.w)', 'return (x / u32(V.w));'],
      ['i32', KV, 'x / i32(V.w)', 'return (x / i32(V.w));'],
      ['u32', KV, 'x << u32(V.x)', 'return (x << u32(V.x));'],
      ['u32', KV, 'x + u32(V.z)', 'return (x + u32(V.z));'],
      ['u32', KV, 'x / vec2u(V.yw).x', 'return (x / vec2<u32>(V.yw).x);'],
      ['i32', KS, 'x / sign(i32(S.y))', 'return (x / sign(i32(S.y)));'],
    ] as const;
    for (const [type, consts, ret, line] of kept) {
      const r = compile(
        sourceOf({ name: '', type, consts, ret, wgsl: '', refused: [], value: () => 0 }),
        {
          fileName: 'm.shade.ts',
        },
      );
      expect(r.diagnostics).toEqual([]);
      for (const level of ['O0', 'O1', 'O2'] as const)
        expect(returnLine(emitModuleAt(r.module, level)), `${ret} at ${level}`).toBe(line);
    }
  });

  it('a fragment entry: both targets get the run-time answer', () => {
    const source = `"use typeshade";
class P { k: u32; s: i32; }
declare const p: uniform<P>;
const S: i32 = 3;
@fragment export function fs(): vec4 {
  const k = p.k;
  const a = 7 / (k - k);
  const b = p.s + (S << 31);
  return vec4(f32(a), f32(b), f32(clamp(k, (k - k) + 5, (k - k) + 2)), 1.);
}
`;
    const r = compile(source, { fileName: 'm.shade.ts' });
    expect(r.diagnostics).toEqual([]);
    for (const text of [r.wgsl!, r.glsl!.fragment]) {
      expect(text).toContain(' a = 7u;');
      expect(text).toContain(' b = (p.s + -2147483648);');
      expect(text).toContain('min(max(k, 5u), 2u)');
    }
    const service = createTypeshadeLanguageService();
    service.openDocument('m.shade.ts', source);
    expect(service.getDiagnostics('m.shade.ts')).toEqual([]);
  });
});

describe('a divisor that is a converted float constant (#578)', () => {
  const program = (ret: string, type: 'u32' | 'i32' = 'u32'): string =>
    sourceOf({ name: '', type, ret, wgsl: '', refused: [], value: () => 0 });

  function verdicts(source: string): { compiler: string[]; editor: string[] } {
    const service = createTypeshadeLanguageService();
    service.openDocument('m.shade.ts', source);
    return {
      compiler: compile(source, { fileName: 'm.shade.ts' })
        .diagnostics.filter((d) => d.category === 'error')
        .map((d) => `${d.code} ${d.message}`),
      editor: service.getDiagnostics('m.shade.ts').map((d) => `${String(d.code)} ${d.message}`),
    };
  }

  it('a literal that saturates to 0 is refused where the front end sees it, in both halves', () => {
    for (const ret of ['x / u32(-1.)', 'x % u32(-1.)', 'x / u32(-3)']) {
      const { compiler, editor } = verdicts(program(ret));
      expect(compiler, ret).toHaveLength(1);
      expect(compiler[0], ret).toContain('is out of range: a u32 holds 0 to 4294967295');
      expect(editor, ret).toEqual(compiler);
    }
  });

  it('its neighbours compile, in both halves, and the oracle gives WGSL its answers', () => {
    const neighbours = [
      ['u32', 'x / u32(3.)', 'return (x / 3u);', (x: number) => Math.trunc(x / 3)],
      ['i32', 'x / i32(-1.)', 'return (x / -1);', (x: number) => -x | 0],
    ] as const;
    for (const [type, ret, line, value] of neighbours) {
      const source = program(ret, type);
      expect(verdicts(source), ret).toEqual({ compiler: [], editor: [] });
      const r = compile(source, { fileName: 'm.shade.ts' });
      expect(returnLine(r.wgsl!), ret).toBe(line);
      const f = compileModule(r.module).fns.f!;
      for (const x of INPUTS[type]) expect(f(x as never), `${ret} at ${x}`).toBe(value(x));
    }
  });

  it('a fragment entry: both targets get the run-time answer for a converted constant', () => {
    const source = `"use typeshade";
class P { k: u32; }
declare const p: uniform<P>;
${KV}
@fragment export function fs(): vec4 {
  const k = p.k;
  const a = k / u32(V.x);
  const b = k % u32(V.z);
  const c = k << u32(V.w);
  return vec4(f32(a), f32(b), f32(c), 1.);
}
`;
    const r = compile(source, { fileName: 'm.shade.ts' });
    expect(r.diagnostics).toEqual([]);
    for (const text of [r.wgsl!, r.glsl!.fragment]) {
      expect(text).toContain(' a = k;');
      expect(text).toContain(' b = 0u;');
      expect(text).toContain(' c = (k << 0u);');
      expect(text).not.toContain('u32(V.');
    }
    const service = createTypeshadeLanguageService();
    service.openDocument('m.shade.ts', source);
    expect(service.getDiagnostics('m.shade.ts')).toEqual([]);
  });
});

describe('an integer vector the optimizer folds to zero (#370)', () => {
  it('is a constructor of zeros both targets spell, and the editor accepts the program', () => {
    const source = `"use typeshade";
declare const data: storage<array<u32>, "read_write">;
function sum2(z: vec2u): u32 { let s: u32 = 0; for (let i: u32 = 0; i < 2; i++) { s += z[i]; } return s; }
@compute([1, 1, 1]) export function main(): void {
  const v = vec2u(data[0], data[2]);
  data[1] = sum2(v - v) + sum2(v ^ v) + sum2(v * 0);
}
`;
    const r = compile(source, { fileName: 'm.shade.ts' });
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('vec2<u32>(0u, 0u)');
    const service = createTypeshadeLanguageService();
    service.openDocument('m.shade.ts', source);
    expect(service.getDiagnostics('m.shade.ts')).toEqual([]);
  });
});
