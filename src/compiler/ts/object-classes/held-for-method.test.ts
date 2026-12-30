// Verifies: Rule 8.17, Rule 8.25 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { optimizeAt } from '../../../core/passes/opt/optimize.js';
import { NO_LIBRARY_WARNING, bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { fragmentProgram, typescriptValue } from '../../../testing/typescript-value.js';

function gives(before: string, body: string, expected: number): string {
  const source = fragmentProgram(body, `${before}\n`);
  const { result } = bothTake(source, { allowedWarnings: [NO_LIBRARY_WARNING] });
  expect(typescriptValue(source), 'TypeScript').toBe(expected);
  for (const level of ['O0', 'O1', 'O2'] as const)
    for (const run of [compileModule, compileModuleJs])
      expect(run(optimizeAt(result.module, level)).fns['f']!(), `${run.name} ${level}`).toBe(
        expected,
      );
  return result.wgsl!;
}

const refuses = (
  before: string,
  body: string,
  why: string,
  ...others: readonly string[]
): unknown =>
  bothRefuse(fragmentProgram(body, `${before}\n`), 'TS8099', [
    `A method of an object literal reads "p", which changes or may change after the literal exists, so the method must hold that same variable or object, and ${why}. That is not supported yet (change 0166, deviation D-1). To read "p", pass it to the method as an argument, and write it outside the method.`,
    ...others,
  ]);

const P = 'interface P { k: f32 }\ninterface Q { p: P }\n';
const BUMP = 'const o = { bump(): f32 { p.k += 1.; return p.k; } };';
const W = `${P}function w(p: P): f32 { ${BUMP} return o.bump(); }`;
const CALL = 'const p: P = { k: 3. };\nconst r = w(p);\nreturn r * 100. + p.k;';

describe('a method of an object literal writes the object parameter of the function around it (issue #2902)', () => {
  it('writes the caller object in the program of the issue', () => {
    const wgsl = gives(
      `${P}function w(p: P): void { const o = { bump(): f32 { p.k += 1.; return 0.; } }; o.bump(); }`,
      'const p: P = { k: 3. };\nw(p);\nreturn p.k;',
      4,
    );
    expect(wgsl).toContain('fn w(p_cell: u32)');
  });

  const members: readonly (readonly [string, string, number])[] = [
    ['a method', `${BUMP} return o.bump();`, 404],
    [
      'a getter',
      'const o = { get g(): f32 { p.k += 1.; return p.k; }, z(): f32 { return 0.; } }; return o.g;',
      404,
    ],
    ['a setter', 'const o = { set s(v: f32) { p.k += v; } }; o.s = 2.; return p.k;', 505],
    [
      'an arrow field',
      'const o: { f: (a: f32) => f32 } = { f: (a: f32): f32 => { p.k += a; return p.k; } }; return o.f(2.);',
      505,
    ],
    ['an increment', 'const o = { m(): void { p.k++; } }; o.m(); return p.k;', 404],
    ['a compound write', 'const o = { m(): void { p.k *= 2.; } }; o.m(); return p.k;', 606],
    [
      'a function that the method hands the object to',
      'const o = { m(): void { inc(p); } }; o.m(); return p.k;',
      404,
    ],
    [
      'a literal inside the method',
      'const o = { m(): void { const u = { n(): void { p.k += 1.; } }; u.n(); } }; o.m(); return p.k;',
      404,
    ],
    [
      'a local function inside the method',
      'const o = { m(): void { const h = (): void => { p.k += 1.; }; h(); } }; o.m(); return p.k;',
      404,
    ],
    [
      'a literal inside a local function',
      `const h = (): f32 => { ${BUMP} return o.bump(); }; h(); return h();`,
      505,
    ],
    [
      'two literals',
      `${BUMP} const u = { n(): void { p.k *= 2.; } }; o.bump(); u.n(); return o.bump();`,
      909,
    ],
  ];
  for (const [name, body, value] of members)
    it(`through ${name}`, () => {
      gives(
        `${P}function inc(q: P): void { q.k += 1.; }\nfunction w(p: P): f32 { ${body} }`,
        CALL,
        value,
      );
    });

  it('for a nested field, an array element, a field of an element and a class instance', () => {
    gives(
      `${P}function w(q: Q): f32 { const o = { m(): f32 { q.p.k += 1.; return q.p.k; } }; return o.m(); }`,
      'const q: Q = { p: { k: 3. } };\nconst r = w(q);\nreturn r * 100. + q.p.k;',
      404,
    );
    gives(
      'function w(p: array<f32, 2>): f32 { const o = { m(): f32 { p[1] += 1.; return p[1]; } }; return o.m(); }',
      'const a: array<f32, 2> = [1., 3.];\nconst r = w(a);\nreturn r * 100. + a[1];',
      404,
    );
    gives(
      `${P}function w(p: array<P, 2>): f32 { const o = { m(): f32 { p[1].k += 1.; return p[1].k; } }; return o.m(); }`,
      'const a: array<P, 2> = [{ k: 1. }, { k: 3. }];\nconst r = w(a);\nreturn r * 100. + a[1].k;',
      404,
    );
    gives(
      'class C { k: f32 = 3.; inc(): void { this.k += 1.; } }\nfunction w(p: C): f32 { const o = { m(): void { p.inc(); } }; o.m(); return p.k; }',
      'const c = new C();\nconst r = w(c);\nreturn r * 100. + c.k;',
      404,
    );
  });

  it('for an object that is handed on through two functions', () => {
    gives(
      `${W}\nfunction mid(q: P): f32 { return w(q) + q.k; }\nfunction top(r: P): f32 { return mid(r) + r.k; }`,
      'const p: P = { k: 3. };\nconst r = top(p);\nreturn r * 100. + p.k;',
      1204,
    );
  });

  it('for an object that two parameters name', () => {
    gives(
      `${P}function w(p: P, q: P): f32 { const o = { m(): f32 { p.k += 1.; return q.k; } }; return o.m(); }`,
      'const p: P = { k: 3. };\nconst r = w(p, p);\nreturn r * 100. + p.k;',
      404,
    );
  });

  it('for each call of a loop, and for each object apart', () => {
    gives(
      W,
      'const p: P = { k: 3. };\nlet r = 0.;\nfor (let i = 0; i < 3; i++) { r += w(p); }\nreturn r * 100. + p.k;',
      1506,
    );
    gives(
      W,
      'const p: P = { k: 3. };\nconst q: P = { k: 10. };\nw(p); w(q); w(q);\nreturn p.k * 100. + q.k;',
      412,
    );
  });

  it('for a literal that is returned, kept in a variable of a contract, or one of a union', () => {
    gives(
      `${P}function mk(p: P) { return { bump(): void { p.k += 1.; } }; }`,
      'const p: P = { k: 3. };\nconst o = mk(p);\no.bump();\np.k *= 2.;\no.bump();\nreturn p.k;',
      9,
    );
    gives(
      `${P}interface K { m(): f32 }\nfunction mk(p: P): K { return { m(): f32 { p.k += 1.; return p.k; } }; }`,
      'const p: P = { k: 3. };\nlet o = mk(p);\no.m();\nreturn o.m() * 100. + p.k;',
      505,
    );
    gives(
      `${P}interface K { m(): f32 }\nfunction w(p: P): f32 { const o: K = p.k > 5. ? { m(): f32 { p.k -= 1.; return p.k; } } : { m(): f32 { p.k += 1.; return p.k; } }; return o.m(); }`,
      CALL,
      404,
    );
  });

  it('reads what the caller, a method or a called function writes after the literal exists', () => {
    gives(
      `${P}function w(p: P): f32 { const o = { m(): f32 { return p.k; } }; p.k = 9.; return o.m(); }`,
      CALL,
      909,
    );
    gives(
      `${P}function inc(q: P): void { q.k += 1.; }\nfunction w(p: P): f32 { const o = { m(): f32 { return p.k; } }; inc(p); return o.m(); }`,
      CALL,
      404,
    );
    gives(
      `${P}function mk(p: P) { return { m(): f32 { return p.k; } }; }`,
      'const p: P = { k: 3. };\nconst o = mk(p);\np.k = 7.;\nreturn o.m();',
      7,
    );
  });

  it('writes a number of the function around a local function', () => {
    gives(
      '',
      'let n = 3.;\nconst h = (): f32 => { const o = { m(): f32 { n += 1.; return n; } }; return o.m(); };\nreturn h() * 100. + n;',
      404,
    );
  });
});

describe('a copy of the parameter where nothing writes while the literal lives (issue #2902)', () => {
  const READ = `${P}function set(q: P): void { q.k = 5.; }\nfunction w(p: P): f32 { const o = { m(): f32 { return p.k; } }; return o.m(); }`;
  it('takes a field and an element of the caller, as before', () => {
    const wgsl = gives(
      READ,
      'const q: Q = { p: { k: 3. } };\nset(q.p);\nconst a: array<P, 2> = [{ k: 1. }, { k: 2. }];\nreturn w(q.p) * 100. + w(a[1]);',
      502,
    );
    expect(wgsl).not.toContain('_cell');
  });
  const LATE = 'const p: P = { k: 3. };\nconst f = mk(p);\np.k = 7.;\nreturn f();';
  const KEEP = 'const o = { m(): f32 { return p.k; } };';
  it('holds the object where a function value takes the literal out of the function', () => {
    gives(`${P}type F = () => f32;\nfunction mk(p: P): F { ${KEEP} return () => o.m(); }`, LATE, 7);
    gives(
      `${P}type F = () => f32;\nfunction mk(p: P): F { const f: F = p.k > 0. ? () => p.k : () => 0.; ${KEEP} o.m(); return f; }`,
      LATE,
      7,
    );
    gives(
      `${P}type F = () => f32;\ninterface H { f: F }\nfunction set(p: P, h: H): void { ${KEEP} h.f = () => o.m(); }`,
      'const p: P = { k: 3. };\nconst h: H = { f: () => 1. };\nset(p, h);\np.k = 7.;\nreturn h.f();',
      7,
    );
  });
  it('holds the object where the literal is stored in an array or a returned object', () => {
    gives(
      `${P}interface K { m(): f32 }\nfunction put(p: P, a: array<K, 1>): void { a[0] = { m(): f32 { return p.k; } }; }`,
      'const p: P = { k: 3. };\nconst a: array<K, 1> = [{ m(): f32 { return 1.; } }];\nput(p, a);\np.k = 7.;\nreturn a[0].m();',
      7,
    );
    gives(
      `${P}interface K { m(): f32 }\ninterface H { a: K }\nfunction mk(p: P): H { const h: H = { a: { m(): f32 { return p.k; } } }; return h; }`,
      'const p: P = { k: 3. };\nconst h = mk(p);\np.k = 7.;\nreturn h.a.m();',
      7,
    );
  });
  const own: (readonly [string, string, string, number])[] = [
    ['a field of its own object', '', `const a: P = { k: 0. }; a.k += p.k; ${KEEP}`, 10],
    ['its own variable as a whole', '', `let a: P = { k: 0. }; a = { k: 2. }; ${KEEP}`, 7],
    [
      'the field of an object that it builds',
      'class C { a: P; constructor() { this.a = { k: 2. }; } }',
      `const c = new C(); const a = c.a; ${KEEP}`,
      7,
    ],
  ];
  own.push(
    [
      'its own object through a function',
      'function inc(q: P): void { q.k += 1.; }',
      `const a: P = { k: 1. }; inc(a); ${KEEP}`,
      7,
    ],
    [
      'its own object through a method',
      'class C { k: f32 = 1.; inc(): void { this.k += 1.; } }\ninterface R { p: C }',
      `const a = new C(); a.inc(); ${KEEP}`,
      7,
    ],
  );
  for (const [name, before, body, value] of own)
    it(`keeps the copy where the function writes ${name}`, () => {
      gives(
        `${P}${before}\nfunction w(p: P): f32 { ${body} return o.m() + a.k; }`,
        'const q: Q = { p: { k: 3. } };\nq.p.k = 5.;\nreturn w(q.p);',
        value,
      );
    });
  it('keeps the copy where the function returns another object', () => {
    gives(
      `${P}function step(p: P): P { ${KEEP} const r: P = { k: 0. }; r.k = o.m() + 1.; return r; }`,
      'const q: Q = { p: { k: 3. } };\nconst r = step(q.p);\nq.p.k = 8.;\nreturn r.k * 10. + q.p.k;',
      48,
    );
  });
  it('holds the object where the literal leaves the function', () => {
    refuses(
      `${P}function mk(p: P) { return { m(): f32 { return p.k; } }; }`,
      'const q: Q = { p: { k: 3. } };\nconst o = mk(q.p);\nq.p.k = 7.;\nreturn o.m();',
      'a call passes it something that is no variable of its own, such as a field or an element',
    );
  });
});

describe('the index of a cell beside the names of the author (issue #2902)', () => {
  it('takes a name that nothing in the function has', () => {
    const wgsl = gives(
      `${P}function w(p: P, p_cell: f32): f32 { ${BUMP} return o.bump() + p_cell; }`,
      'const p: P = { k: 3. };\nconst r = w(p, 100.);\nreturn r * 100. + p.k;',
      10404,
    );
    expect(wgsl).toContain('fn w(p_cell_1: u32, p_cell: f32)');
    gives(
      `${P}let p_cell = 100.;\nfunction w(p: P): f32 { const o = { m(): f32 { p.k += 1.; return p.k + p_cell; } }; return o.m(); }`,
      CALL,
      10404,
    );
    gives(
      `${P}function w(p: P, p_: P): f32 { ${BUMP} const u = { m(): f32 { p_.k += 1.; return p_.k; } }; return o.bump() + u.m(); }`,
      'const p: P = { k: 3. };\nconst q: P = { k: 6. };\nreturn w(p, q) * 100. + p.k;',
      1104,
    );
  });
});

describe('a function named as a builtin (issue #2902)', () => {
  it('stays apart from the calls of the builtin', () => {
    gives(
      `${P}function min(p: P, a: f32): f32 { const o = { m(): f32 { p.k += a; return p.k; } }; return o.m(); }\nfunction low(a: f32): f32 { return Math.min(a, 4.); }`,
      'const p: P = { k: 3. };\nreturn min(p, 2.) * 10. + low(9.);',
      54,
    );
    gives(
      `${P}function abs(a: f32, p: P): f32 { const o = { m(): f32 { p.k += Math.abs(a); return p.k; } }; return o.m(); }`,
      'const p: P = { k: 3. };\nconst z = -7.;\nconst r = abs(-2., p);\nreturn r * 10. + Math.abs(z) + p.k;',
      62,
    );
  });
  it('stays apart for a function value', () => {
    gives(
      `${P}type F = (x: f32) => f32;\nfunction min(p: P, a: f32): f32 { const f: F = a > 100. ? (x: f32) => x : (x: f32) => { p.k += a; return p.k; }; return f(0.); }`,
      'const p: P = { k: 3. };\nconst r = min(p, 2.);\nreturn r * 10. + Math.min(r, 100.) + p.k;',
      60,
    );
  });
});

describe('a function that nothing calls (issue #2902)', () => {
  it('declares the cells that it reads', () => {
    const wgsl = gives(W, 'return 2.;', 2);
    expect(wgsl).toContain('var<private> cells_struct_P: array<P, 1>;');
    const made = gives(
      `${P}type F = (a: f32) => f32;\nfunction sq(a: f32): f32 { return a * a; }\nfunction mk(q: P): F { return (a: f32) => { q.k += a; return q.k; }; }`,
      'const h: array<F, 2> = [sq, sq];\nreturn h[0](2.);',
      4,
    );
    expect(made).toContain('var<private> cells_struct_P: array<P, 1>;');
  });
});

describe('a function value that calls a method of a literal (issue #2902)', () => {
  it('compiles where the literal is local, and leaves the next compile alone', () => {
    gives(
      `${P}type F = () => f32;\nfunction w(p: P): f32 { ${BUMP} const g: F = p.k > 100. ? () => 1. : () => o.bump(); return g(); }`,
      CALL,
      404,
    );
    gives('', 'return 1.;', 1);
  });
});

describe('a form that cannot hold the caller object is refused (issue #2902)', () => {
  it('a field, an element and a module variable of the caller', () => {
    const why =
      'a call passes it something that is no variable of its own, such as a field or an element';
    refuses(W, 'const q: Q = { p: { k: 3. } };\nw(q.p);\nreturn q.p.k;', why);
    refuses(W, 'const a: array<P, 2> = [{ k: 3. }, { k: 4. }];\nw(a[1]);\nreturn a[1].k;', why);
    refuses(
      `${W}\nlet mv: P = { k: 3. };`,
      'w(mv);\nreturn mv.k;',
      '"mv" is not a variable of "f"',
    );
  });
  it('an exported function', () => {
    refuses(
      W.replace('function w', 'export function w'),
      CALL,
      '"w" is exported, so a host passes it the object itself',
    );
  });
  it('a parameter that a method assigns as a whole', () => {
    refuses(
      `${P}function w(p: P): f32 { const o = { m(): f32 { p = { k: 9. }; return p.k; } }; return o.m(); }`,
      CALL,
      '"w" assigns "p" as a whole',
    );
  });
  it('a parameter that the function also returns', () => {
    refuses(
      `${P}function w(p: P): P { ${BUMP} o.bump(); return p; }`,
      'const p: P = { k: 3. };\nconst q = w(p);\nreturn q.k;',
      'the object of "p" is also stored, returned or given a second name',
    );
  });
  it('a parameter that a method gives back while a later argument writes it', () => {
    refuses(
      `${P}function ad(q: P, v: f32): f32 { return q.k * 10. + v; }\nfunction w(p: P): f32 { const o = { m(): P { return p; }, s(): f32 { p.k += 1.; return p.k; } }; return ad(o.m(), o.s()); }`,
      CALL,
      'the object of "p" is also stored, returned or given a second name',
      '"ad(o.m(), o.s())" passes an object, and a later argument may write into it. Which object it is depends on the run, so the function reads a copy from before that write, which is not supported yet. To read what the later argument wrote, take that argument in a const on a line of its own first. To read the object as it was, pass a copy of it.',
    );
  });
  it('names the function value where both hold the variable', () => {
    bothRefuse(
      fragmentProgram(
        'let t = 0.;\nwhile (t < 3.) { let n = 0.; const f = (): void => { n += 1.; }; const g: () => void = f; g(); const o = { q(): f32 { return n; } }; t += o.q(); }\nreturn t;',
      ),
      'TS8099',
      'This function value holds a variable in a cell, and a loop (or a function that a loop calls) creates cells without a count the compiler knows: that is not supported yet (change 0162, deviation D5: the cell of a by-reference capture). Create the function value outside the loop, or pass the variable as an argument.',
    );
  });
  it('a field that a literal inside a returned literal reads', () => {
    refuses(
      `${P}interface K { m(): f32 }\nfunction w(p: P): f32 { const o = { m(): K { return { m(): f32 { return p.k; } }; } }; const u = o.m(); return u.m(); }`,
      'const q: Q = { p: { k: 3. } };\nq.p.k = 4.;\nreturn w(q.p);',
      '"p" may name an object that already has a name',
    );
  });
  it('one object that a call reaches two ways', () => {
    bothRefuse(
      fragmentProgram(
        'const p: P = { k: 3. };\nreturn w(p, p);',
        `${P}function w(p: P, q: P): f32 { ${BUMP} o.bump(); return q.k; }\n`,
      ),
      'TS8099',
      'A method of an object literal holds a variable or an object in a cell, and a call passes it to "w" while code that "w" runs reads or writes the cell: one object reached two ways in one call is not supported yet (change 0162, deviation D5: the cell of a by-reference capture). Read what the call needs from it before the call, and pass that value.',
    );
  });
  it('a literal made in a loop with no count', () => {
    bothRefuse(
      fragmentProgram(
        'const p: P = { k: 3. };\nreturn w(p);',
        `${P}function w(p: P): f32 { while (p.k < 9.) { const q: P = { k: 1. }; const o = { m(): void { q.k += 1.; p.k += q.k; } }; o.m(); } return p.k; }\n`,
      ),
      'TS8099',
      'A method of an object literal holds a variable in a cell, and a loop (or a function that a loop calls) creates cells without a count the compiler knows: that is not supported yet (change 0162, deviation D5: the cell of a by-reference capture). Create the object literal outside the loop, or pass the variable as an argument.',
    );
  });
});
