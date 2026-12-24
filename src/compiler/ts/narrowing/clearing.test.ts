// Verifies: Rule 7.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { compileModule } from '../../../core/oracle.js';
import { optimizeAt } from '../../../core/passes/opt/optimize.js';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import { LEVELS } from '../../../testing/direct-form.js';
import { agreesWithTypeScript } from '../../../testing/typescript-value.js';

const DECLARED = `class I { z: f32 = 4.; }
class V { v: f32 = 1.; a: array<f32, 2> = [1., 2.]; i: I = new I(); get(): f32 { return this.v; } }
class W { o: V | undefined = new V(); a: array<f32, 2> | undefined = [1., 1.]; p: f32 | undefined = 1.;
  e: f32 | undefined = 4.; i: i32 | undefined = 1; q: f32 = 1.; clr(): f32 { this.o = undefined; return 1.; }
  get g(): f32 { this.o = undefined; return 1.; } #u(): f32 { this.o = undefined; return 1.; } far(): f32 { return this.#u(); }
  get #s(): f32 { this.o = undefined; return 1.; } near(): f32 { return this.#s; } }
class H { w: W = new W(); }
function rd(o: V): f32 { return o.v; }
function pa(o: f32 | undefined): f32 { return o ?? 5.; }
function clr(w: W): f32 { w.o = undefined; return 1.; }
function app(f: () => f32): f32 { return f(); }
function deep(f: () => f32): f32 { return app(f); }
`;
const START = 'const w = new W(); let n = 0.; ';
const CLEARS = 'const cl = (): f32 => { w.o = undefined; w.a = undefined; return 1.; }; ';
const SET = 'w.o = new V(); w.o.v = 2.; w.a = [2., 2.]; ';
const READ = 'return (w.o ?? new V()).v;';

const RUNS: readonly (readonly [string, string])[] = [
  ['nothing', SET],
  ['a closure', `${CLEARS}${SET}cl(); `],
  ['a closure that calls a closure', `${CLEARS}const c2 = (): f32 => cl(); ${SET}c2(); `],
  ['a function that is given a closure', `${CLEARS}${SET}n = deep(cl); `],
  ['an inline function', `${SET}app(() => { w.o = undefined; return 1.; }); `],
  ['a method in a closure', `const m = (): f32 => w.clr(); ${SET}m(); `],
  ['a getter', `${SET}n = w.g; `],
  ['a function that takes the holder', `const m = (): f32 => clr(w); ${SET}m(); `],
  ['a write through another name', `const z = w; ${SET}z.o = undefined; `],
  ['a call in one arm', `${CLEARS}${SET}n = w.q > 0. ? cl() : 0.; `],
  [
    'a callback of a list method',
    `${SET}const xs = [1., 2.]; xs.forEach((e) => { if (e > 1.) { w.o = undefined; } }); `,
  ],
  ['a private method behind a method', `const m = (): f32 => w.far(); ${SET}m(); `],
  ['a private getter behind a method', `const m = (): f32 => w.near(); ${SET}m(); `],
  ['a call that does not clear', `const inc = (): f32 => { n = n + 1.; return n; }; ${SET}inc(); `],
  [
    'a call that sets another object',
    `const cl = (): void => { w.o = new V(); w.o.v = 7.; }; ${SET}cl(); `,
  ],
  [
    'a call that may clear and does not',
    `const cl = (): void => { if (w.q > 5.) { w.o = undefined; } }; ${SET}cl(); `,
  ],
];

describe('?? on a field that was narrowed and then cleared takes the right side (issue 3220)', () => {
  for (const [label, before] of RUNS)
    it(`after ${label}`, () => {
      agreesWithTypeScript(START + before + READ, DECLARED);
    });

  for (const [label, body] of [
    ['a test with &&', `${CLEARS}if (w.o !== undefined && cl() > 0.) { ${READ} } return 7.;`],
    ['a test with ||', `${CLEARS}if (w.o === undefined || cl() < 0.) { return 7.; } ${READ}`],
    [
      'a turn of a loop',
      `${CLEARS}${SET}let s = 0.; for (let i = 0; i < 3; i++) { s = s * 10. + (w.o ?? new V()).v; if (i == 1) { cl(); } } return s;`,
    ],
    [
      'a loop that clears it itself',
      `${SET}let s = 0.; for (let i = 0; i < 3; i++) { s = s * 10. + (w.o ?? new V()).v; w.o = undefined; } return s;`,
    ],
    [
      'a call to the left in the same expression',
      `${CLEARS}${SET}return cl() * 10. + (w.o ?? new V()).v;`,
    ],
    [
      'the right side of an earlier ??',
      `${CLEARS}const cp = (): void => { w.p = undefined; }; w.p = 2.; cp(); ${SET}return (w.p ?? cl()) * 10. + (w.o ?? new V()).v;`,
    ],
    [
      'a function that a parameter holds',
      `${CLEARS}const go = (f: () => f32): f32 => f(); ${SET}go(cl); ${READ}`,
    ],
    [
      'a holder that a closure replaces',
      'const g = new H(); const cl = (): void => { g.w = new W(); g.w.o = undefined; }; g.w.o = new V(); g.w.o.v = 2.; cl(); return (g.w.o ?? new V()).v;',
    ],
  ] as const)
    it(label, () => {
      agreesWithTypeScript(START + body, DECLARED);
    });

  for (const tail of [
    'return rd(w.o ?? new V());',
    'return (w.o ?? new V()).i.z;',
    'return (w.o ?? new V()).get();',
    'return (w.o ?? new V()).a[1];',
    'const { v } = w.o ?? new V(); return v;',
    'const d = new V(); d.v = 8.; return (w.o ?? d).v;',
    'const d = new V(); d.v = 8.; return rd(w.o ?? d);',
    'return (w.a ?? [3., 3.])[1];',
    'const [x, y] = w.a ?? [3., 3.]; return x + y;',
    'return (w.a ?? [3., 3.]).map((e) => e * 2.)[0];',
    'return w.o === undefined ? 5. : 6.;',
    'let k = 0; const ix = (): i32 => { k = k + 1; return k; }; return (w.a ?? [3., 4.])[ix()];',
  ])
    for (const call of ['cl(); ', ''])
      it(`${tail}${call === '' ? '' : ' after the call'}`, () => {
        if (call === '' && tail.includes('===')) return;
        agreesWithTypeScript(START + CLEARS + SET + call + tail, DECLARED);
      });

  for (const tail of [
    'return w.p ?? w.e ?? 11.;',
    'return pa(w.p ?? w.e);',
    'w.e = 6.; const c2 = (): void => { w.e = undefined; }; c2(); return w.p ?? w.e ?? 11.;',
    'w.e = 6.; const c2 = (): void => { w.e = undefined; }; c2(); return (w.p ?? w.e) ?? 11.;',
    'w.e = 6.; const c2 = (): void => { w.q = 0.; }; c2(); const r: f32 = w.p ?? w.e; return r;',
    'w.e = 6.; const c2 = (): void => { w.e = undefined; }; c2(); return pa(w.p ?? w.e);',
    'const k = w.p ?? undefined; return k ?? 5.;',
    'return (w.p!) ?? 19.;',
    'w.p = w.p ?? 3.; return w.p;',
    'let v: f32 | undefined = w.p ?? 3.; return v;',
    'return (w.p as f32) ?? 19.;',
  ])
    for (const limit of ['0.', '5.'])
      it(`${tail} with a call that ${limit === '0.' ? 'clears' : 'may clear'}`, () => {
        agreesWithTypeScript(
          `${START}const cl = (): void => { if (w.q > ${limit}) { w.p = undefined; } }; w.p = 2.; cl(); ${tail}`,
          DECLARED,
        );
      });
});

const WRITES_ELSEWHERE = `class A { sum: f32 = 0.; next(): f32 { this.sum = this.sum + 1.; return this.sum; } }
class P { x: f32 = 1.; plus(k: f32): f32 { return this.x * 10. + k; } }
class L { l: array<f32, 2> | undefined = [1., 1.]; v: P | undefined = new P(); q: f32 = 1.; }
`;

describe('a write that cannot reach the choice does not refuse it', () => {
  for (const [label, tail] of [
    [
      'a list of its own',
      'const out = [0., 0.]; (w.l ?? [3., 4.]).forEach((e, i) => { out[i] = e; }); return out[0] * 10. + out[1];',
    ],
    [
      'a field of another class',
      '(w.l ?? [3., 4.]).forEach((e) => { acc.sum += e; }); return acc.sum;',
    ],
    [
      'a method of another class',
      'const z = (w.l ?? [3., 4.]).map((e) => e + acc.next()); return z[0] * 10. + z[1];',
    ],
    ['an argument', 'return (w.v ?? new P()).plus(acc.next());'],
    [
      'a counter of an index',
      'const ix = (): i32 => { acc.sum += 1.; return i32(acc.sum); }; return (w.l ?? [3., 4.])[ix()];',
    ],
  ] as const)
    for (const limit of ['0.', '5.'])
      it(`${label}, with a call that ${limit === '0.' ? 'clears' : 'may clear'}`, () => {
        agreesWithTypeScript(
          `const w = new L(); const acc = new A(); const step = (): void => { if (w.q > ${limit}) { w.l = undefined; w.v = undefined; } }; w.l = [2., 2.]; w.v = new P(); step(); ${tail}`,
          WRITES_ELSEWHERE,
        );
      });

  it('a private field, and a list method beside a method of its name, are refused', () => {
    const refused = (source: string): void => {
      const { compiler, editor } = bothHalves(source);
      expect(compiler.join()).toContain('may write into the value that');
      expect(editor.join()).toContain('may write into the value that');
    };
    refused(
      '"use typeshade";\nclass K { #v: f32 = 1.; get rd(): f32 { return this.#v; } up(): f32 { this.#v = 9.; return 1.; } }\n' +
        'class W { ks: array<K, 2> | undefined = [new K(), new K()]; q: f32 = 1.; }\n' +
        'export function f(): f32 { const w = new W(); const step = (): void => { if (w.q > 5.) { w.ks = undefined; } }; w.ks = [new K(), new K()]; ' +
        'const go = (): i32 => { if (w.ks !== undefined) { return i32(w.ks[1].up()); } return 1; }; step(); return (w.ks ?? [new K(), new K()])[go()].rd; }\n',
    );
    refused(
      '"use typeshade";\nclass K { v: f32 = 1.; #u(): f32 { this.v = 9.; return 1.; } up(): f32 { return this.#u(); } }\n' +
        'class W { ks: array<K, 2> | undefined = [new K(), new K()]; q: f32 = 1.; }\n' +
        'export function f(): f32 { const w = new W(); const step = (): void => { if (w.q > 5.) { w.ks = undefined; } }; w.ks = [new K(), new K()]; ' +
        'const go = (): i32 => { if (w.ks !== undefined) { return i32(w.ks[1].up()); } return 1; }; step(); return (w.ks ?? [new K(), new K()])[go()].v; }\n',
    );
    refused(
      '"use typeshade";\nclass B { z: f32 = 0.; fill(k: f32): f32 { this.z = k; return k; } }\n' +
        'class W { l: array<f32, 2> | undefined = [1., 1.]; q: f32 = 1.; }\n' +
        'function g(o: array<f32, 2>): i32 { o.fill(9.); return 1; }\n' +
        'function gw(y: W): i32 { if (y.l !== undefined) { return g(y.l); } return 1; }\n' +
        'export function f(): f32 { const w = new W(); w.l = [2., 3.]; const step = (): void => { if (w.q > 5.) { w.l = undefined; } }; step(); return (w.l ?? [3., 4.])[gw(w)]; }\n',
    );
  });

  it('a list that has another name is refused', () => {
    const { compiler, editor } = bothHalves(
      `"use typeshade";\n${WRITES_ELSEWHERE}export function f(): f32 { const w = new L(); const step = (): void => { w.l = undefined; }; w.l = [2., 2.]; step(); const r = [3., 4.]; const ix = (): i32 => { r[1] = 9.; return 1; }; return (w.l ?? r)[ix()]; }\n`,
    );
    expect(compiler.join()).toContain('TS8099: "ix()" may write into the value');
    expect(editor.join()).toContain('TS8099: "ix()" may write into the value');
  });
});

const valuesOf = (source: string): readonly number[] => {
  const { module } = bothTake(source).result;
  return LEVELS.flatMap((level) => {
    const at = optimizeAt(module!, level);
    return [compileModule(at), compileModuleJs(at)].map((run) => run.fns['f']!() as number);
  });
};
const vectors = (body: string): string =>
  '"use typeshade";\nclass D { d: vec2 | undefined = vec2(1.); m: mat2 | undefined = mat2(vec2(1.), vec2(1.)); ' +
  'h: f64 | undefined = f64(1.); q: f32 = 1.; }\n' +
  `export function f(): f32 { const w = new D(); ${body} }\n`;

describe('a vector, a matrix and an f64 on the left of ??', () => {
  for (const [field, set, read] of [
    ['d', 'vec2(2.)', '(w.d ?? vec2(3.)).y'],
    ['d', 'vec2(2.)', '(w.d ?? vec2(3.))[i32(w.q)]'],
    ['m', 'mat2(vec2(2.), vec2(2.))', '(w.m ?? mat2(vec2(3.), vec2(3.)))[1].y'],
    ['h', 'f64(2.)', 'f32(w.h ?? f64(3.))'],
    ['h', 'f64(2.)', 'f32(w.h ?? k)'],
  ] as const)
    it(read, () => {
      for (const [write, want] of [
        [`w.${field} = undefined;`, 3],
        ['w.q = 1.;', 2],
        [`if (w.q > 5.) { w.${field} = undefined; }`, 2],
      ] as const)
        for (const got of valuesOf(
          vectors(
            `const cl = (): void => { ${write} }; w.${field} = ${set}; const k = 3.; cl(); return ${read};`,
          ),
        ))
          expect(got).toBe(want);
    });
});

it('an f64 field that no call may have cleared stays the field', () => {
  const body = 'w.h = f64(2.); return f32(';
  const wgsl = (read: string): string | undefined =>
    bothTake(vectors(`${body}${read});`)).result.wgsl;
  expect(wgsl('w.h ?? f64(3.)')).toBe(wgsl('w.h'));
});

describe('a held function that may clear the field', () => {
  for (const [label, body] of [
    ['a choice of two', 'const h = w.q > .5 ? cl : no; w.d = vec2(2.); h();'],
    ['given on with its type', 'const h: () => f32 = cl; w.d = vec2(2.); app(h);'],
    [
      'a list gives it to a list method',
      'const ce = (e: f32): void => { w.d = undefined; }; const fs = [ce, ce]; const xs = [1., 2.]; w.d = vec2(2.); xs.forEach(fs[0]);',
    ],
    ['given on with no type', 'const h = cl; w.d = vec2(2.); app(h);'],
  ] as const)
    it(label, () => {
      const source = vectors(
        `const cl = (): f32 => { w.d = undefined; return 1.; }; const no = (): f32 => 1.; ${body} return (w.d ?? vec2(3.)).x;`,
      ).replace('export', 'function app(f: () => f32): f32 { return f(); }\nexport');
      for (const got of valuesOf(source)) expect(got).toBe(3);
    });
});

describe('?? on a field that a call may have cleared is refused where it would be wrong', () => {
  const clearing = 'const cl = (): void => { w.d = undefined; }; w.d = vec2(2.); cl(); ';
  const ix = 'const ix = (): i32 => { if (w.d !== undefined) { w.d.y = 9.; } return 1; }; ';
  const refusal = (writer: string, choice: string, field: string): string =>
    `typeshade TS8099: "${writer}" may write into the value that "${choice}" gives, and a call may ` +
    `have cleared "${field}" since it was tested or assigned. That is not supported yet: test it ` +
    `again first, "if (${field} !== undefined)", and read "${field}" there.`;
  for (const [read, choice] of [
    ['(w.d ?? vec2(3.))[ix()]', 'w.d ?? vec2(3.)'],
    ['(w.d ?? vec2(3.))![ix()]', 'w.d ?? vec2(3.)'],
    ['((w.d ?? vec2(3.)) as vec2)[ix()]', 'w.d ?? vec2(3.)'],
  ] as const)
    it(`an index that writes into the value: ${read}`, () => {
      const { compiler, editor } = bothHalves(vectors(`${ix}${clearing}return ${read};`));
      expect(compiler).toEqual([refusal('ix()', choice, 'w.d')]);
      expect(editor).toEqual([refusal('ix()', choice, 'w.d')]);
    });
  it('an element that a later argument writes, and a list that a callback writes', () => {
    const objects =
      `"use typeshade";\n${DECLARED}class L { ao: array<V, 2> | undefined = [new V(), new V()]; a: array<f32, 2> | undefined = [1., 1.]; }\n` +
      'function r2(o: V, k: f32): f32 { return o.v * 10. + k; }\n';
    for (const [body, writer, choice, field] of [
      [
        'const go = (): f32 => { if (w.ao !== undefined) { w.ao[1].v = 9.; } return 1.; }; const vs = [new V(), new V()]; const cl = (): void => { w.ao = undefined; }; w.ao = [new V(), new V()]; cl(); return r2((w.ao ?? vs)[1], go());',
        'go()',
        'w.ao ?? vs',
        'w.ao',
      ],
      [
        'const go = (): f32 => { if (w.ao !== undefined) { w.ao[1].v = 9.; } return 1.; }; const vs = [new V(), new V()]; const o = new V(); const cl = (): void => { w.ao = undefined; }; w.ao = [new V(), new V()]; cl(); return r2(o.v < 5. ? (w.ao ?? vs)[1] : o, go());',
        'go()',
        'w.ao ?? vs',
        'w.ao',
      ],
      [
        'let n = 0.; const cl = (): void => { w.a = undefined; }; const each = (e: f32): void => { n = n * 10. + e; if (w.a !== undefined) { w.a[1] = 9.; } }; w.a = [2., 3.]; cl(); (w.a ?? [8., 9.]).forEach(each); return n;',
        'each',
        'w.a ?? [8., 9.]',
        'w.a',
      ],
    ] as const) {
      const { compiler, editor } = bothHalves(
        `${objects}export function f(): f32 { const w = new L(); ${body} }\n`,
      );
      expect(compiler).toContain(refusal(writer, choice, field));
      expect(editor).toContain(refusal(writer, choice, field));
    }
  });
  it('takes the same read after another test', () => {
    const source = vectors(
      `${ix}${clearing}w.d = vec2(4.); cl(); w.d = vec2(5.); if (w.q > 0.) { cl(); } if (w.d !== undefined) { return (w.d ?? vec2(3.))[ix()]; } return 7.;`,
    );
    for (const got of valuesOf(source)) expect(got).toBe(7);
  });
  it('a right side of another type', () => {
    const { compiler, editor } = bothHalves(
      `"use typeshade";\n${DECLARED}export function f(): f32 { ${START}const cl = (): void => { w.i = undefined; }; w.i = 2; cl(); return f32(w.i ?? w.q); }\n`,
    );
    const refusal =
      'typeshade TS8003: "??" gives i32 from "w.i" and f32 from "w.q", and a value has one type.';
    expect(compiler).toEqual([refusal]);
    expect(editor).toEqual([refusal]);
  });
});

describe('an array pattern with an empty place in a file that reads a field with "??"', () => {
  const HOLDER = `"use typeshade";
class W { p: f32 | undefined = 1.; }
const three = (): array<f32, 3> => [1., 2., 4.];
`;
  const CLEARED =
    'const w = new W(); w.p = 2.; const cl = (): void => { w.p = undefined; }; cl(); ';
  it.each([
    ['the middle', 'const [a, , c] = three(); return (w.p ?? 10.) + a + c;', 15],
    ['the first place', 'const [, b] = three(); return (w.p ?? 10.) + b;', 12],
  ])('takes %s', (_, body, value) => {
    const source = `${HOLDER}export function f(): f32 { ${CLEARED}${body} }\n`;
    for (const got of valuesOf(source)) expect(got).toBe(value);
  });
});
