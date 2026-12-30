// Verifies: Rule 7.10 (docs/language-design.md; traced in reqs/).
import { describe, it } from 'bun:test';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const agrees = (declarations: string, body: string): void => {
  const source = `"use typeshade";
${declarations}
export function f(x: f32): f32 { const k = x; ${body} }
`;
  for (const x of [0.5, 2.5])
    takesAsTypeScript(source, 'f', [x], typescriptValue(source, 'f', [x]));
};

const objects = (type: string, given: string, read: string): string => `type T = ${type};
interface J { m(): T; }
class C { c: f32; constructor(c: f32) { this.c = c; } }
function mk(k: f32): J { return { m(): T { return ${given}; } }; }
function rd(u: T): f32 { return ${read}; }`;

const NUMBER_OR_BOOLEAN = `${objects('boolean | f32', 'k', "typeof u === 'number' ? u : 70.")}
class Hold { t: T = true; }`;

describe('a union from the method of an object keeps its member (Rule 7.10)', () => {
  it.each([
    ['a const', 'const q = o.m(); return rd(q);'],
    ['a const with its type', 'const q: T = o.m(); return rd(q);'],
    ['a let', 'let q = o.m(); return rd(q);'],
    ['a write', 'let q: T = true; q = o.m(); return rd(q);'],
    [
      'a write in the arm that goes on',
      "let q: T = x > 9.; if (typeof q === 'number') { return 5.; } else { q = o.m(); } return rd(q);",
    ],
    ['a second name', 'const q = o.m(); const p = q; return rd(p) + rd(q);'],
    ['a field', 'const q = o.m(); const h = new Hold(); h.t = q; return rd(h.t);'],
    ['an element', 'const q = o.m(); const xs: array<T, 2> = [q, q]; return rd(xs[1]);'],
  ])('%s', (_name, use) => {
    agrees(NUMBER_OR_BOOLEAN, `const o = mk(x); ${use}`);
  });

  it.each([
    ['a number of two types', 'i32 | f32', 'k', 'u * 2.'],
    ['a vector or a number', 'vec3<f32> | f32', 'k', "typeof u === 'number' ? u : 70."],
    ['an object or a number', 'f32 | C', 'new C(k)', "typeof u === 'number' ? 70. : u.c"],
  ])('%s', (_name, type, given, read) => {
    agrees(objects(type, given, read), 'const o = mk(x); const q: T = o.m(); return rd(q);');
  });

  it('an operator on the name', () => {
    agrees(objects('i32 | f32', 'k', 'u * 2.'), 'const o = mk(x); const q = o.m(); return q * 2.;');
  });
});

const TWO = `type T = boolean | f32;
interface J { m(): T; }
function mk(k: f32): J {
  if (k > 1.) { return { m(): T { return k < 9.; } }; }
  return { m(): T { return k; } };
}
function rd(u: T): f32 { return typeof u === 'number' ? u : u ? 70. : 90.; }`;

const GENERIC = `type T = boolean | f32;
function some(x: f32): T { if (x > 1.) { return x; } return true; }
function rd(u: T): f32 { return typeof u === 'number' ? u : u ? 70. : 90.; }`;

describe('a union whose member only the run knows keeps its tag (Rule 7.10)', () => {
  it.each([
    ['two implementations', TWO, 'const o = mk(x); const q = o.m(); return rd(q);'],
    ['an object made in place', TWO, 'const q = mk(x).m(); return rd(q);'],
    [
      'an object handed to a function',
      `${TWO}\nfunction call(j: J): f32 { const q = j.m(); return rd(q); }`,
      'return call({ m(): T { return k; } });',
    ],
    [
      'an object that a method gives',
      `${TWO}\ninterface P { j(): J; }\nfunction up(k: f32): P { return { j(): J { return mk(k); } }; }`,
      'const o = up(x); const q = o.j().m(); return rd(q);',
    ],
    [
      'a generic function called with one member and then with the union',
      `${GENERIC}\nfunction g<A extends boolean | f32>(a: A): f32 { const q: T = a; return rd(q); }`,
      'const b = g(false); return b + 100. * g(some(x));',
    ],
    [
      'a generic class made with one member and then with the union',
      `${GENERIC}\nclass Box<A extends boolean | f32> {
  v: A; constructor(v: A) { this.v = v; }
  m(): f32 { let q: T = false; q = this.v; return rd(q); }
}`,
      'const b = new Box<boolean>(false); const t = new Box<T>(some(x)); return b.m() + 100. * t.m();',
    ],
  ])('%s', (_name, declarations, body) => {
    agrees(declarations, body);
  });
});

const NESTED = 'function g<A extends boolean | f32>(a: A, n: f32, x: f32): f32';

describe('a body that is built inside its own build keeps its own tags (Rule 7.10)', () => {
  it.each([
    [
      'the union, then one member',
      `${NESTED} { const q: T = a; let r = 0.; if (n > 0.) { r = g(false, n - 1., x); } return r * 10. + rd(q); }`,
      'return g(some(x), 1., x);',
    ],
    [
      'one member, then the union',
      `${NESTED} { const q: T = a; let r = 0.; if (n > 0.) { r = g(some(x), n - 1., x); } return r * 10. + rd(q); }`,
      'return g(false, 1., x);',
    ],
    [
      'one member, then the other',
      `${NESTED} { const q: T = a; let r = 0.; if (n > 0.) { r = g(x, n - 1., x); } return r * 10. + rd(q); }`,
      'return g(false, 1., x);',
    ],
    [
      'two functions that call each other',
      `${NESTED} { const q: T = a; let r = 0.; if (n > 0.) { r = h(false, n - 1., x); } return r * 10. + rd(q); }
function h<A extends boolean | f32>(a: A, n: f32, x: f32): f32 { const p: T = a; return g(a, n, x) + rd(p); }`,
      'return g(some(x), 1., x);',
    ],
    [
      'a generic method',
      `class M { g<A extends boolean | f32>(a: A, n: f32, x: f32): f32 {
  const q: T = a; let r = 0.; if (n > 0.) { r = this.g(false, n - 1., x); } return r * 10. + rd(q);
} }`,
      'return new M().g(some(x), 1., x);',
    ],
    [
      'a write in a generic method',
      `class M { g<A extends boolean | f32>(a: A, n: f32, x: f32): f32 {
  let q: T = 1.; q = a; let r = 0.; if (n > 0.) { r = this.g(false, n - 1., x); } return r * 10. + rd(q);
} }`,
      'return new M().g(some(x), 1., x);',
    ],
    [
      'a generic function handed into itself',
      `function g<A extends boolean | f32>(a: A, h: () => f32): f32 { const q: T = a; const r = h(); return r * 10. + rd(q); }`,
      'const t = some(x); return g(t, () => g(false, () => 2.));',
    ],
  ])('%s', (_name, functions, body) => {
    agrees(`${GENERIC}\n${functions}`, body);
  });
});
