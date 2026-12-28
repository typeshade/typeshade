// Verifies: Rule 6.3 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { compileModule } from '../../../core/oracle.js';
import { optimizeAt } from '../../../core/passes/opt/index.js';
import { bothTake } from '../../../testing/both-halves.js';

type Kind = 'i32' | 'u32';

const bitsOf = (x: number): string => (x >>> 0).toString(2).padStart(32, '0');

const numberOf = (bits: string, kind: Kind): number => {
  const unsigned = Number.parseInt(bits, 2);
  return kind === 'i32' && unsigned > 2147483647 ? unsigned - 4294967296 : unsigned;
};

const none = (kind: Kind): number => (kind === 'i32' ? -1 : 4294967295);

const ONE: Readonly<Record<string, (x: number, kind: Kind) => number>> = {
  countOneBits: (x) => bitsOf(x).replaceAll('0', '').length,
  countLeadingZeros: (x) => /^0*/.exec(bitsOf(x))![0].length,
  countTrailingZeros: (x) => /0*$/.exec(bitsOf(x))![0].length,
  reverseBits: (x, kind) => numberOf([...bitsOf(x)].reverse().join(''), kind),
  firstTrailingBit: (x, kind) => {
    const at = [...bitsOf(x)].reverse().indexOf('1');
    return at < 0 ? none(kind) : at;
  },
  firstLeadingBit: (x, kind) => {
    const at = bitsOf(x).indexOf(kind === 'i32' && x < 0 ? '0' : '1');
    return at < 0 ? none(kind) : 31 - at;
  },
};

const fieldEnd = (offset: number, count: number): [number, number] => [
  32 - Math.min(offset + count, 32),
  32 - Math.min(offset, 32),
];

const extracted = (x: number, offset: number, count: number, kind: Kind): number => {
  const field = bitsOf(x).slice(...fieldEnd(offset, count));
  if (field === '') return 0;
  return numberOf(field.padStart(32, kind === 'i32' ? field[0]! : '0'), kind);
};

const inserted = (x: number, y: number, offset: number, count: number, kind: Kind): number => {
  const [from, to] = fieldEnd(offset, count);
  const bits = bitsOf(x);
  const field = to === from ? '' : bitsOf(y).slice(-(to - from));
  return numberOf(bits.slice(0, from) + field + bits.slice(to), kind);
};

const EDGES: Readonly<Record<Kind, readonly number[]>> = {
  i32: [0, 1, -1, 2, -8, 255, 252645135, 2147483647, -2147483648],
  u32: [0, 1, 2, 255, 252645135, 2147483647, 2147483648, 4294967288, 4294967295],
};

const FIELDS = [
  [0, 0],
  [0, 3],
  [0, 32],
  [4, 28],
  [31, 1],
  [32, 0],
] as const;

interface Row {
  readonly call: (operand: (x: number) => string) => string;
  readonly value: number;
}

const rowsOf = (kind: Kind): readonly Row[] => [
  ...Object.entries(ONE).flatMap(([fn, reference]) =>
    EDGES[kind].map((x) => ({
      call: (operand: (n: number) => string) => `${fn}(${operand(x)})`,
      value: reference(x, kind),
    })),
  ),
  ...FIELDS.flatMap(([offset, count]) =>
    EDGES[kind].flatMap((x) => [
      {
        call: (operand: (n: number) => string) => `extractBits(${operand(x)}, ${offset}, ${count})`,
        value: extracted(x, offset, count, kind),
      },
      {
        call: (operand: (n: number) => string) =>
          `insertBits(${operand(x)}, ${operand(5)}, ${offset}, ${count})`,
        value: inserted(x, 5, offset, count, kind),
      },
    ]),
  ),
];

const foldedOf = (consts: string): ReadonlyMap<string, unknown> =>
  new Map(
    bothTake(
      `"use typeshade";\n${consts}\nexport function g(): i32 { return 0; }\n`,
    ).result.module.consts.map((c) => [c.name, c.cpuValue]),
  );

function readAll(consts: string, reads: readonly string[], kind: Kind): number[][] {
  const { result } = bothTake(
    `"use typeshade";\n${consts}\nexport function g(i: i32): ${kind} {\n  switch (i) {\n${reads
      .map((read, i) => `    case ${i}: return ${read};`)
      .join('\n')}\n    default: return ${kind}(0);\n  }\n}\n`,
  );
  return (['O0', 'O2'] as const).flatMap((level) => {
    const module = optimizeAt(result.module, level);
    return [compileModule, compileModuleJs].map((make) => {
      const g = make(module).fns['g']!;
      return reads.map((_, i) => g(i) as number);
    });
  });
}

describe('a module constant over a bit builtin holds the value of its type (#2705)', () => {
  for (const kind of ['i32', 'u32'] as const) {
    const rows = rowsOf(kind);
    const want = rows.map((row) => row.value);

    it(`${kind}: each scalar, read itself and through a second constant`, () => {
      const consts = rows
        .map(
          (row, i) =>
            `const K${i}: ${kind} = ${row.call((x) => `${kind}(${x})`)};\nconst L${i}: ${kind} = K${i} ^ 0;`,
        )
        .join('\n');
      for (const name of ['K', 'L'])
        expect(
          readAll(
            consts,
            rows.map((_, i) => `${name}${i}`),
            kind,
          ),
          name,
        ).toEqual([want, want, want, want]);
      const folded = foldedOf(consts);
      for (const name of ['K', 'L'])
        expect(
          rows.map((_, i) => folded.get(`${name}${i}`)),
          name,
        ).toEqual(want);
    });

    it(`${kind}: each vector`, () => {
      const vector = kind === 'i32' ? 'vec2i' : 'vec2u';
      const consts = rows
        .map(
          (row, i) => `const V${i} = ${row.call((x) => `${vector}(${kind}(1), ${kind}(${x}))`)};`,
        )
        .join('\n');
      const got = readAll(
        consts,
        rows.map((_, i) => `V${i}.y`),
        kind,
      );
      expect(got).toEqual([want, want, want, want]);
    });
  }
});

describe('the front end reads the folded value where it needs a number (#2705)', () => {
  it('a case label is the value that the constant holds', () => {
    const { result } = bothTake(`"use typeshade";
const N = extractBits(255, 0, 3);
export function g(x: i32): i32 {
  switch (x) { case N: return 5; default: return 6; }
}
`);
    expect([-1, 7].map((x) => result.eval('g', [x]))).toEqual([5, 6]);
    expect(result.wgsl).toContain('case -1');
  });

  it('a constant of another constant, a shift amount and a loop bound read it', () => {
    const { result } = bothTake(`"use typeshade";
const K = extractBits(6, 0, 3);
const L = K * 2;
export function chained(): i32 { return L; }
export function turns(): i32 {
  let n: i32 = 0;
  for (let i: i32 = K; i < 3; i++) { n += 1; }
  return n;
}
export function shifted(x: i32): i32 { return x << firstLeadingBit(-8); }
`);
    expect(result.eval('chained')).toBe(-4);
    expect(result.eval('turns')).toBe(5);
    expect(result.eval('shifted', [3])).toBe(12);
  });

  it('abs of the i32 minimum is the minimum, as WGSL and the oracle give it', () => {
    const { result } = bothTake(`"use typeshade";
const M: i32 = -2147483648;
const K = abs(M);
export function g(): i32 { return K; }
`);
    expect(result.eval('g')).toBe(-2147483648);
    expect(result.module.consts.find((c) => c.name === 'K')?.cpuValue).toBe(-2147483648);
  });
});
