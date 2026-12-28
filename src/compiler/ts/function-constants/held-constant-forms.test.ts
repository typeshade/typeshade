// Verifies: Rule 6.3, Rule 8.13, Rule 8.16, Rule 8.17 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import { compile } from '../compile.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';

const head = `"use typeshade";
type F = (a: f32) => f32;
type Op = (a: f32, b: f32) => f32;
function sq(a: f32): f32 { return a * a; }
function tw(a: f32): f32 { return a * 2.; }
class K { static h(a: f32): f32 { return a * 3.; } }
function ap(g: F, x: f32): f32 { return g(x); }
function ap2(g: Op, x: f32): f32 { return g(x, x); }
`;

const program = (decl: string, body: string): string =>
  `${head}${decl}\n@fragment export function fs(): vec4 { ${body} }`;

const of = (value: string): string => `return ${value};`;

function gives(decl: string, value: string, expected: number[]) {
  const { result } = bothTake(program(decl, of(value)));
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
}

function runs(decl: string, body: string, expected: number[]) {
  const { result } = bothTake(program(decl, body));
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
}

describe('a constant whose name is a field it holds (change 0214)', () => {
  it('is read through the field', () => {
    gives(
      'const g: { g: F, n: f32 } = { g: sq, n: 2. };',
      'vec4(g.g(g.n), 0., 0., 1.)',
      [4, 0, 0, 1],
    );
  });
});

describe('a namespace constant that names a function, used as a value (change 0214)', () => {
  it.each([
    ['namespace M { export const g = sq; }', 9],
    ['namespace M { export const g = K.h; }', 9],
    [
      'namespace N { export const q = (a: f32): f32 => a; } namespace M { export const g = N.q; }',
      3,
    ],
    ['const c0 = sq; namespace M { export const g = c0; }', 9],
    [
      'function id<T extends f32>(a: T): T { return a; } namespace M { export const g: F = id; }',
      3,
    ],
    ['namespace M { export const c0 = sq; export const g = c0; }', 9],
    ['namespace N { export const c = sq; } namespace M { export const g = N.c; }', 9],
  ])('is handed over and called: %s', (decl, value) => {
    gives(decl, 'vec4(ap(M.g, 3.), M.g(3.), 0., 1.)', [value, value, 0, 1]);
  });
});

describe('a static method behind a namespace constant or a static field (change 0214)', () => {
  it.each([
    ['namespace S { export const g = K.h; }', 9],
    ['class S { static g = K.h; }', 9],
    ['class S { static h(a: f32): f32 { return a; } static g = S.h; }', 3],
  ])('is called: %s', (decl, value) => {
    gives(decl, 'vec4(S.g(3.), ap(S.g, 3.), 0., 1.)', [value, value, 0, 1]);
  });
  it('keeps a private field private', () => {
    const halves = bothHalves(
      program('class S { private static g = sq; }', of('vec4(S.g(1.), 0., 0., 1.)')),
    );
    expect(halves.compiler).toEqual([
      'typeshade TS8035: "S.g" is private, so only the body of "S" may name it. Reach it through a public member of "S".',
    ]);
  });
});

describe('an arrow of fewer parameters on a typed static field (change 0214)', () => {
  it('is handed over, held and called', () => {
    gives(
      'class S { static g: Op = (a) => a * 2.; }',
      'vec4(S.g(3., 1.), ap2(S.g, 3.), 0., 1.)',
      [6, 6, 0, 1],
    );
    runs(
      'class S { static g: Op = (a) => a * 2.; }',
      'const q: Op = S.g; return vec4(q(3., 1.), 0., 0., 1.);',
      [6, 0, 0, 1],
    );
    gives(
      'class S { static g: F = () => 3.; }',
      'vec4(S.g(1.), ap(S.g, 1.), 0., 1.)',
      [3, 3, 0, 1],
    );
  });
});

describe('a write the program makes to a held constant (change 0214)', () => {
  const written = (name: string): string =>
    `typeshade TS8035: Static field "S.${name}" holds a function and the program writes it, so it is a variable of the module, and a module variable that holds a function is not supported yet.`;
  it.each([
    ['static g: F = sq; static w(): void { S.g = tw; }', 'g'],
    ['static g = sq; static w(): void { S.g = tw; }', 'g'],
    ['static g: F = (a) => a; static w(): void { S.g = tw; }', 'g'],
    ['static g = (a: f32): f32 => a; static w(): void { S.g = tw; }', 'g'],
    ['static gs: array<F, 2> = [sq, tw]; static w(): void { S.gs[0] = tw; }', 'gs'],
  ])('says so of a static field: %s', (members, name) => {
    const halves = bothHalves(program(`class S { ${members} }`, of('vec4(1.)')));
    expect(halves.compiler).toEqual([written(name)]);
    expect(halves.editor).toContain(written(name));
  });
  it.each(['vec4(S.gs[0](1.))', 'vec4(S.g(1.), ap(S.g, 1.), 0., 1.)'])(
    'says it once where the field is also called: %s',
    (value) => {
      const name = value.includes('gs') ? 'gs' : 'g';
      const field = name === 'gs' ? 'static gs: array<F, 2> = [sq, tw];' : 'static g: F = sq;';
      const write = name === 'gs' ? 'S.gs[0] = tw;' : 'S.g = tw;';
      const halves = bothHalves(
        program(`class S { ${field} static w(): void { ${write} } }`, of(value)),
      );
      expect(halves.compiler).toEqual([written(name)]);
    },
  );
  it.each([
    ['const g = sq;', 'g = tw;'],
    ['const g: F = (a) => a;', 'g = tw;'],
    ['const g = sq;', 'g += 1.;'],
    ['const g = sq;', 'g++;'],
  ])('refuses a write to %s as to a module constant: %s', (decl, write) => {
    const halves = bothHalves(program(decl, `${write} return vec4(1.);`));
    expect(halves.compiler).toEqual([
      'typeshade TS8005: Cannot assign to "g" — it is a module const.',
    ]);
    expect(halves.editor).toContain(halves.compiler[0]!);
  });
});

describe('a static member named through a class that extends its own (change 0214)', () => {
  const chain = 'class J extends K { static q = 1.; }';
  it.each([
    ['const z = J.h;', 'vec4(z(3.), ap(z, 3.), 0., 1.)'],
    ['const z: F = J.h;', 'vec4(z(3.), ap(z, 3.), 0., 1.)'],
    ['namespace M { export const z = J.h; }', 'vec4(M.z(3.), ap(M.z, 3.), 0., 1.)'],
    ['class T { static z = J.h; }', 'vec4(T.z(3.), ap(T.z, 3.), 0., 1.)'],
  ])('is the inherited method: %s', (decl, value) => {
    gives(`${chain} ${decl}`, value, [9, 9, 0, 1]);
  });
  it('gives this the named class in a method and the declaring class in an arrow', () => {
    gives(
      `class S { static k = 10.; static m(a: f32): f32 { return a * this.k; } static g: F = (a) => a * this.k; }
class U extends S { static k = 100.; }
const m = U.m; const g: F = U.g;
namespace N { export const m = U.m; export const g = U.g; }
class T { static m = U.m; static g = U.g; }`,
      'vec4(m(2.) + g(2.), N.m(2.) + N.g(2.), T.m(2.) + T.g(2.), 1.)',
      [220, 220, 220, 1],
    );
  });
});

describe('a satisfies function in a namespace, read as a value (change 0214)', () => {
  it('is handed over, held and mapped', () => {
    const decl = 'namespace M { export const g = ((a) => a * 2.) satisfies F; } const q: F = M.g;';
    runs(
      decl,
      'const xs: array<f32, 2> = [1., 2.]; const ys = xs.map(M.g); return vec4(ap(M.g, 3.), q(3.), ys[0], ys[1]);',
      [6, 6, 2, 4],
    );
  });
});

describe('this in an arrow function on a static field is the declaring class (change 0214)', () => {
  const chain = (field: string, more = ''): string =>
    `class S { static k = 10.; static h(a: f32): f32 { return a; } static g: F = ${field}; }
class U extends S { static k = 100.; static h(a: f32): f32 { return a * 50.; }${more} }`;
  it.each([
    [chain('(a) => a * this.k'), 'vec4(U.g(2.) + S.g(1.), ap(U.g, 2.), 0., 1.)', [30, 20, 0, 1]],
    [chain('(a) => this.h(a) + 1.'), 'vec4(U.g(2.), ap(U.g, 2.), 0., 1.)', [3, 3, 0, 1]],
    [
      'class S { static k = 10.; static g = (a: f32): f32 => a * this.k; }\nclass U extends S { static k = 100.; }',
      'vec4(U.g(2.), ap(U.g, 2.), 0., 1.)',
      [20, 20, 0, 1],
    ],
    [
      chain('(a) => a * this.k', ' static m(x: f32): f32 { return super.g(x) + this.g(x); }'),
      'vec4(U.m(1.), 0., 0., 1.)',
      [20, 0, 0, 1],
    ],
    [
      'class S { static g: F = (a) => a * 10.; }\nclass U extends S { static g: F = (a) => a + 1.; }\nclass V extends U {}',
      'vec4(U.g(2.), V.g(2.), S.g(2.), 1.)',
      [3, 3, 20, 1],
    ],
  ])('gives the JavaScript value: %s', (decl, value, expected) => {
    gives(decl, value, expected);
  });
  it('calls one function through the class that extends', () => {
    const emit = (value: string) =>
      compile(program(chain('(a) => a * this.k'), of(value)), { fileName: 'a.shade.ts' }).wgsl;
    expect(emit('vec4(U.g(2.) + S.g(1.))')).toBe(emit('vec4(S.g(2.) + S.g(1.))'));
  });
  it('keeps the this of the call for a function expression', () => {
    const { module, diagnostics } = compile(
      program(chain('function (a) { return a * this.k; }'), of('vec4(U.g(2.), S.g(1.), 0., 1.)')),
      { fileName: 'a.shade.ts' },
    );
    expect(diagnostics).toEqual([]);
    for (const run of [compileModule, compileModuleJs])
      expect(run(module).fns.fs!(), run.name).toEqual([200, 10, 0, 1]);
  });
});

describe('f64 constants that hold functions (change 0214)', () => {
  it('takes a typed constant, a name and an array', () => {
    const { result } = bothTake(
      `"use typeshade";
type G = (a: f64) => f64;
function sq(a: f64): f64 { return a * a; }
const typed: G = (a) => a + a;
const named: G = sq;
const gs: array<G, 2> = [sq, typed];
@fragment export function fs(i: location<0, f32>): vec4 {
  const x: f64 = f64(3.);
  return vec4(f32(typed(x)), f32(named(x)), f32(gs[u32(i)](x)), 1.);
}`,
      { allowedWarnings: ['Backend emit failed'] },
    );
    for (const run of [compileModule, compileModuleJs]) {
      expect(run(result.module).fns.fs!(0), run.name).toEqual([6, 9, 9, 1]);
      expect(run(result.module).fns.fs!(1), run.name).toEqual([6, 9, 6, 1]);
    }
  });
});

describe('a list at the top that holds a member of a class (change 0214)', () => {
  const loop = (list: string, more = ''): string =>
    `let r = 0.; for (let i = 0; i < 2; i++) { r = r * 10. + ${list}[i](3.${more}); } return vec4(r, 0., 0., 1.);`;

  it.each([
    ['const y: array<F, 2> = [K.h, sq];', 'y'],
    ['const y = [K.h, sq];', 'y'],
    ['class J extends K { static q = 1.; } const y = [J.h, sq];', 'y'],
    ['const w: { y: array<F, 2> } = { y: [K.h, sq] };', 'w.y'],
    ['namespace M { export const y = [K.h, sq]; }', 'M.y'],
    ['class Q { static y = [K.h, sq]; }', 'Q.y'],
  ])('reads a static method: %s', (decl, list) => {
    runs(decl, loop(list), [99, 0, 0, 1]);
  });

  it.each([
    ['const z = K.h; const y: array<Op, 2> = [(a, b) => a, z];', 39],
    ['class Q { static n = K.h; } const y: array<Op, 2> = [(a, b) => a, Q.n];', 39],
    ['namespace N { export const c = sq; } const y: array<Op, 2> = [(a, b) => b, N.c];', 99],
  ])('takes a function of fewer parameters: %s', (decl, value) => {
    runs(decl, loop('y', ', 9.'), [value, 0, 0, 1]);
  });
});

describe('a wrong constant is refused once, whatever the program holds beside it (change 0214)', () => {
  const beside = [
    '',
    'const r9 = [K.h, sq];',
    'const r9: F = (a) => a <= 0. ? 0. : r9(a - 1.);',
    'function dq() { return 7; } let vq: u32 = 1;',
  ];
  it.each([
    ['const w = [sq, nope2];', 'typeshade TS8022: Unknown identifier "nope2".'],
    ['class Q { static w = [sq, nope2]; }', 'typeshade TS8022: Unknown identifier "nope2".'],
    [
      'namespace M { export const w = [sq, nope2]; }',
      'typeshade TS8022: Unknown identifier "nope2".',
    ],
    [
      'function two(a: f32, b: f32): f32 { return a + b; } const w: F = two;',
      'typeshade TS8003: Type mismatch: cannot let/const w (p1: f32) => f32 and (p1: f32, p2: f32) => f32. Types must match.',
    ],
  ])('%s', (decl, sentence) => {
    for (const other of beside)
      for (const order of [`${other} ${decl}`, `${decl} ${other}`]) {
        const halves = bothHalves(program(order, of('vec4(1.)')));
        expect(halves.compiler, order).toEqual([sentence]);
        expect(halves.editor, order).toContain(sentence);
      }
  });

  it('says nothing more at a call of an element', () => {
    const halves = bothHalves(program('const w = [sq, nope2];', of('vec4(w[0](1.), 0., 0., 1.)')));
    expect(halves.compiler).toEqual(['typeshade TS8022: Unknown identifier "nope2".']);
    expect(halves.editor).toEqual(halves.compiler);
  });
});

describe('a function that writes its object, behind a constant (change 0214, Rule 8.8)', () => {
  const objects = `class P { x: f32 = 1.; }
type W = (p: P) => void;
function setX(p: P): void { p.x = 5.; }
`;
  it.each([
    ['const g = setX;', 'g'],
    ['const g: W = setX;', 'g'],
    ['const g = setX; const k = g;', 'k'],
    ['class S { static g = setX; }', 'S.g'],
    ['namespace N { export const g = setX; }', 'N.g'],
    ['const gs = [setX, setX];', 'gs[1]'],
    ['const o: { g: W } = { g: setX };', 'o.g'],
  ])('writes the object of the caller: %s', (decl, name) => {
    const through = `${objects}${decl} function h(p: P): void { ${name}(p); }`;
    runs(through, `const p = new P(); ${name}(p); return vec4(p.x, 0., 0., 1.);`, [5, 0, 0, 1]);
    runs(through, 'const p = new P(); h(p); return vec4(p.x, 0., 0., 1.);', [5, 0, 0, 1]);
  });

  it('refuses a write in the arrow function itself, as the long form does', () => {
    const texts = [
      'const g: W = (p) => { p.x = 5.; };',
      'const g = (p: P): void => { p.x = 5.; };',
    ].map((decl) => {
      const halves = bothHalves(program(objects + decl, of('vec4(1.)')));
      expect(halves.editor).toEqual(halves.compiler);
      return halves.compiler.map((text) => text.replace(/\(.*$/s, ''));
    });
    expect(texts[0]).toHaveLength(1);
    expect(texts[1]).toEqual(texts[0]!);
  });
});
