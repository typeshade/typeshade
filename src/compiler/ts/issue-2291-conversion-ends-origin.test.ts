// Verifies: Rule 5.1 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';

const USE = '"use typeshade";\n';

const unpack = (
  hq: string,
  use: string,
): string => `${USE}declare const cards: storage<array<vec4u>>;
@vertex
export function vs(vi: builtin<"vertex_index">): builtin<"position"> {
  const rec = cards[vi];
  const hq = ${hq};
  ${use}
  return vec4(hq * m, 0., 1.);
}
`;

const MASKED = 'vec2(f32(rec.x & 255), f32(rec.y & 255)) / 255.';
const MAX = 'const m = max(hq.x, hq.y);';

const ISSUE_2292 = `${USE}declare const cards: storage<array<vec4u>>;
function hashU(x: u32): f32 {
  return f32(x >> 8) / 16777216.;
}
@vertex
export function vs(vi: builtin<"vertex_index">): builtin<"position"> {
  const rec = cards[vi];
  const half = vec2(0.5, 0.25) * f32(vi);
  const rnd = hashU(vi);
  const reps = max(half + rnd, vec2(1.));
  const mean = f32(rec.x & 15) / 16.;
  const per = reps / (half * 2.);
  let k = 1.;
  if (rnd >= mean) { k = 0.; }
  return vec4(per * k, 0., 1.);
}
`;

const change = (from: string, to: string): string => {
  if (!ISSUE_2292.includes(from)) throw new Error(`"${from}" is not in the issue program`);
  return ISSUE_2292.replace(from, to);
};

describe('a written conversion ends the origin of its bits (Rule 5.1, #2291)', () => {
  const rows: readonly (readonly [string, string])[] = [
    ['as written', unpack(MASKED, MAX)],
    ['min in place of max', unpack(MASKED, 'const m = min(hq.x, hq.y);')],
    [
      'a scale by 0.5 in place of the division',
      unpack('vec2(f32(rec.x & 255), f32(rec.y & 255)) * 0.5', MAX),
    ],
    [
      'the bits come from the parameter',
      unpack('vec2(f32(vi & 255), f32((vi >> 8) & 255)) / 255.', MAX),
    ],
    ['a shift in place of the mask', unpack('vec2(f32(rec.x >> 8), f32(rec.y >> 8)) / 255.', MAX)],
    ['no mask', unpack('vec2(f32(rec.x), f32(rec.y)) / 255.', MAX)],
    ['no scale', unpack('vec2(f32(rec.x & 255), f32(rec.y & 255))', MAX)],
    ['the sum in place of max', unpack(MASKED, 'const m = hq.x + hq.y;')],
    ['a typed vec2f constructor', unpack('vec2f(f32(rec.x & 255), f32(rec.y & 255)) / 255.', MAX)],
    [
      'a typed constructor with an argument',
      unpack('vec2<f32>(f32(rec.x & 255), f32(rec.y & 255)) / 255.', MAX),
    ],
    ['i32 conversions', unpack('vec2(f32(i32(rec.x & 255)), f32(i32(rec.y >> 8))) / 255.', MAX)],
  ];
  it.each(rows)('both halves take: %s', (_name, source) => {
    bothTake(source);
  });

  it('takes the annotated form', () => {
    bothTake(unpack(MASKED, MAX).replace('const hq =', 'const hq: vec2 ='));
  });

  it('compiles the issue program on the CPU oracle with the float values', () => {
    const source = `${USE}export function t(x: u32, y: u32): f32 {
  const hq = vec2(f32(x & 255), f32(y & 255)) / 255.;
  const m = max(hq.x, hq.y);
  return m + hq.x;
}
`;
    const { result } = bothTake(source);
    const cpu = compileModule(result.module, { precision: 'f32' });
    const t = cpu.fns['t'] as (x: number, y: number) => number;
    const unit = (n: number): number => Math.fround(n / 255);
    expect(t(0x1ff, 7)).toBe(Math.fround(Math.max(unit(255), unit(7)) + unit(255)));
    expect(t(3, 0x2fa)).toBe(Math.fround(Math.max(unit(3), unit(250)) + unit(3)));
    expect(result.wgsl).toContain('f32((x & 255u))');
  });
});

describe('a written conversion ends the origin of its bits (Rule 5.1, #2292)', () => {
  const MEAN = 'const mean = f32(rec.x & 15) / 16.;';
  const REPS = 'const reps = max(half + rnd, vec2(1.));';
  const rows: readonly (readonly [string, string])[] = [
    ['as written', ISSUE_2292],
    ['no division', change(MEAN, 'const mean = f32(rec.x & 15);')],
    ['a scale in place of the division', change(MEAN, 'const mean = f32(rec.x & 15) * 0.0625;')],
    ['mean annotated', change(MEAN, 'const mean: f32 = f32(rec.x & 15) / 16.;')],
    ['reps annotated', change(REPS, 'const reps: vec2 = max(half + rnd, vec2(1.));')],
    ['rnd annotated', change('const rnd = hashU(vi);', 'const rnd: f32 = hashU(vi);')],
    ['no mask', change(MEAN, 'const mean = f32(rec.x) / 16.;')],
    ['the bits come from the parameter', change(MEAN, 'const mean = f32(vi & 15) / 16.;')],
    ['no max', change(REPS, 'const reps = half + rnd;')],
    [
      'select in place of the if',
      change(
        'let k = 1.;\n  if (rnd >= mean) { k = 0.; }',
        'const k = select(1., 0., rnd >= mean);',
      ),
    ],
    ['the comparison removed', change('if (rnd >= mean) { k = 0.; }', '')],
  ];
  it.each(rows)('both halves take: %s', (_name, source) => {
    bothTake(source);
  });
});

describe('a conversion of a tree whose readings differ stays refused (Rule 5.1)', () => {
  const sentence = (text: string, bits: string, value: string): string =>
    `"${text}" is ${bits} on its u32 bits and ${value} in TypeScript, so the "f32()" does not say which value it means. Write "i32(${text})" for the i32 value.`;

  it('refuses the f32() of a signed tree, and the taint past a conversion does not hide it', () => {
    const source = `${USE}export function t(vi: u32): f32 {
  const a = 0xF0000000 | 0;
  const b = f32(a + 1) / 16.;
  return b;
}
`;
    bothRefuse(source, 'TS8003', sentence('a + 1', '4026531841', '-268435455'));
  });
});

describe('a list form that converts nothing ends no origin (Rule 5.1)', () => {
  const unproved = (position: string, spelling: string, kind: string): string =>
    `The compiler cannot prove that the u32 bits and the TypeScript value of "r[0]" agree, so the "${position}" does not say which value it means. Write "${spelling}(r[0])" for the ${kind} value.`;
  const program = (use: string, element = 'array<u32, 2>(a, 1)', a = '0xF0000000 | 0'): string =>
    `${USE}export function t(vi: u32): f32 {
  const a = ${a};
  const r = ${element};
  ${use}
}
`;

  it('refuses a comparison of the first element of an array<u32, 2>', () => {
    bothRefuse(
      program('let k = 1.;\n  if (r[0] > vi) { k = 0.; }\n  return k;'),
      'TS8003',
      unproved('>', 'u32', 'u32'),
    );
  });

  it('refuses a division of the first element, under an f32(), and names no truncating edit (#1446)', () => {
    bothRefuse(
      program('return f32(r[0] / 7);'),
      'TS8003',
      'The compiler cannot prove that the u32 bits and the TypeScript value of "r[0]" agree, so ' +
        'the "/" does not say which value it means.',
    );
  });

  it('refuses a max() over the first element', () => {
    bothRefuse(program('return f32(max(r[0], vi));'), 'TS8003', unproved('max', 'u32', 'u32'));
  });

  it('refuses an array<i32, 2> over a signed tree under an f32()', () => {
    bothRefuse(
      program('return f32(r[0]);', 'array<i32, 2>(a0 + a0, 1)', '5 | 0').replace(
        'const a =',
        'const a0 =',
      ),
      'TS8003',
      unproved('f32()', 'i32', 'i32'),
    );
  });
});

describe('a /= says its mistake once (Rule 5.1, Rule 12.4, #2301)', () => {
  const MISMATCH =
    'Type mismatch: cannot /= u32 and f32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).';
  const divide = (helper: string, call: string): string => `${USE}${helper}
export function t(ii: i32, vi: u32): f32 {
  let s = vi;
  s /= ${call};
  return f32(s);
}
`;

  it('refuses an integer divided by a call whose result is a fixed f32 as a mismatch only', () => {
    bothRefuse(divide('function lh() {\n  return f32(5 | 0) / 2;\n}', 'lh()'), 'TS8003', MISMATCH);
  });

  it('refuses it so when the function is imported', () => {
    const lib = `${USE}export function lh() {\n  return f32(5 | 0) / 2;\n}\n`;
    const options = {
      fileName: 'main.shade.ts',
      compile: { readDocument: (uri: string) => (uri.includes('lib.shade') ? lib : undefined) },
    };
    bothRefuse(divide('import { lh } from "./lib.shade";', 'lh()'), 'TS8003', MISMATCH, options);
  });

  it('keeps the refusal of a call whose callers decide its result', () => {
    bothRefuse(
      divide('function g() {\n  return 2;\n}', 'g()'),
      'TS8003',
      '"s" is an integer by inference, and no operand of "s /= g()" has a declared type, so the "/=" does not say which division it is. Declare "s" with i32 or u32 to choose the division.',
    );
  });

  it('says the /= of two integers by inference once, without the mismatch of the operator', () => {
    bothRefuse(
      divide('function g(a: i32) {\n  return a;\n}', 'g(ii)'),
      'TS8003',
      '"s" is an integer by inference, and no operand of "s /= g(ii)" has a declared type, so the "/=" does not say which division it is. Declare "s" with i32 or u32 to choose the division.',
    );
  });
});

describe('the amount of a shift assignment asks an integer (Rule 5.1, #2301)', () => {
  it('names the integer edit of a quotient that a >>= reads, and offers no f32 wrap', () => {
    const source = `${USE}export function t(ii: i32): i32 {
  let a = ii;
  a >>= (5 | 0) / 2;
  return a;
}
`;
    bothRefuse(source, 'TS8003', [
      'The compiler cannot prove that the u32 bits and the TypeScript value of "a" agree, so the ">>=" does not say which value it means. Write "let a: i32 = ii" for the i32 value.',
      '"5 | 0" is an integer by its bit operator, and no operand of "(5 | 0) / 2" has a declared type, so the "/" does not say which division it is. Write "i32(5 | 0) / 2" for the integer division.',
    ]);
  });
});

describe('a float peer of a refused comparison takes no origin (Rule 5.1, Rule 12.4, #2292)', () => {
  const program = (mean: string, rnd = 'f * 2.'): string => `${USE}function hashU(x: f32): f32 {
  return x * 0.5;
}
export function t(f: f32): f32 {
  const half = vec2(0.5, 0.25) * f;
  const rnd = ${rnd};
  const reps = max(half + rnd, vec2(1.));
  ${mean}
  const per = reps / (half * 2.);
  let k = 1.;
  if (rnd >= mean) { k = 0.; }
  return per.x * k;
}
`;
  const BIT =
    '"mean" is an integer by its bit operator, and this position takes an f32. Write "f32(mean)" for the float value.';

  it.each(['f * 2.', 'f', 'hashU(f)', 'f32(3)', 'max(f, 2.)'])(
    'refuses the integer at the comparison only, with rnd = %s',
    (rnd) => {
      bothRefuse(program('const mean = 1 | 2;', rnd), 'TS8003', BIT);
    },
  );

  it('refuses the division of a tree once', () => {
    bothRefuse(
      program('const mean = (3 | 4) / 2;'),
      'TS8003',
      '"3 | 4" is an integer by its bit operator, and no operand of "(3 | 4) / 2" has a declared type, so the "/" does not say which division it is. Write "f32(3 | 4) / 2" for the float division.',
    );
  });

  it('refuses a bit operator over a let once', () => {
    bothRefuse(
      program('let a = 3;\n  let mean = a | 4;'),
      'TS8003',
      'Type mismatch: cannot compare f32 and i32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).',
    );
  });

  it('takes the program with the integer converted', () => {
    bothTake(program('const mean = f32(1 | 2);'));
  });
});
