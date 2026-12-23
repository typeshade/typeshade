// Verifies: Rule 6.3, Rule 8.13, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import { compile } from '../compile.js';
import { hostFace } from '../host-face.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';

const head = `"use typeshade";
type F = (a: f32) => f32;
type Op = (a: f32, b: f32) => f32;
function sq(a: f32): f32 { return a * a; }
function tw(a: f32): f32 { return 2. * a; }
function ap(g: F, x: f32): f32 { return g(x); }
`;

const program = (decl: string, value: string): string =>
  `${head}${decl}\n@fragment export function fs(): vec4 { return ${value}; }`;

function gives(decl: string, value: string, expected: number[]) {
  const { result } = bothTake(program(decl, value));
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
  return result;
}

const emit = (decl: string, value: string) => {
  const r = compile(program(decl, value), { fileName: 'a.shade.ts' });
  return [r.wgsl, r.glsl];
};

const holder = 'class K { static h(x: f32): f32 { return x * 3.; } }\n';

describe('a module constant that names a function (change 0214, P2)', () => {
  it.each([
    ['const g = sq;', '9'],
    ['export const g: F = sq;', '9'],
    ['const h = sq; const g = h;', '9'],
    ['const g = sq2; function sq2(a: f32): f32 { return a * a; }', '9'],
    ['function id<T extends f32>(a: T): T { return a; } const g: F = id;', '3'],
    [`${holder}const g = K.h;`, '9'],
    [`${holder}const g: F = K.h;`, '9'],
    ['function h(a: f32) { return a * a; } const g: F = h;', '9'],
    ['const q: F = (a) => a * a; const g = q;', '9'],
    ['namespace N { export const h = sq; } const g = N.h;', '9'],
  ])('is another name of that function: %s', (decl, value) => {
    gives(decl, 'vec4(g(3.), 0., 0., 1.)', [Number(value), 0, 0, 1]);
  });
  it('is handed over, and drops an argument its function does not take', () => {
    gives('const g = sq;', 'vec4(g(3.), ap(g, 2.), 0., 1.)', [9, 4, 0, 1]);
    gives('const g: Op = sq;', 'vec4(g(3., 9.), 0., 0., 1.)', [9, 0, 0, 1]);
    const { result } = bothTake(`${head}
      let n: f32 = 0.;
      function next(): f32 { n += 1.; return n; }
      const g: Op = sq;
      @fragment export function fs(): vec4 { const x = g(next(), next()); return vec4(x, n, 0., 1.); }`);
    for (const run of [compileModule, compileModuleJs])
      expect(run(result.module).fns.fs!(), run.name).toEqual([1, 2, 0, 1]);
  });
  it('emits a direct call of the function', () => {
    const direct = emit('', 'vec4(sq(3.), 0., 0., 1.)');
    expect(emit('const g = sq;', 'vec4(g(3.), 0., 0., 1.)')).toEqual(direct);
    expect(emit('const g: F = sq; const h = g;', 'vec4(h(3.), 0., 0., 1.)')).toEqual(direct);
  });
  it.each([
    [
      'const g = later; const later = (a: f32): f32 => a;',
      '"later" is read before its declaration. Declare it above this line.',
    ],
    [
      'const a: F = b; const b: F = a; const g = a;',
      '"b" is read before its declaration. Declare it above this line.',
    ],
  ])('refuses a constant read before its declaration: %s', (decl, sentence) => {
    const halves = bothHalves(program(decl, 'vec4(1.)'));
    expect(halves.compiler).toContain(`typeshade TS8022: ${sentence}`);
    expect(halves.editor).toContain(`typeshade TS8022: ${sentence}`);
  });
  it('says one sentence of a constant that names itself', () => {
    const halves = bothHalves(program('const g: F = g;', 'vec4(g(1.))'));
    expect(halves.compiler).toEqual(['typeshade TS8022: Unknown identifier "g".']);
    expect(halves.editor).toContain(halves.compiler[0]!);
  });
  it.each([
    [
      'function h(a: vec2): f32 { return a.x; } const g: F = h;',
      '(p1: f32) => f32 and (p1: vec2) => f32',
    ],
    [
      'function h(a: f32): vec2 { return vec2(a); } const g: F = h;',
      '(p1: f32) => f32 and (p1: f32) => vec2',
    ],
    [
      'function h(a: f32, b: f32): f32 { return a; } const g: F = h;',
      '(p1: f32) => f32 and (p1: f32, p2: f32) => f32',
    ],
    ['const g: f32 = sq;', 'f32 and (p1: f32) => f32'],
  ])('refuses a function that does not fit: %s', (decl, pair) => {
    const halves = bothHalves(program(decl, 'vec4(1.)'));
    expect(halves.compiler).toEqual([
      `typeshade TS8003: Type mismatch: cannot let/const g ${pair}. Types must match.`,
    ]);
    expect(halves.editor).toContain(halves.compiler[0]!);
  });
});

describe('a module constant that holds functions (change 0214, P3)', () => {
  it.each([
    'const gs: array<F, 2> = [sq, (a) => a + 1.];',
    'const gs: array<F, 2> = [sq, (a: f32): f32 => a + 1.];',
  ])('takes functions in an array: %s', (decl) => {
    gives(decl, 'vec4(gs[0](2.), gs[1](2.), 0., 1.)', [4, 3, 0, 1]);
  });
  it('infers the array, branches on the tag and reads it by another name', () => {
    gives('const gs = [sq, tw];', 'vec4(gs[0](3.), gs[1](3.), 0., 1.)', [9, 6, 0, 1]);
    gives('const gs = [sq]; const h = gs;', 'vec4(h[0](2.), 0., 0., 1.)', [4, 0, 0, 1]);
    const { result } = bothTake(`${head}const gs: array<F, 2> = [sq, tw];
      @fragment export function fs(i: location<0, f32>): vec4 { return vec4(gs[u32(i)](3.), 0., 0., 1.); }`);
    for (const run of [compileModule, compileModuleJs]) {
      expect(run(result.module).fns.fs!(0), run.name).toEqual([9, 0, 0, 1]);
      expect(run(result.module).fns.fs!(1), run.name).toEqual([6, 0, 0, 1]);
    }
  });
  it('takes functions in an object and in an array of objects', () => {
    gives('const o: { g: F } = { g: sq };', 'vec4(o.g(3.), 0., 0., 1.)', [9, 0, 0, 1]);
    gives('const o: { g: F } = { g: (a) => a + 5. };', 'vec4(o.g(3.), 0., 0., 1.)', [8, 0, 0, 1]);
    gives(
      'const os: array<{ g: F }, 1> = [{ g: sq }];',
      'vec4(os[0].g(3.), 0., 0., 1.)',
      [9, 0, 0, 1],
    );
    gives('namespace N { export const gs = [sq]; }', 'vec4(N.gs[0](2.), 0., 0., 1.)', [4, 0, 0, 1]);
  });
  it('keeps a write refused and a later constant refused', () => {
    const write = bothHalves(
      `${head}const gs = [sq, tw];\n@fragment export function fs(): vec4 { gs[0] = tw; return vec4(1.); }`,
    );
    expect(write.compiler).toEqual([
      'typeshade TS8005: Cannot assign to "gs" — it is a module const.',
    ]);
    const later = bothHalves(
      program('const gs = [sq, later]; const later = (a: f32): f32 => a;', 'vec4(gs[0](1.))'),
    );
    expect(later.compiler).toEqual([
      'typeshade TS8022: "later" is read before its declaration. Declare it above this line.',
    ]);
    expect(later.editor).toContain(later.compiler[0]!);
  });
});

describe('a static field that nothing writes (change 0214, P4)', () => {
  it('names a function and calls it through this and through the class', () => {
    gives(
      'class C { static g = sq; static h: F = sq; static k = C.g; static m(x: f32): f32 { return this.g(x) + C.k(x); } }',
      'vec4(C.g(3.), C.h(2.), C.m(1.), ap(C.g, 1.))',
      [9, 4, 2, 1],
    );
    gives('class C { static g: Op = sq; }', 'vec4(C.g(3., 9.), 0., 0., 1.)', [9, 0, 0, 1]);
    gives(
      'class C { static gs = [sq, tw]; }',
      'vec4(C.gs[0](3.), C.gs[1](3.), 0., 1.)',
      [9, 6, 0, 1],
    );
    gives(
      'class B { static g = sq; } class C extends B {}',
      'vec4(C.g(3.), 0., 0., 1.)',
      [9, 0, 0, 1],
    );
  });
  it.each([
    'class C { static g: F = (a) => a * 2.; }',
    'class C { static g = (a: f32): f32 => a * 2.; }',
    'class C { static g = (a: f32) => a * 2.; }',
    'class C { static g = ((a) => a * 2.) satisfies F; }',
    'class C { static g: F = function (a) { return a * 2.; }; }',
  ])('holds an arrow function as a static method: %s', (decl) => {
    gives(decl, 'vec4(C.g(3.), ap(C.g, 1.), 0., 1.)', [6, 2, 0, 1]);
  });
  it('emits what the static method emits, recursion included', () => {
    const value = 'vec4(C.g(3.), ap(C.g, 1.), 0., 1.)';
    expect(emit('class C { static g: F = (a) => a * 2.; }', value)).toEqual(
      emit('class C { static g(a: f32): f32 { return a * 2.; } }', value),
    );
    expect(
      emit('class C { static g: F = (n) => n <= 0. ? 0. : n + C.g(n - 1.); }', 'vec4(C.g(3.))'),
    ).toEqual(
      emit(
        'class C { static g(n: f32): f32 { return n <= 0. ? 0. : n + C.g(n - 1.); } }',
        'vec4(C.g(3.))',
      ),
    );
  });
  it('keeps a field the program writes refused', () => {
    const halves = bothHalves(
      program('class C { static g: F = (a) => a; static set(): void { C.g = sq; } }', 'vec4(1.)'),
    );
    expect(halves.compiler).toEqual([
      'typeshade TS8035: Static field "C.g" holds a function and the program writes it, so it is a variable of the module, and a module variable that holds a function is not supported yet.',
    ]);
    expect(halves.editor).toContain(halves.compiler[0]!);
  });
});

describe('the constants of change 0214 across files and across compiles', () => {
  const files: Record<string, string> = {
    'lib.shade.ts': `"use typeshade";
export type F = (a: f32) => f32;
export function sq(a: f32): f32 { return a * a; }
export const dbl: F = (a) => a * 2.;
export const al = sq;
export const gs = [sq, dbl];
export class K { static g: F = (a) => a + 10.; static h = sq; }
export namespace N { export const g: F = (a) => a + 100.; export const h = g; }
`,
    're.shade.ts': `"use typeshade";
export * from './lib.shade';
export { dbl as twice, al as other } from './lib.shade';
`,
    'two.shade.ts': `"use typeshade";
export const dbl = (a: f32): f32 => a * 1000.;
export function helper(x: f32): f32 { return dbl(x); }
`,
  };
  const readDocument = (path: string) => files[path.replace(/^.*\//, '')];
  it('work through an import, a re-export, a rename and a namespace', () => {
    const { result } = bothTake(
      `"use typeshade";
import { dbl, al, gs, K, N, twice, other } from './re.shade';
import { helper } from './two.shade';
const mine = dbl;
@fragment export function fs(): vec4 {
  return vec4(dbl(1.) + al(2.) + gs[1](3.) + K.g(1.) + K.h(2.) + N.g(1.) + N.h(1.),
    twice(5.) + other(3.), mine(6.) + helper(1.), 1.);
}`,
      { compile: { readDocument } },
    );
    for (const run of [compileModule, compileModuleJs])
      expect(run(result.module).fns.fs!(), run.name).toEqual([229, 19, 1012, 1]);
  });
  it('gives the values of the first program after a second one', () => {
    const a = program('const g = sq; const gs = [sq, tw];', 'vec4(g(3.) + gs[1](3.), 0., 0., 1.)');
    const run = () => compileModule(compile(a, { fileName: 'a.shade.ts' }).module).fns.fs!();
    const first = run();
    compile(program('const g: F = (x) => x * 7.; const gs = [g, sq];', 'vec4(gs[1](g(1.)))'), {
      fileName: 'a.shade.ts',
    });
    expect(run()).toEqual(first);
    expect(first).toEqual([15, 0, 0, 1]);
  });
  it('gives an exported constant no host view', () => {
    const face = hostFace(
      `${head}export const g = sq;\nexport const gs = [sq, tw];\nexport const o: { g: F } = { g: sq };`,
      { fileName: 'a.shade.ts' },
    );
    expect(face.diagnostics).toEqual([]);
    for (const name of ['g', 'gs', 'o']) {
      expect('view' in face ? face.view : '').toContain(`export declare const ${name}: never;`);
    }
  });
});
