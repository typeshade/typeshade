// Verifies: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { describe, it, expect } from 'bun:test';
import type { Node } from 'typescript/ast';
import type { ShaderType } from '../../../core/ir/types.js';
import { newCell } from './cells/registry.js';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { emitModuleAt } from '../../../core/backends/wgsl.js';

const HEAD = `"use typeshade";
type F = (a: f32) => f32; function sq(a: f32): f32 { return a * a; }
`;
const TAIL = `
@fragment export function fs(): vec4 { return vec4(main(), 0., 0., 1.); }`;

function gives(source: string, expected: number) {
  const { result } = bothTake(`${HEAD}${source}${TAIL}`);
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual([expected, 0, 0, 1]);
}

function refuses(source: string, shown: string, name: string, why: string) {
  bothRefuse(`${HEAD}${source}${TAIL}`, 'TS8099', [
    `"${shown}" is a function value, and it reads "${name}", which changes or may change after the value exists, so the value must hold that same variable or object, and ${why}. That is not supported yet (change 0162, deviation D5: the cell of a by-reference capture). Pass "${name}" as an argument, or call "${shown}" where its value is needed.`,
  ]);
}

const CLASS = `class C { k: f32 = 3.; mk(): F { return (a: f32) => a + this.k; } set7(): void { this.k = 7.; } }
`;
const MK = `interface P { k: f32 }
function mk(p: P): F { return (a: f32) => a + p.k; }
`;

describe('a function value that reads this (proposal 0162, D5)', () => {
  it('holds a copy where no write can follow', () => {
    gives(
      `${CLASS.replace('set7(): void { this.k = 7.; } ', '')}function main(): f32 { const c = new C(); const g: F = c.mk(); return g(2.); }`,
      5,
    );
  });
  it('reads the object after the caller writes it', () => {
    gives(
      `${CLASS}function main(): f32 { const c = new C(); const g: F = c.mk(); c.k = 7.; return g(2.); }`,
      9,
    );
  });
  it('reads the object after a method writes this', () => {
    gives(
      `${CLASS}function main(): f32 { const c = new C(); const g: F = c.mk(); c.set7(); return g(2.); }`,
      9,
    );
  });
  it('reads the object after a write by another name', () => {
    gives(
      `${CLASS}function main(): f32 { const c = new C(); const d = c; const g: F = c.mk(); d.k = 7.; return g(2.); }`,
      9,
    );
  });
  it('writes the caller object', () => {
    gives(
      `class C { k: f32 = 3.; mk(): F { return (a: f32) => { this.k += 1.; return this.k + a; }; } }
function main(): f32 { const c = new C(); const g: F = c.mk(); g(0.); g(0.); return c.k; }`,
      5,
    );
  });
  it('keeps each object apart', () => {
    gives(
      `${CLASS}function main(): f32 { const c = new C(); const d = new C(); const g: F = c.mk(); const h: F = d.mk(); d.k = 10.; return g(2.) + h(2.) * 100.; }`,
      1205,
    );
  });
});

describe('a function value that reads an object parameter (proposal 0162, D5)', () => {
  it('holds a copy where no write can follow', () => {
    gives(
      `${MK}function main(): f32 { const p: P = { k: 3. }; const g: F = mk(p); return g(2.); }`,
      5,
    );
  });
  it('reads the object after the caller writes it', () => {
    gives(
      `${MK}function main(): f32 { const p: P = { k: 3. }; const g: F = mk(p); p.k = 7.; return g(2.); }`,
      9,
    );
  });
  it('reads the object after a write by another name', () => {
    gives(
      `${MK}function main(): f32 { const p: P = { k: 3. }; const q = p; const g: F = mk(p); q.k = 7.; return g(2.); }`,
      9,
    );
  });
  it('reads the object after a call that takes it writes it', () => {
    gives(
      `${MK}function w(p: P): void { p.k = 7.; }
function main(): f32 { const p: P = { k: 3. }; const g: F = mk(p); w(p); return g(2.); }`,
      9,
    );
  });
  it('reads the object after a function hands it on to one that writes it', () => {
    gives(
      `${MK}function w(p: P): void { p.k = 7.; }
function hand(p: P): void { w(p); }
function main(): f32 { const p: P = { k: 3. }; const g: F = mk(p); const q = p; hand(q); return g(2.); }`,
      9,
    );
  });
  it('reads the object after a method hands this on', () => {
    gives(
      `class C { k: f32 = 3.; mk(): F { return (a: f32) => a + this.k; } set7(): void { this.k = 7.; } on(): void { this.set7(); } }
function hand(c: C): void { c.on(); }
function main(): f32 { const c = new C(); const g: F = c.mk(); hand(c); return g(2.); }`,
      9,
    );
  });
  it('writes the object through a function that the value hands it on to', () => {
    gives(
      `interface P { k: f32 }
function w(p: P): void { p.k = 7.; }
function hand(p: P): void { w(p); }
function mk(p: P): F { return (a: f32) => { hand(p); return a + p.k; }; }
function main(): f32 { const p: P = { k: 3. }; const g: F = mk(p); const v = g(1.); return v * 10. + p.k; }`,
      87,
    );
  });
  it('keeps the object a loop test makes apart from the one the value holds', () => {
    gives(
      `${MK}function by(p: P, x: f32): f32 { p.k += x; return p.k; }
function main(): f32 { const p: P = { k: 3. }; const g: F = mk(p); let n: i32 = 0; while (by({ k: 1. }, f32(n)) < 4.) { n++; by(p, 1.); } return g(f32(n)); }`,
      9,
    );
  });
  it('writes the caller object, and holds it through a second function', () => {
    gives(
      `interface P { k: f32 }
function mk(p: P): F { return (a: f32) => { p.k += 1.; return p.k + a; }; }
function mid(q: P): F { return mk(q); }
function main(): f32 { const p: P = { k: 3. }; const g: F = mid(p); g(0.); return p.k; }`,
      4,
    );
  });
  it('writes a class object and an array', () => {
    gives(
      `class P { k: f32 = 3.; }
function mk(p: P): F { return (a: f32) => { p.k += 1.; return p.k + a; }; }
function main(): f32 { const p = new P(); const g: F = mk(p); g(0.); return p.k; }`,
      4,
    );
    gives(
      `function mk(p: array<f32, 2>): F { return (a: f32) => { p[0] += 1.; return p[0] + a; }; }
function main(): f32 { const p: array<f32, 2> = [3., 4.]; const g: F = mk(p); g(0.); return p[0]; }`,
      4,
    );
  });
  it('refuses where the caller passes a field', () => {
    refuses(
      `${MK}interface Q { p: P }
function main(): f32 { const q: Q = { p: { k: 3. } }; const g: F = mk(q.p); q.p.k = 7.; return g(2.); }`,
      'mk_value',
      'p',
      'a call passes it something that is no variable of its own, such as a field or an element',
    );
  });
  it('refuses where the caller rebinds the variable', () => {
    refuses(
      `${MK}function main(): f32 { let p: P = { k: 3. }; const g: F = mk(p); p.k = 1.; p = { k: 7. }; return g(2.); }`,
      'mk_value',
      'p',
      'an object of the type of "p" is assigned as a whole somewhere',
    );
  });
});

describe('a function value that reads an optional object (proposal 0162, D5)', () => {
  const MAYBE = `interface P { k: f32 }
function mo(p?: P): F { return (a: f32) => p === undefined ? a : a + p.k; }
`;
  it('holds a copy where no write can follow', () => {
    gives(
      `${MAYBE}function main(): f32 { const p: P = { k: 3. }; const g: F = mo(p); const h: F = mo(); return g(2.) + h(2.) * 10.; }`,
      25,
    );
  });
  it('takes a new object while another object of the type is written', () => {
    gives(
      `${MAYBE}function main(): f32 { const g: F = mo({ k: 3. }); const r: P = { k: 1. }; r.k = 5.; return g(2.) + r.k * 10.; }`,
      55,
    );
  });
  it('refuses the object of the caller where a write can follow', () => {
    refuses(
      `${MAYBE}function main(): f32 { const p: P = { k: 3. }; const g: F = mo(p); p.k = 7.; return g(2.); }`,
      'mo_value',
      'p',
      'a call passes it something that is no variable of its own, such as a field or an element',
    );
  });
  it('reads an optional field after the caller writes it', () => {
    gives(
      `interface P { k: f32 } interface O { p: P | undefined }
function main(): f32 { const o: O = { p: undefined }; let g: F = sq; g = (a: f32) => o.p === undefined ? a : a * 10.; const x = g(2.); o.p = { k: 1. }; return x + g(2.) * 10.; }`,
      202,
    );
  });
});

describe('a function value of a nested function that reads an outer variable (D5)', () => {
  it('holds the value where no write can follow', () => {
    gives(
      `function main(): f32 { let k = 1.; const mk = (): F => (a: f32) => a + k; const g: F = mk(); return g(2.); }`,
      3,
    );
  });
  it('reads the variable after the enclosing body writes it', () => {
    gives(
      `function main(): f32 { let k = 1.; const mk = (): F => (a: f32) => a + k; const g: F = mk(); k = 5.; return g(2.); }`,
      7,
    );
  });
  it('reads a write in a loop that runs before the value is made', () => {
    gives(
      `function main(): f32 { let k = 1.; const mk = (): F => (a: f32) => a + k; let g: F = sq; for (let i = 0; i < 2; i++) { k += 1.; if (i == 0) { g = mk(); } } return g(2.); }`,
      5,
    );
  });
  it('reads through two nested functions', () => {
    gives(
      `function main(): f32 { let k = 1.; const mk = (): F => { const inner = (): F => (a: f32) => a + k; return inner(); }; const g: F = mk(); k = 5.; return g(2.); }`,
      7,
    );
  });
});

describe('a function value that reads an array (proposal 0162, D5)', () => {
  const XS = `const xs: array<f32, 2> = [3., 4.];`;
  for (const [form, write, expected] of [
    ['no write', '', 5],
    ['a write after it', 'xs[0] = 7.;', 9],
    ['a write by another name', 'const ys = xs; ys[0] = 7.;', 9],
  ] as const) {
    it(`reads a local array returned, assigned, in a field and in an element with ${form}`, () => {
      gives(
        `function mk(xs: array<f32, 2>): F { return (a: f32) => a + xs[0]; }
function main(): f32 { ${XS} const g: F = mk(xs); ${write} return g(2.); }`,
        expected,
      );
      gives(
        `function main(): f32 { ${XS} let g: F = sq; g = (a: f32) => a + xs[0]; ${write} return g(2.); }`,
        expected,
      );
      gives(
        `interface H { g: F }
function main(): f32 { ${XS} const h: H = { g: (a: f32) => a + xs[0] }; ${write} return h.g(2.); }`,
        expected,
      );
      gives(
        `function main(): f32 { ${XS} const gs: array<F, 1> = [(a: f32) => a + xs[0]]; ${write} return gs[0](2.); }`,
        expected,
      );
    });
  }
  it('refuses an object that is returned and then written', () => {
    refuses(
      `interface P { k: f32 }
function mk(g: array<F, 1>): P { const p: P = { k: 3. }; g[0] = (a: f32) => a + p.k; return p; }
function main(): f32 { const g: array<F, 1> = [sq]; const p = mk(g); p.k = 7.; return g[0](2.); }`,
      'mk_value',
      'p',
      'the object of "p" is also stored, returned or given a second name',
    );
  });
});

describe('a function that holds the function it is handed (proposal 0162, D5)', () => {
  const HOLD = `class P { v: f32 = 1.; }
function hold(f: F, y: f32): f32 { const g = f; return g(y); }
function both(f: F, h: F, y: f32): f32 { const g = f; h(y); return g(0.); }
class R { run(f: F, y: f32): f32 { const g = f; return g(y); } }
`;
  const holds: readonly [string, string, string][] = [
    ['a number', 'let o = 1.;', 'o'],
    ['a class object', 'const o = new P();', 'o.v'],
    ['an array', 'const o: array<f32, 2> = [1., 2.];', 'o[0]'],
  ];
  for (const [what, declared, place] of holds) {
    const write = `const f = (y: f32): f32 => { ${place} += y; return ${place}; };`;
    it(`writes ${what} of the caller`, () => {
      gives(
        `${HOLD}function main(): f32 { ${declared} ${write} const a = hold(f, 2.); return a + ${place} * 10.; }`,
        33,
      );
    });
    it(`writes ${what} of the caller through a method`, () => {
      gives(
        `${HOLD}function main(): f32 { ${declared} ${write} const r = new R(); const a = r.run(f, 2.); return a + ${place} * 10.; }`,
        33,
      );
    });
    it(`reads ${what} after another function that it is handed writes it`, () => {
      gives(
        `${HOLD}function main(): f32 { ${declared} const h = (y: f32): f32 => ${place}; ${write} const a = both(h, f, 2.); return a + ${place} * 10.; }`,
        33,
      );
    });
  }
  it('writes a parameter of the caller that holds a number', () => {
    gives(
      `${HOLD}function w(o: f32): f32 { const f = (y: f32): f32 => { o += y; return o; }; const a = hold(f, 2.); return a + o * 10.; }
function main(): f32 { return w(1.); }`,
      33,
    );
  });
});

describe('a function that takes a cell keeps its own name (proposal 0162, D5)', () => {
  const named = (name: string) =>
    `interface P { k: f32 }
function ${name}(p: P): F { return (a: f32) => a + p.k; }
function main(): f32 { const p: P = { k: 3. }; const g = ${name}(p); p.k = 7.; return g(2.); }`;
  it('is called by the name it is declared with where WGSL reserves the name', () => {
    gives(named('use'), 9);
    const { result } = bothTake(`${HEAD}${named('use')}${TAIL}`);
    const wgsl = emitModuleAt(result.module, 'O0');
    const declared = [...wgsl.matchAll(/fn (\w+)\(/g)].map((m) => m[1]);
    const called = [...wgsl.matchAll(/\buse\w*(?=\()/g)].map((m) => m[0]);
    expect(called.length).toBeGreaterThan(0);
    expect(called.filter((name) => !declared.includes(name))).toEqual([]);
  });
  it('is not taken for a builtin of the same name', () => {
    gives(named('transpose'), 9);
  });
});

describe('a function value that calls a method of an object literal (proposal 0162, D5)', () => {
  const literal = (more: string) =>
    `let c: f32 = 1.;
function main(): f32 { const o = { k: 2., m(): f32 { return this.k; } }; const g: F = c > 5. ? sq : (a: f32) => o.m() + a; ${more} return g(1.); }`;
  it('reads the object, whose struct a later pass declares', () => {
    gives(literal(''), 3);
  });
  it('reads the object after the code around it writes it', () => {
    gives(literal('o.k = 7.;'), 8);
  });
  it('refuses more storage than the cells may take', () => {
    const { result } = bothHalves(
      `${HEAD}${literal('').replace('k: 2.,', 'k: 2., xs: array<f32, 2000>(),')}${TAIL}`,
    );
    expect(result.diagnostics.map((d) => d.code)).toContain('TS8099');
  });
});

describe('the cells of a program that is read more than once (proposal 0162, D5)', () => {
  const P = `class P { j: f32 = 2.; k: f32 = 1.; }
`;
  it('declares the cells of a function that nothing calls', () => {
    const source = `${P}function mk(q: P): F { return (a: f32) => { q.k += a; return q.k; }; }
function main(): f32 { const h: array<F, 2> = [sq, sq]; return h[0](2.); }`;
    gives(source, 4);
    const { result } = bothTake(`${HEAD}${source}${TAIL}`);
    expect(result.wgsl).toContain('cells_struct_P[');
    expect(result.wgsl).toContain('var<private> cells_struct_P:');
  });
  it('follows a function value whose captures change from one reading to the next', () => {
    gives(
      `${P}function main(): f32 {
  const q = new P(); q.k = 3.;
  const g: array<F, 2> = [(a: f32): f32 => q.j, (a: f32): f32 => q.k];
  const h: array<F, 2> = [sq, sq];
  for (let i = 0; i < 2; i++) { const z = 1.; h[i] = (a: f32) => z + f32(i); }
  return g[0](1.) + g[1](1.) * 10. + h[1](2.);
}`,
      34,
    );
  });
  it('keeps a parameter whose name is the name of an index', () => {
    gives(
      `${P}function mk(p: P, p_cell: f32): F {
  let g: F = sq; g = (a: f32) => { p.k += a; return p.k + p_cell; }; return g;
}
function main(): f32 { const p = new P(); const g = mk(p, 100.); return g(3.) + p.k; }`,
      108,
    );
  });
});

describe('a function that takes a cell and has the name of a builtin (proposal 0162, D5)', () => {
  it('stays apart from the calls of the builtin', () => {
    gives(
      `${MK}function min(p: P, a: f32): f32 {
  const f: F = a > 100. ? sq : (x: f32) => { p.k += a; return p.k + x; };
  return f(0.);
}
function main(): f32 { const p: P = { k: 3. }; const r = min(p, 2.); return r * 10. + Math.min(r, 100.) + p.k; }`,
      60,
    );
  });
});

describe('a compile that starts after another one stopped', () => {
  it('keeps no cell of the earlier program', () => {
    const lost: ShaderType = { kind: 'struct', name: 'Lost' };
    newCell(lost, { op: 'construct', type: lost, args: [] }, {} as Node);
    gives('function main(): f32 { return sq(3.); }', 9);
  });
});

describe('a cell in a counted loop (proposal 0162, D5)', () => {
  const TWO = `const gs: array<F, 2> = [sq, sq];`;
  const read = `return gs[0](0.) + gs[1](0.) * 100.;`;
  it('makes a new cell on each trip, so two values hold two variables', () => {
    gives(
      `function main(): f32 { ${TWO} for (let i = 0; i < 2; i++) { let k = 1.; gs[i] = (a: f32) => a + k; k = k + f32(i) * 4.; } ${read} }`,
      501,
    );
  });
  it('multiplies nested loops and counts the calls in them', () => {
    gives(
      `function mk(v: f32): F { let n = v; return (a: f32) => { n += 1.; return n + a; }; }
function main(): f32 { let s = 0.; for (let i = 0; i < 3; i++) { for (let j = 0; j < 2; j++) { const g = mk(f32(i)); s += g(0.); } } return s; }`,
      12,
    );
  });
  it('gives each trip its own loop counter', () => {
    gives(
      `function main(): f32 { ${TWO} for (let i = 0; i < 2; i++) { gs[i] = (x: f32) => f32(i); } ${read} }`,
      100,
    );
  });
  it('refuses where the count is unknown', () => {
    bothRefuse(
      `${HEAD}function mk(v: f32): F { let n = v; return (a: f32) => { n += 1.; return n + a; }; }
function main(): f32 { let s = 0.; let i = 0; while (i < 3) { const g = mk(1.); s += g(0.); i++; } return s; }${TAIL}`,
      'TS8099',
      'This function value holds a variable in a cell, and a loop (or a function that a loop calls) creates cells without a count the compiler knows: that is not supported yet (change 0162, deviation D5: the cell of a by-reference capture). Create the function value outside the loop, or pass the variable as an argument.',
    );
  });
  it('refuses more cells than the private storage it gives them', () => {
    bothRefuse(
      `${HEAD}function mk(v: f32): F { let n = v; return (a: f32) => { n += 1.; return n + a; }; }
function main(): f32 { let s = 0.; for (let i = 0; i < 2000; i++) { const g = mk(1.); s += g(0.); } return s; }${TAIL}`,
      'TS8099',
      'This function value holds a variable in a cell, and the cells of one invocation would take 8000 bytes, above the 4096 the compiler gives them: that is not supported yet (change 0162, deviation D5: the cell of a by-reference capture). Create fewer function values, or pass the variable as an argument.',
    );
  });
});

describe('a form that cannot hold one object keeps its refusal (D5)', () => {
  it('refuses an exported function that would take a cell', () => {
    refuses(
      `interface P { k: f32 }
export function mk(p: P): F { return (a: f32) => { p.k += 1.; return p.k + a; }; }
function main(): f32 { const p: P = { k: 3. }; const g: F = mk(p); return g(2.); }`,
      'mk_value',
      'p',
      '"mk" is exported, so a host passes it the object itself',
    );
  });
  it('names a variable that a function reaches through another function', () => {
    for (const before of ['', 'let p = 2.;\n']) {
      refuses(
        `interface P { k: f32 }
${before}export function w(p: P): f32 { const h = (a: f32): f32 => p.k + a; const g = (): f32 => { const v: F = h; return v(1.); }; p.k = 4.; return g(); }
function main(): f32 { return 1.; }`,
        'h',
        'p',
        '"w" is exported, so a host passes it the object itself',
      );
    }
  });
  it('refuses a loop counter that the body writes', () => {
    bothRefuse(
      `${HEAD}function main(): f32 { let g: F = sq; for (let n = 0; n < 1; n++) { n += 0; g = (a: f32): f32 => a + f32(n); } return g(2.); }${TAIL}`,
      'TS8099',
      [
        '"main_value" is a function value, and it reads "n", which it or the code around it writes after the value exists: a function value that holds a changing variable is not supported yet (change 0162, deviation D5: the cell of a by-reference capture). Pass "n" as an argument, or call "main_value" where its value is needed.',
        'Unsupported expression "(a: f32): f32 => a + f32(n)".',
      ],
    );
  });
});
