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

const refuses = (before: string, body: string, why: string): unknown =>
  bothRefuse(fragmentProgram(body, `${before}\n`), 'TS8099', [
    `A method of an object literal reads "p", which changes or may change after the literal exists, so the method must hold that same variable or object, and ${why}. That is not supported yet (change 0166, deviation D-1). To read "p", pass it to the method as an argument, and write it outside the method.`,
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
  it('holds the object where the literal leaves the function', () => {
    refuses(
      `${P}function mk(p: P) { return { m(): f32 { return p.k; } }; }`,
      'const q: Q = { p: { k: 3. } };\nconst o = mk(q.p);\nq.p.k = 7.;\nreturn o.m();',
      'a call passes it something that is no variable of its own, such as a field or an element',
    );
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
