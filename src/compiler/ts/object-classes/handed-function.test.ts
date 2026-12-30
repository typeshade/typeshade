// Verifies: Rule 4.2
import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { compileModule } from '../../../core/oracle.js';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const h = (source: string): unknown[] => {
  const { module } = bothTake(`"use typeshade";\n${source}`).result;
  return [compileModule, compileModuleJs].map((make) => make(module).fns['h']!(5));
};

const DECLARED = {
  'a function': 'function g(y: f32): f32 { return y + 1000.; }',
  'a generic function': 'function g<T>(y: T): T { return y; }',
  'no function': '',
};
const CALLS =
  'export function h(x: f32): f32 { return on((e) => e * 2.) + on((e) => e * 3.) * 100.; }';

describe.each(Object.entries(DECLARED))(
  'a method of an object literal calls the function its outer function takes, beside %s of its name (#2905)',
  (_, declared) => {
    it.each([
      ['a method', 'm(y: f32): f32 { return g(y); }', 'o.m(41.)'],
      ['a method with no written result', 'm(y: f32) { return g(y); }', 'o.m(41.)'],
      ['a getter', 'get m(): f32 { return g(41.); }', 'o.m'],
      [
        'a function handed on',
        'm(y: f32): f32 { const a = [y, 2.]; return a.map(g)[0]!; }',
        'o.m(41.)',
      ],
    ])('in %s', (_name, member, read) => {
      const source = `${declared}
function on(g: (p: f32) => f32): f32 { const o = { v: 1., ${member} }; return ${read}; }
${CALLS}`;
      expect(h(source)).toEqual([12382, 12382]);
    });
  },
);

it('a builtin of the same name does not run in its place', () => {
  const source = `function on(sqrt: (p: f32) => f32): f32 {
  const o = { v: 1., m(y: f32): f32 { return sqrt(y); } };
  return o.m(16.);
}
export function h(x: f32): f32 { return on((e) => e * 2.); }`;
  expect(h(source)).toEqual([32, 32]);
});

const LOCAL = 'const l = (z: f32): void => { g(z); }; l(y);';
const WRITES = '(e) => { G += e; return e; }';
const literal = (body: string): string =>
  `const o = { v: 1., m(y: f32): void { ${body} } }; o.m(4.);`;
const taker = (body: string): string => `(g: (p: f32) => f32): void ${body}`;
const caller = (call: string): string =>
  `export function h(x: f32): f32 { ${call} return G * 10. + 1.; }`;

describe('a call whose value the method drops, stores or adds runs the function', () => {
  it.each([
    ['a statement', 'g(y);', 41],
    ['a branch', 'if (y > 1.) { g(y); }', 41],
    ['an assignment', 'let r = 7.; r = g(y); G += r;', 81],
    ['a compound assignment', 'let r = 7.; r += g(y); G += r;', 151],
    ['a local function', LOCAL, 41],
    ['a nested literal', 'const p = { n(z: f32): void { g(z); } }; p.n(y);', 41],
  ])('in %s', (_, body, want) => {
    const source = `let G = 0.;
function on${taker(`{ ${literal(body)} }`)}
${caller(`on(${WRITES});`)}`;
    expect(h(source)).toEqual([want, want]);
  });

  it.each([
    [
      'a method of a class takes it',
      `class A { v: f32 = 1.; on${taker(`{ ${literal(LOCAL)} }`)} }
${caller(`const a = new A(); a.on(${WRITES});`)}`,
    ],
    [
      'the function has a name',
      `function s(e: f32): f32 { G += e; return e; }
function on${taker(`{ ${literal(LOCAL)} }`)}
${caller('on(s);')}`,
    ],
    [
      'a local function takes it',
      caller(`const on = ${taker(`=> { ${literal(LOCAL)} }`)}; on(${WRITES});`),
    ],
  ])('where %s', (_, source) => {
    expect(h(`let G = 0.;\n${source}`)).toEqual([41, 41]);
  });
});

describe('a local function hands the function over', () => {
  it.each([
    ['a method that calls it', 'return g(y);'],
    [
      'a local function of the method with no written result',
      'const l = (q: f32) => g(q); return l(y);',
    ],
    ['a second literal', 'const p = { n(q: f32): f32 { return g(q); } }; return p.n(y);'],
  ])('to %s', (_, body) => {
    const source = `function on(g: (p: f32) => f32, z: f32): f32 {
  const o = { m(y: f32): f32 { ${body} } };
  return o.m(z);
}
export function h(x: f32): f32 {
  const w = (z: f32): f32 => on((e) => on((q) => q + 1., e) * 2., z);
  return w(x);
}`;
    expect(h(source)).toEqual([12, 12]);
  });
});

const unheld = (written: string): string =>
  `${written} reads "x", a variable of another function that the code here does not hold, which ` +
  'is not supported yet: keep "x" in a module variable, or make this call outside the object ' +
  'literal.';
const unheldThis = (written: string): string =>
  `${written} reads the "this" of the method around it, and the function that calls it here does ` +
  'not hold that object. That is not supported yet (change 0166, deviation D-11).';

describe('a function that reads a variable of its caller is refused, never dropped', () => {
  it.each([
    ['a statement', 'g(y);', '"g"'],
    ['a branch', 'if (y > 1.) { g(y); }', '"g"'],
    ['an assignment', 'let r = 7.; r = g(y); G += r;', '"g"'],
    ['a compound assignment', 'let r = 7.; r += g(y); G += r;', '"g"'],
    ['a local function', LOCAL, '"l"'],
    ['a callback', 'const a = [y, 1.]; a.forEach((z) => { g(z); });', 'The function written here'],
  ])('in %s', (_, body, written) => {
    const on = taker(`{ ${literal(body)} }`);
    const local = `const on = ${taker(`=> { ${literal(body)} }`)};`;
    const reads = 'on((e) => { G = e * x; return e; });';
    const head = '"use typeshade";\nlet G = 0.;\n';
    bothRefuse(`${head}function on${on}\n${caller(reads)}`, 'TS8022', unheld(written));
    bothRefuse(`${head}${caller(`${local} ${reads}`)}`, 'TS8022', unheld(written));
    const method = `class Q { f: f32 = 3.; r(): void { on((e) => e * this.f); } }`;
    bothRefuse(
      `${head}function on${on}\n${method}\n${caller('new Q().r();')}`,
      'TS8022',
      unheldThis(written),
    );
  });

  it('where the method calls a local function of the outer function that reads the "this"', () => {
    bothRefuse(
      `"use typeshade";
function on(g: (p: f32) => f32): f32 {
  const l = (y: f32): f32 => g(y);
  const o = { v: 1., m(y: f32): f32 { return l(y); } };
  return o.m(4.);
}
class Q { f: f32 = 3.; r(): f32 { return on((e) => e * this.f); } }
export function h(x: f32): f32 { return new Q().r(); }`,
      'TS8022',
      unheldThis('"l"'),
    );
  });
});

it('a function that captures a variable is refused, and the function of the file does not run', () => {
  bothRefuse(
    `"use typeshade";
function g(y: f32): f32 { return 13.; }
function on(g: (p: f32) => f32): f32 {
  const o = { v: 1., m(y: f32): f32 { return g(y); } };
  return o.m(41.);
}
export function h(x: f32): f32 { return on((e) => e * x); }`,
    'TS8022',
    '"g" reads "x", a variable of another function that the code here does not hold, which is ' +
      'not supported yet: keep "x" in a module variable, or make this call outside the object ' +
      'literal.',
  );
});
