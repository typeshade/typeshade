// Verifies: Rule 5.1 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';

const FLAGS = 'enum F { A = 1, B = 1 << 1, C = 7 }';
const MASK = 'const S = (1 << 7) - 1;';

const unit = (head: string, body: string, params = 'w: u32', result = 'u32'): string =>
  `"use typeshade";
${head}
export function t(${params}): ${result} {
  ${body}
}
@fragment export function fs(w: location<0, u32, { interpolate: "flat" }>, n: location<1, i32, { interpolate: "flat" }>, x: location<2, f32>): location<0, vec4f> {
  return vec4f(f32(t(${params
    .split(', ')
    .map((p) =>
      p.endsWith('i32') ? 'n' : p.endsWith('f32') ? 'x' : p.endsWith('vec3u') ? 'vec3u(w)' : 'w',
    )
    .join(', ')})));
}
`;

const reads = (
  head: string,
  expression: string,
  wgsl: string,
  cases: readonly (readonly [number, number])[],
) => {
  const taken = bothTake(unit(head, `return ${expression};`));
  expect(taken.result.wgsl).toContain(wgsl);
  expect(taken.result.glsl?.fragment).toContain(wgsl);
  for (const [w, value] of cases) expect(taken.result.eval('t', [w]), `t(${w})`).toBe(value);
  return taken;
};

const mismatch = (operator: string, left: string, right: string): string =>
  `Type mismatch: cannot ${operator} ${left} and ${right} — WGSL has no implicit integer ` +
  `conversion. Cast one side: ${left}(…) or ${right}(…), e.g. a + ${left === 'i32' ? 'i32' : 'u32'}(b).`;

describe('a named integer constant beside a u32 is its value', () => {
  it.each([
    ['(1 << 7) - 1', 127],
    ['1 << 7', 128],
    ['5 | 2', 7],
    ['6 ^ 3', 5],
    ['~(~9)', 9],
    ['-(3 - 8) * 2 | 1', 11],
    ['0xffffffff & 0xff', 255],
  ] as const)('const S = %s', (written, value) => {
    const named = reads(`const S = ${written};`, 'w & S', `(w & ${value}u)`, [[1023, value]]);
    expect(named.hover('S;')).toContain('const S: i32');
    reads('', `w & (${written})`, `(w & ${value}u)`, [[1023, value]]);
  });

  it('a constant over another constant, and in either source order of the function', () => {
    reads('const K = 3; const S = (1 << K) - 1;', 'w & S', '(w & 7u)', [[12, 4]]);
    reads('const K = 1 << 3; const S = K - 1;', 'w & S', '(w & 7u)', [[12, 4]]);
    const later = `"use typeshade";
export function t(w: u32): u32 { return w & S; }
@fragment export function fs(a: location<0, u32, { interpolate: "flat" }>): location<0, vec4f> {
  return vec4f(f32(t(a)));
}
const S = (1 << 7) - 1;
`;
    expect(bothTake(later).result.wgsl).toContain('(a & 127u)');
  });

  it('a local constant, also captured by a closure and by a local function', () => {
    const local = bothTake(unit('', 'const S = (1 << 7) - 1; return w & S;'));
    expect(local.result.wgsl).toContain('(w & 127u)');
    expect(local.result.eval('t', [1000])).toBe(1000 & 127);
    const closed = bothTake(
      unit('', 'const S = 1 << 3; const f = (q: u32): u32 => q | S; return f(w);'),
    );
    expect(closed.result.eval('t', [1])).toBe(9);
    const inner = bothTake(
      unit('', 'const S = 1 << 3; function f(q: u32): u32 { return q | S; } return f(w);'),
    );
    expect(inner.result.eval('t', [1])).toBe(9);
  });

  it('a static field that no code writes, before and after its class', () => {
    reads('class G { static M = (1 << 7) - 1; }', 'w & G.M', '(w & 127u)', [[1000, 104]]);
    const source = (first: string, second: string): string => `"use typeshade";
${first}
@fragment export function fs(a: location<0, u32, { interpolate: "flat" }>): location<0, vec4f> {
  const r = a & G.M;
  return vec4f(f32(r) + f32(g(a)));
}
${second}
`;
    const cls = 'class G { static readonly M = 1 << 3; }';
    const g = 'function g(a: u32) { return a | G.M; }';
    for (const [first, second] of [
      [cls, g],
      [g, cls],
      ['', `${g}\n${cls}`],
      [`${cls}\n${g}`, ''],
    ] as const) {
      expect(bothTake(source(first, second)).result.wgsl).toContain('(a & 8u)');
    }
  });

  it('a constant of a namespace, and the nearest declaration of a name', () => {
    reads('namespace N { export const M = 1 << 2; }', 'w | N.M', '(w | 4u)', [[1, 5]]);
    const shadowed = bothTake(unit(MASK, 'const S = 1 << 2; return w & S;'));
    expect(shadowed.result.wgsl).toContain('(w & 4u)');
    bothRefuse(
      unit(MASK, 'const S: i32 = 127; return w & S;'),
      'TS8003',
      mismatch('bitwise', 'u32', 'i32'),
    );
    bothRefuse(
      unit(MASK, 'return w & S;', 'w: u32, S: i32'),
      'TS8003',
      mismatch('bitwise', 'u32', 'i32'),
    );
  });
});

describe('an enum member beside a u32 is its value', () => {
  it.each([
    ['w & F.B', '(w & 2u)', 7, 2],
    ['F.B | w', '(2u | w)', 5, 7],
    ['w + F.C', '(w + 7u)', 1, 8],
    ['w / F.C', '(w / 7u)', 15, 2],
    ['w & (F.A | F.B)', '(w & 3u)', 6, 2],
    ['w & (F.C - F.A)', '(w & 6u)', 3, 2],
    ['max(w, F.C)', 'max(w, 7u)', 3, 7],
    ['max(F.C, w)', 'max(7u, w)', 9, 9],
    ['clamp(F.C, 1, w)', 'clamp(7u, 1u, w)', 5, 5],
  ] as const)('%s', (expression, wgsl, w, value) => {
    const taken = reads(FLAGS, expression, wgsl, [[w, value]]);
    expect(taken.hover('B = 1')).toContain('(enum member) F.B = 2');
  });

  it('a comparison, a switch and a constant over members', () => {
    const compared = bothTake(unit(FLAGS, 'return w === F.A ? 1 : 0;'));
    expect(compared.result.wgsl).toContain('(w == 1u)');
    expect(compared.result.eval('t', [1])).toBe(1);
    bothTake(unit(FLAGS, 'switch (w) { case F.A: return 5; default: return w & F.B; }'));
    reads(`${FLAGS} const M = F.A | F.B;`, 'w & M', '(w & 3u)', [[6, 2]]);
  });

  it('each place that declares a u32', () => {
    const head = `${FLAGS} ${MASK}
class P { u: u32; constructor(u: u32) { this.u = u; } }
function h(a: u32): u32 { return a; }`;
    for (const [body, value] of [
      ['const j: u32 = F.C; return j + w;', 8],
      ['return F.C;', 7],
      ['return h(S);', 127],
      ['return S / 2;', 63],
      ['const s = 5 | 2; return s / 2;', 3],
      ['const s = 5 | 2; const j: u32 = s / 2; return j;', 3],
      ['const s = new P(F.B); return s.u;', 2],
      ['const v = vec3u(F.C, w, S); return v.x + v.z;', 134],
      ['const a: array<u32, 2> = [F.C, S]; return a[1];', 127],
      ['let r = w; r = S; return r;', 127],
      ['let r: u32 = w; r += F.C; return r;', 8],
      ['let r = w; r |= F.B; return r;', 3],
      ['let r: u32 = w; r *= S; return r;', 127],
      ['return w > 5 ? F.A : F.B;', 2],
      ['return w > 5 ? w : F.B;', 2],
      ['return w + (w > 5 ? F.A : F.B);', 3],
      ['return select(F.C, w, w > 5);', 7],
    ] as const) {
      expect(bothTake(unit(head, body)).result.eval('t', [1]), body).toBe(value);
    }
  });

  it('beside a u32 vector, which gives its element kind', () => {
    const scaled = bothTake(unit(FLAGS, 'return (v * F.C).x;', 'v: vec3u'));
    expect(scaled.result.wgsl).toContain('(vec3<u32>(w) * 7u).x');
    expect(scaled.result.eval('t', [[2, 3, 4]])).toBe(14);
  });
});

describe('a constant and an enum of another file', () => {
  const lib = `"use typeshade";
export const S = (1 << 7) - 1;
export const I: i32 = 127;
export enum F { A = 1, B = 1 << 1 }
export class G { static M = 1 << 3; }
export namespace N { export const D = 1 << 2; }
`;
  const main = (body: string): string => `"use typeshade";
import { S as MASK, I, F, G, N } from './lib.shade';
import * as lib from './lib.shade';
@fragment export function fs(a: location<0, u32, { interpolate: "flat" }>): location<0, vec4f> {
  return vec4f(f32(${body}), f32(lib.S), f32(I), f32(F.A));
}
`;
  const options = {
    fileName: '/app/main.shade.ts',
    compile: {
      readDocument: (uri: string): string | undefined =>
        uri === '/app/lib.shade.ts' ? lib : undefined,
    },
  };

  it('is read by its declaration', () => {
    for (const [body, wgsl] of [
      ['a & MASK', '(a & 127u)'],
      ['a & lib.S', '(a & 127u)'],
      ['a & F.B', '(a & 2u)'],
      ['a & (F.A | F.B)', '(a & 3u)'],
      ['a & G.M', '(a & 8u)'],
      ['a & N.D', '(a & 4u)'],
    ] as const) {
      expect(bothTake(main(body), options).result.wgsl).toContain(wgsl);
    }
    bothRefuse(main('a & I'), 'TS8003', mismatch('bitwise', 'u32', 'i32'), options);
  });
});

describe('what stays refused', () => {
  it.each([
    ['const S = 1 << 31;', 'w & S'],
    ['const S = ~0;', 'w & S'],
    ['const S = 0xff << 24;', 'w & S'],
    ['', 'w & (1 << 31)'],
    ['', 'w & ~0'],
    ['', 'w & (0xff << 24)'],
    ['enum Z { N = -1 }', 'w & Z.N'],
    [FLAGS, 'w & -F.A'],
    ['const S: i32 = 127;', 'w & S'],
    [FLAGS, 'w & (F.A + i32(1))'],
    [FLAGS, 'w & (F.C / 2)'],
  ])('%s %s', (head, expression) => {
    bothRefuse(unit(head, `return ${expression};`), 'TS8003', mismatch('bitwise', 'u32', 'i32'));
  });

  it('a variable, and a value of the enum type', () => {
    for (const body of [
      'let s = 1 << 3; s = s + 1; return w & s;',
      'const f: F = F.A; return w & f;',
    ]) {
      bothRefuse(unit(FLAGS, body), 'TS8003', mismatch('bitwise', 'u32', 'i32'));
    }
    bothRefuse(
      unit(FLAGS, 'return w & f;', 'w: u32, f: F').replace('t(w, w)', 't(w, F.A)'),
      'TS8003',
      mismatch('bitwise', 'u32', 'i32'),
    );
  });

  it('an arithmetic compound assignment to a variable with no written type', () => {
    bothRefuse(
      unit(FLAGS, 'let r = w; r += F.C; return r;'),
      'TS8003',
      mismatch('+=', 'u32', 'i32'),
    );
  });

  it('an f32 peer', () => {
    const float = 'cannot * f32 and i32 — no implicit int/float conversion.';
    for (const [head, body] of [
      [MASK, 'return x * S;'],
      [FLAGS, 'return x * F.C;'],
    ] as const) {
      bothRefuse(
        unit(head, body, 'x: f32', 'f32'),
        'TS8003',
        `Type mismatch: ${float} Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).`,
      );
    }
    bothRefuse(
      unit('const S = 1 << 7;', 'return x * S;', 'x: f32', 'f32'),
      'TS8003',
      '"S" is an integer by its bit operator, and this position takes an f32. Write "f32(S)" for the float value.',
    );
  });

  it('a division with no declared operand', () => {
    for (const [head, body, sentence] of [
      [
        MASK,
        'const r = S / 2; return f32(r);',
        '"S" is an integer by its bit operator, and no operand of "S / 2" has a declared type, so the "/" does not say which division it is. Write "f32(S) / 2" for the float division.',
      ],
      [
        'const S = 1 << 7;',
        'const r = S / 3; return f32(r);',
        '"S" is an integer by its bit operator, and no operand of "S / 3" has a declared type, so the "/" does not say which division it is. Write "f32(S) / 3" for the float division.',
      ],
      [
        'class G { static S = 1 << 7; }',
        'const r = G.S / 2; return f32(r);',
        'The compiler cannot prove that the u32 bits and the TypeScript value of "G.S" agree, so the "/" does not say which value it means.',
      ],
    ] as const) {
      bothRefuse(unit(head, body, 'x: f32', 'f32'), 'TS8003', sentence);
    }
  });

  it('a division of a constant as an argument beside a u32', () => {
    for (const [head, body, code, sentence] of [
      [
        '',
        'const s = 5 | 2; return max(w, (s + 1) / 3);',
        'TS8003',
        '"s + 1" is an integer by its bit operator, and no operand of "(s + 1) / 3" has a declared type, so the "/" does not say which division it is. Write "u32(s + 1) / 3" for the integer division.',
      ],
      [
        'const S = 5 | 2;',
        'return max(w, S / 2);',
        'TS8003',
        '"S" is an integer by its bit operator, and no operand of "S / 2" has a declared type, so the "/" does not say which division it is. Write "u32(S) / 2" for the integer division.',
      ],
      [
        'class G { static E = 5 | 2; }',
        'return max(w, G.E / 2);',
        'TS8003',
        'The compiler cannot prove that the u32 bits and the TypeScript value of "G.E" agree, so the "/" does not say which value it means.',
      ],
    ] as const) {
      bothRefuse(unit(head, body), code, sentence);
    }
  });

  it('a division of a local constant as an argument, with its two sentences', () => {
    const { compiler, editor } = bothHalves(unit('', 'const s = 5 | 2; return min(w, s / 2);'));
    expect(compiler).toEqual([
      'typeshade TS8036: "s" is an integer by its bit operator, and this position takes an f32.',
      'typeshade TS8003: "s" is an integer by its bit operator, and no operand of "s / 2" has a ' +
        'declared type, so the "/" does not say which division it is. Write u32(…) around "s" to ' +
        'choose the division.',
    ]);
    expect(editor).toEqual([...compiler]);
  });

  it('a value past an i32, named and inline', () => {
    const big = 'const BIG = 1 << 30;';
    for (const [head, body] of [
      [big, 'return w & (BIG + BIG);'],
      [`${big} const X = BIG + BIG;`, 'return w & X;'],
      [big, 'const X = BIG + BIG; return w & X;'],
    ] as const) {
      bothRefuse(unit(head, body), 'TS8003', mismatch('bitwise', 'u32', 'i32'));
    }
    reads(big, 'w & (BIG * 2 - 1)', '(w & 2147483647u)', [[9, 9]]);
    reads(`${big} const X = BIG * 2 - 1;`, 'w & X', '(w & 2147483647u)', [[9, 9]]);
  });
});

describe('a quotient whose divisor is zero', () => {
  const head = `enum F { A = 1, C = 7, Z = 0 } class G { static E = F.C; static Z = F.Z; }
const S = 5 | 2; const Z0 = 1 & 2;`;

  it.each([
    ['u32(S / Z0)', 'select(u32(S), 0u, (Z0 == 0))', 0],
    ['u32(S / F.Z)', 'select(u32(S), 0u, (F_Z == 0))', 0],
    ['u32(G.E / G.Z)', 'select(u32(G_E), 0u, (G_Z == 0))', 0],
    ['u32((5 | 2) / Z0)', 'select(7u, 0u, (Z0 == 0))', 0],
    ['u32((S + 1) / Z0)', 'select(u32((S + 1)), 0u, (Z0 == 0))', 0],
    ['u32((w > 3 ? S : 1) / Z0)', 'select(u32(select(1, S, (w > 3u))), 0u, (Z0 == 0))', 0],
    ['u32(G.E / 2)', 'u32((G_E / 2))', 3],
    ['u32((w > 3 ? S : 1) / 2)', 'u32((select(1, S, (w > 3u)) / 2))', 3],
  ] as const)('%s keeps its text and its value', (expression, wgsl, value) => {
    const taken = bothTake(unit(head, `return ${expression};`));
    expect(taken.result.wgsl).toContain(`return vec4<f32>(f32(${wgsl}));`);
    expect(taken.result.eval('t', [9])).toBe(value);
  });

  it('gives u32(S / 0) the value 0 of u32(S / Z0) (#2601)', () => {
    const taken = bothTake(unit(head, 'return u32(S / 0);'));
    expect(taken.result.wgsl).toContain('return vec4<f32>(0.0);');
    expect(taken.result.eval('t', [9])).toBe(0);
  });

  it.each([
    ['return S / Z0;', 'vec4<f32>(0.0)', 0],
    ['return S / F.Z;', 'vec4<f32>(0.0)', 0],
    ['return G.E / G.Z;', 'vec4<f32>(0.0)', 0],
    ['const r: T = S / Z0; return r;', 'vec4<f32>(0.0)', 0],
    ['const s = S; return s / Z0;', 'vec4<f32>(0.0)', 0],
    ['return (w > 3 ? S : 1) / Z0;', 'vec4<f32>(0.0)', 0],
    ['return S / (w > 3 ? Z0 : 1);', 'select((7u / _i1_a1), 0u, (_i1_a1 == 0u))', 0],
    ['return S / 0;', 'vec4<f32>(0.0)', 0],
    ['return w / Z0;', 'vec4<f32>(f32(w))', 9],
    ['return w % Z0;', 'vec4<f32>(f32(0u))', 0],
    ['return S / 2;', 'vec4<f32>(3.0)', 3],
  ] as const)('%s in a u32 place has the value of its i32 twin', (body, wgsl, value) => {
    const [u32, i32] = (['u32', 'i32'] as const).map((type) =>
      bothTake(unit(head, body.replace('T', type), `w: ${type}`, type)),
    );
    expect(u32!.result.wgsl).toContain(`${wgsl};`);
    expect(u32!.result.eval('t', [9])).toBe(value);
    expect(i32!.result.eval('t', [9])).toBe(value);
  });

  it.each([
    ['Z0', 100],
    ['F.Z', 100],
    ['0', 100],
  ])('runs a call in the dividend of a quotient by %s', (divisor, value) => {
    const calls = `${head} let cnt: u32 = 0;
function bump(): u32 { cnt += 1; return cnt; }`;
    for (const type of ['u32', 'i32']) {
      const body = `const q: ${type} = (bump() > 3 ? S : 1) / ${divisor}; return cnt * 100 + u32(q);`;
      const taken = bothTake(unit(calls, body));
      expect(taken.result.wgsl).toContain('bump()');
      expect(taken.result.eval('t', [9])).toBe(value);
    }
  });

  it('refuses a quotient with an enum member where a u32 is declared', () => {
    const flags = 'enum F { C = 7 } const S = 5 | 2;';
    for (const quotient of ['F.C / 2', 'S / F.C']) {
      bothRefuse(
        unit(flags, `return ${quotient};`),
        'TS8003',
        'Function "t" return type mismatch: declared u32, got i32.',
      );
    }
  });
});

describe('a body that is lowered once for each class', () => {
  const inherits = (member: string, more = ''): string =>
    `class G { static V = 1 << 3; static r(w: u32): u32 { return w & this.V; } }
class K extends G { ${member} ${more} }`;

  it('reads the constant of its own class', () => {
    const taken = bothTake(unit(inherits('static V = 1 << 4;'), 'return K.r(w) * 100 + G.r(w);'));
    expect(taken.result.eval('t', [31])).toBe(1608);
    const inherited = bothTake(unit(inherits(''), 'return K.r(w) * 100 + G.r(w);'));
    expect(inherited.result.eval('t', [31])).toBe(808);
  });

  it.each([
    ['static V = 1 << 4;', 'static s(): void { K.V = 5; }', 'K.s(); '],
    ['static V: i32 = 1 << 4;', '', ''],
    ['static get V(): i32 { return 3; }', '', ''],
  ])('refuses the read where the class has %s %s', (member, more, before) => {
    bothRefuse(
      unit(inherits(member, more), `${before}return K.r(w);`),
      'TS8003',
      mismatch('bitwise', 'u32', 'i32'),
    );
  });

  const plain = (body: string, member: string): string =>
    `${FLAGS} class G { static V = 1; static r(w: u32): u32 { ${body} } }
class K extends G { ${member} }`;

  it.each([
    ['return w + (F.A | this.V);', '+'],
    ['return w + (F.A | this.V * 2);', '+'],
    ['return w + (this.V * 2 + F.A);', '+'],
    ['const k = this.V; return w + (F.A | k);', '+'],
    ['const k = this.V; const m = k + 1; return w + (F.A | m);', '+'],
    ['const k: u32 = F.A | this.V; return w + k;', 'let/const k'],
    ['return w + F.C / this.V;', '+'],
  ])('refuses an integer literal of the class that a getter replaces: %s', (body, operator) => {
    for (const getter of ['static get V(): i32 { return 6; }', 'static get V() { return 6; }']) {
      bothRefuse(
        unit(plain(body, getter), 'return K.r(w);'),
        'TS8003',
        mismatch(operator, 'u32', 'i32'),
      );
    }
  });

  it('refuses a local constant of a literal that a declared i32 replaces', () => {
    bothRefuse(
      unit(
        plain('const k = this.V; return w + (F.A | k);', 'static V: i32 = 6;'),
        'return K.r(w);',
      ),
      'TS8003',
      mismatch('+', 'u32', 'i32'),
    );
  });

  it('reads the literal that another literal replaces', () => {
    for (const [body, value] of [
      ['return w + (F.A | this.V);', 1007],
      ['const k = this.V; return w + (F.A | k * 2);', 3013],
    ] as const) {
      const head = plain(body, 'static V = 6;');
      const taken = bothTake(unit(head, 'return G.r(w) * 1000 + K.r(w);'));
      expect(taken.result.eval('t', [0]), body).toBe(value);
    }
  });

  it('keeps the i32 of an enum member beside a declared u32 that replaces a literal', () => {
    const head = `${FLAGS} class G { static V = 1; static r(n: i32): i32 { return n + (F.A | this.V * 2); } }
class K extends G { static V: u32 = 6; }`;
    const taken = bothTake(unit(head, 'return K.r(n);', 'n: i32', 'i32'));
    expect(taken.result.wgsl).toContain('(n + (F_A | 12))');
    expect(taken.result.eval('t', [0])).toBe(13);
  });

  it('refuses a negative constant of the class', () => {
    bothRefuse(
      unit(inherits('static V = -1;'), 'return K.r(w);'),
      'TS8003',
      'The value has to fit: -1 is outside u32, which holds 0 to 4294967295 (§13).',
    );
  });

  it('reads one generic body for each type', () => {
    const head = `function g<T extends i32 | u32>(a: T, b: T): T { return b; } ${FLAGS}`;
    const taken = bothTake(unit(head, 'return g(w, F.C) + u32(g(i32(1), F.C));'));
    expect(taken.result.eval('t', [1])).toBe(14);
  });
});

describe('a counter written as a u32', () => {
  it.each([
    ['i += S', 'i += 4u'],
    ['i += F.A', 'i += 1u'],
    ['i += 1 << 2', 'i += 4u'],
    ['i = i + S', 'i = (i + 4u)'],
  ])('%s', (step, wgsl) => {
    const taken = bothTake(
      unit(
        `${FLAGS} const S = 1 << 2;`,
        `let n: u32 = 0; for (let i: u32 = 0; i < w; ${step}) { n += 1; } return n;`,
      ),
    );
    expect(taken.result.wgsl).toContain(wgsl);
    expect(taken.result.eval('t', [9])).toBe(step.includes('F.A') ? 9 : 3);
  });
});

describe('what compiled before keeps its type and its text', () => {
  it.each([
    [MASK, 'n & S', '(n & S)', 300, 44],
    [FLAGS, 'n & F.B', '(n & F_B)', 7, 2],
    [FLAGS, 'F.C / 2', '(F_C / 2)', 0, 3],
    [FLAGS, 'F.A | F.B', '(F_A | F_B)', 0, 3],
    [FLAGS, 'n << F.B', '(n << u32(F_B))', 3, 12],
    [FLAGS, 'n + (n > 1 ? F.A : F.C)', '(n + select(F_C, F_A, (n > 1)))', 3, 4],
  ] as const)('%s %s', (head, expression, wgsl, n, value) => {
    const taken = bothTake(unit(head, `return ${expression};`, 'n: i32', 'i32'));
    expect(taken.result.wgsl).toContain(wgsl);
    expect(taken.result.eval('t', [n])).toBe(value);
  });

  it.each([
    ['S & (0xffffffff | 0)', '(S & -1)', 7],
    ['(0xffffffff | 0) + F.C', '(-1 + F_C)', 6],
    ['S % (0xffffffff | 0)', '(S % -1)', 0],
    ['S / (0xffffffff | 0)', 'return -7;', -7],
    ['i32(n > 1 ? S : 0xffffffff | 0)', 'select(-1, S, (n > 1))', 7],
    ['i32(select(S, 0xffffffff | 0, n > 1))', 'select(S, -1, (n > 1))', -1],
    ['min(F.C, n > 1 ? 0xffffffff | 0 : 1)', 'min(F_C, select(1, -1, (n > 1)))', -1],
  ] as const)('%s beside a literal past an i32 is an i32', (expression, wgsl, value) => {
    const source = `"use typeshade";
${FLAGS} const S = 5 | 2;
export function t(n: i32): i32 { return ${expression}; }
`;
    const taken = bothTake(source);
    expect(taken.result.wgsl).toContain(wgsl);
    expect(taken.result.eval('t', [9])).toBe(value);
  });

  it('a shift by a u32 keeps the i32 of its left operand', () => {
    const taken = bothTake(unit(FLAGS, 'return F.C << w;', 'w: u32', 'i32'));
    expect(taken.result.wgsl).toContain('(F_C << w)');
    expect(taken.result.eval('t', [2])).toBe(28);
    expect(bothTake(unit(FLAGS, 'return w << F.B;')).result.wgsl).toContain('(w << u32(F_B))');
  });

  it('a bit field builtin keeps the kind of its value', () => {
    const head = `${FLAGS} const S = 1 << 2;`;
    for (const [body, wgsl, value] of [
      ['return extractBits(S, u32(0), u32(3));', 'extractBits(S, 0u, 3u)', -4],
      ['return extractBits(F.C, w, w);', 'extractBits(F_C, w, w)', -1],
      ['const q: i32 = insertBits(F.C, F.A, w, w); return q;', 'insertBits(F_C, F_A, w, w)', 7],
    ] as const) {
      const taken = bothTake(unit(head, body, 'w: u32', 'i32'));
      expect(taken.result.wgsl).toContain(wgsl);
      expect(taken.result.eval('t', [1]), body).toBe(value);
    }
    const offset = bothTake(unit(head, 'return extractBits(w, F.A, F.B);'));
    expect(offset.result.wgsl).toContain('extractBits(w, 1u, 2u)');
    expect(offset.result.eval('t', [6])).toBe(3);
  });

  it('a place that takes an i32 or a u32 keeps the i32', () => {
    const source = (body: string): string => `"use typeshade";
${FLAGS}
declare const tex: texture_2d<f32>;
@fragment export function fs(w: location<0, u32, { interpolate: "flat" }>): location<0, vec4f> {
  return ${body};
}
`;
    for (const [body, wgsl] of [
      ['textureLoad(tex, vec2i(1, 1), w > 2 ? F.A : F.B)', 'select(F_B, F_A, (w > 2u))'],
      ['vec4f(f32(subgroupShuffle(w, F.C)))', 'subgroupShuffle(w, F_C)'],
    ] as const) {
      expect(bothTake(source(body)).result.wgsl).toContain(wgsl);
    }
  });

  it('a static beside an i32 keeps the refusal of its division', () => {
    bothRefuse(
      unit('class G { static S = 1 << 3; }', 'return f32((n + G.S) / 2);', 'n: i32', 'f32'),
      'TS8003',
      'The compiler cannot prove that the u32 bits and the TypeScript value of "n + G.S" agree, so the "/" does not say which value it means.',
    );
  });

  it('an overload and a union parameter keep their pick', () => {
    const head = `${FLAGS}
function o(a: i32): f32;
function o(a: u32): f32;
function o(a: i32 | u32): f32 { return f32(a); }
function u(a: i32 | u32): f32 { return f32(a); }`;
    const taken = bothTake(unit(head, 'return o(F.C) + u(F.C) + x;', 'x: f32', 'f32'));
    expect(taken.result.eval('t', [1])).toBe(15);
    expect(taken.result.wgsl).toContain('f32(F_C)');
    expect(taken.result.wgsl).not.toContain('7u');
  });
});
