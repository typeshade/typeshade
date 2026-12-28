// Verifies: Rule 8.17
import { describe, expect, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import {
  agreesWithTypeScript,
  fragmentProgram,
  typescriptValue,
} from '../../../testing/typescript-value.js';

const P = 'class P {\n  x: f32 = 1.;\n  inc(): void { this.x += 1.; }\n}\n';
const up = 'function up(p: P): void { p.x = 9.; }\n';
const o = 'const o = { m(): f32 { return p.x; } };\n';
const made =
  'interface S { m(): f32 }\nfunction mk(p: P): S { return { m(): f32 { return p.x; } }; }\n';
const holder = 'class W {\n  p: P;\n  constructor(p: P) { this.p = p; }\n}\n';
const counter =
  'interface T { n(): f32 }\nfunction count(p: P): T {\n' +
  '  return { n(): f32 { p.x += 1.; return p.x; } };\n}\n';
const writer =
  'function four(p: P): f32 {\n  const o = { b(): void { p.x += 4.; } };\n  o.b();\n  return p.x;\n}\n';
const lit =
  'class Q { x: f32 = 1.; }\ninterface S { m(): f32 }\nfunction lit(q: Q): S { return { m(): f32 { return q.x; } }; }\n';

describe('an object changed after an object literal captured it (issue #2554, Rule 8.17)', () => {
  const cases: readonly (readonly [form: string, value: number, body: string, before: string])[] = [
    ['by its own method', 2, `const p = new P();\n${o}p.inc();\nreturn o.m();`, P],
    ['by a function of the file', 9, `const p = new P();\n${o}up(p);\nreturn o.m();`, P + up],
    [
      'through another name',
      9,
      `const p = new P();\nconst q = p;\n${o}q.x = 9.;\nreturn o.m();`,
      P,
    ],
    [
      'by a method of an object it holds',
      2,
      'const q = new Q();\nconst o = { m(): f32 { return q.p.x; } };\nq.p.inc();\nreturn o.m();',
      `${P}class Q {\n  p: P = new P();\n}\n`,
    ],
    [
      'by a function handed to a call',
      2,
      `const p = new P();\n${o}ap(() => { p.inc(); });\nreturn o.m();`,
      `${P}function ap(g: () => void): void { g(); }\n`,
    ],
    ['as a let', 4, `let p = new P();\n${o}p.inc();\nreturn o.m() + p.x;`, P],
    [
      'in a loop that makes the literal',
      9,
      `const p = new P();\nlet s = 0.;\nfor (let i = 0; i < 3; i++) {\n  ${o}  p.inc();\n` +
        '  s += o.m();\n}\nreturn s;',
      P,
    ],
    [
      'behind a nested literal',
      2,
      'const p = new P();\nconst o = { m(): f32 {\n' +
        '  const q = { n(): f32 { return p.x; } };\n  return q.n();\n} };\np.inc();\nreturn o.m();',
      P,
    ],
    [
      'behind a nested literal, by a function that writes another object of its type',
      12,
      'const p = new P();\nconst q = new P();\nconst o = { m(): f32 {\n' +
        '  const i = { n(): f32 { return p.x; } };\n  return i.n();\n} };\nup(q);\n' +
        'return o.m() * 3. + q.x;',
      P + up,
    ],
    [
      'behind a nested literal that the method returns',
      9,
      'const p = new P();\nconst o = { m(): S { return { m(): f32 { return p.x; } }; } };\n' +
        'const s = o.m();\np.x = 9.;\nreturn s.m();',
      `${P}interface S { m(): f32 }\n`,
    ],
    [
      'behind a nested literal, by a local function that the method calls',
      66,
      'const p = new P();\nconst k = (): void => { p.x += 5.; };\nconst o = { m(): f32 {\n' +
        '  const i = { n(): f32 { return p.x; } };\n  k();\n  return i.n();\n} };\n' +
        'return o.m() * 10. + p.x;',
      P,
    ],
    [
      'where the literal has a contract',
      2,
      'const p = new P();\nconst s: S = { m(): f32 { return p.x; } };\np.inc();\nreturn s.m();',
      `${P}interface S { m(): f32 }\n`,
    ],
    [
      'by a local function that a method of the literal calls',
      22,
      'const p = new P();\nconst k = (): void => { p.inc(); };\n' +
        'const o = { m(): f32 { return p.x; }, go(): void { k(); } };\n' +
        'o.go();\nreturn o.m() * 10. + p.x;',
      P,
    ],
    [
      'by a local function that another literal calls',
      9,
      `const p = new P();\nconst k = (): void => { up(p); };\n${o}` +
        'const w = { go(): void { k(); } };\nw.go();\nreturn o.m();',
      P + up,
    ],
    [
      'earlier in a loop that the literal outlives',
      7,
      'const p = new P();\nlet s: S = { m(): f32 { return 0.; } };\nlet t = 0.;\n' +
        'for (let i = 0; i < 3; i++) {\n  p.inc();\n  t += s.m();\n' +
        '  s = { m(): f32 { return p.x; } };\n}\nreturn t;',
      `${P}interface S { m(): f32 }\n`,
    ],
    [
      'where the loop makes the object too, before the literal',
      6,
      'let t = 0.;\nfor (let i = 0; i < 3; i++) {\n  const p = new P();\n  p.inc();\n' +
        '  t += use({ m(): f32 { return p.x; } });\n}\nreturn t;',
      `${P}interface S { m(): f32 }\nfunction use(s: S): f32 { return s.m(); }\n`,
    ],
    [
      'after the last use of the literal',
      17,
      `const p = new P();\n${o}const a = o.m();\np.x = 7.;\nreturn a * 10. + p.x;`,
      P,
    ],
    [
      'in the other branch',
      9,
      `const p = new P();\nif (p.x > 3.) {\n  ${o}  return o.m();\n}\np.x = 9.;\nreturn p.x;`,
      P,
    ],
    [
      'before the call that returns a literal over it',
      2,
      'const p = new P();\np.x = 2.;\nreturn mk(p).m();',
      P + made,
    ],
    [
      'after the last use of a literal that a call returned',
      25,
      'const p = new P();\np.x = 2.;\nconst s = mk(p);\nconst a = s.m();\np.x = 5.;\n' +
        'return a * 10. + p.x;',
      P + made,
    ],
    [
      'under two calls, before the first',
      2,
      'const p = new P();\np.x = 2.;\nreturn over(p).m();',
      `${P}${made}function over(p: P): S { return mk(p); }\n`,
    ],
    [
      'where it is another object of its type',
      6,
      'const p = new P();\nconst q = new P();\nconst s = mk(p);\nq.x = 5.;\nreturn s.m() + q.x;',
      P + made,
    ],
    [
      'between two literals that calls return',
      15,
      'const p = new P();\nconst a = mk(p).m();\np.x = 5.;\nreturn a * 10. + mk(p).m();',
      P + made,
    ],
    [
      'as another new object, by its constructor',
      4,
      'const s = mk(new P());\nconst q = new P();\nq.x = 3.;\nreturn s.m() + q.x;',
      P + made,
    ],
    [
      'in a function whose caller hands two objects',
      1,
      'const p = new P();\nconst q = new P();\nreturn two(p, q);',
      `${P}${made}function two(p: P, q: P): f32 {\n  const s = mk(p);\n  q.x = 5.;\n  return s.m();\n}\n`,
    ],
    [
      'before an object keeps the literal over it',
      2,
      'const p = new P();\np.x = 2.;\nconst h = new H();\nh.set(p);\nreturn h.s.m();',
      P +
        made +
        'class Z implements S { m(): f32 { return 0.; } }\nclass H {\n  s: S = new Z();\n  set(p: P): void { this.s = mk(p); }\n}\n',
    ],
    [
      'in a field that the literal does not read',
      3,
      'const c = new C();\nconst o = over(c);\nfor (let i = 0; i < 3; i++) { c.n += o.m(); }\nreturn c.n;',
      'class C {\n  r: f32 = 1.;\n  n: f32 = 0.;\n}\ninterface S { m(): f32 }\n' +
        'function over(c: C): S { return { m(): f32 { return c.r; } }; }\n',
    ],
    [
      'to a new object that is built after the literal',
      9,
      'const q = new Q();\nconst o = { m(): f32 { return q.p.x; } };\nconst n = new P();\nn.x = 9.;\n' +
        'q.p = n;\nreturn o.m();',
      `${P}class Q { p: P = new P(); }\n`,
    ],
    [
      'where a new object holds another new one',
      5,
      'const n = new P();\nn.x = 4.;\nreturn mkw(new W(new P())).m() + n.x;',
      `${P}${holder}interface S { m(): f32 }\n` +
        'function mkw(w: W): S { return { m(): f32 { return w.p.x; } }; }\n',
    ],
    [
      'before a call keeps the literal in a module variable',
      2,
      'const p = new P();\np.x = 2.;\nkeep(p);\nreturn s.m();',
      `${P}interface S { m(): f32 }\nlet s: S;\n` +
        'function keep(p: P): void { s = { m(): f32 { return p.x; } }; }\n',
    ],
    [
      'before another new object takes it, under a literal that is returned',
      6,
      'const n = new P();\nn.x = 4.;\nreturn mkw().m() + n.x;',
      `${P}${holder}interface S { m(): f32 }\nfunction mkw(): S {\n  const p = new P();\n` +
        '  p.x = 2.;\n  const w = new W(p);\n  return { m(): f32 { return w.p.x; } };\n}\n',
    ],
    [
      'by a method of the literal, beside another object of the caller',
      6,
      'const p = new P();\nconst q = new P();\nreturn both(p, q);',
      `${P}function both(p: P, q: P): f32 {\n  const o = { b(): void { p.x += 4.; } };\n  o.b();\n` +
        '  return q.x + p.x;\n}\n',
    ],
    [
      'by a method of the literal, over an object that a function made',
      6,
      'const p = make(2.);\nconst o = { b(): void { p.x += 4.; } };\no.b();\nreturn p.x;',
      `${P}function make(x: f32): P {\n  const p = new P();\n  p.x = x;\n  return p;\n}\n`,
    ],
    [
      'between a use and a new literal, in a loop',
      6,
      'const p = new P();\nlet s = mk(p);\nlet t = 0.;\nfor (let i = 0; i < 3; i++) {\n' +
        '  t += s.m();\n  p.x += 1.;\n  s = mk(p);\n}\nreturn t;',
      P + made,
    ],
    [
      'by a method that has read the literal',
      1.5,
      'const r = new Ray();\nr.step({ at(): f32 { return r.t * 0.5; } });\nreturn r.t;',
      'interface D { at(): f32 }\nclass Ray {\n  t: f32 = 1.;\n' +
        '  step(d: D): void { this.t += d.at(); }\n}\n',
    ],
    [
      'by a method of the literal, over an object that the caller reads no more',
      23,
      'const t = count(new P());\nreturn t.n() * 10. + t.n();',
      P + counter,
    ],
    [
      'by the owner, over an object that the caller reads no more',
      5,
      'const p = new P();\nreturn g(p);',
      `${P}function g(p: P): f32 {\n  ${o}  p.x = 5.;\n  return o.m();\n}\n`,
    ],
    [
      'as a let without an initializer',
      9,
      `let p: P;\np = new P();\n${o}p.x = 9.;\nreturn o.m();`,
      P,
    ],
    ['before the literal exists', 2, `const p = new P();\np.inc();\n${o}return o.m();`, P],
    [
      'before the literal exists, as a parameter',
      22,
      'const p = new P();\nreturn g(p) * 10. + p.x;',
      `${P}function g(p: P): f32 {\n  p.inc();\n  ${o}  return o.m();\n}\n`,
    ],
    [
      'nowhere but in a constructor, under a literal that a function returns',
      4,
      'const a = new A(4.);\nreturn mk(a).m();',
      'class A {\n  v: f32 = 1.;\n  constructor(v: f32) { this.v = v; }\n}\n' +
        'interface S { m(): f32 }\nfunction mk(a: A): S { return { m(): f32 { return a.v; } }; }\n',
    ],
    [
      'in an array of its type that map makes',
      4,
      'const a: array<f32, 2> = [1., 2.];\nconst b: array<f32, 2> = [3., 4.];\n' +
        'const c = b.map((v) => v);\nreturn mk(a).m() + c[0];',
      'interface S { m(): f32 }\n' +
        'function mk(a: array<f32, 2>): S { return { m(): f32 { return a[0]; } }; }\n',
    ],
    [
      'and one that a function returns a literal over, where nothing writes its type',
      3,
      'const a: A = { v: 3. };\nreturn mk(a).m();',
      'interface A { v: f32 }\ninterface S { m(): f32 }\n' +
        'function mk(a: A): S { return { m(): f32 { return a.v; } }; }\n',
    ],
    [
      "the caller's object is written by its method",
      22,
      'const p = new P();\nreturn g(p) * 10. + p.x;',
      `${P}function g(p: P): f32 {\n  ${o}  p.inc();\n  return o.m();\n}\n`,
    ],
    [
      "a field of the caller's object is written",
      55,
      'const p = new P();\nreturn g(p) * 10. + p.x;',
      `${P}function g(p: P): f32 {\n  ${o}  p.x = 5.;\n  return o.m();\n}\n`,
    ],
    [
      "the caller's object is written through a cell",
      9,
      'const p = new P();\nconst d = { go(): void { p.x = 9.; } };\nreturn g(p, d);',
      `${P}function g(p: P, d: { go(): void }): f32 {\n  ${o}  d.go();\n  return o.m();\n}\n`,
    ],
    [
      'an array is filled',
      9,
      'const a: array<f32, 2> = [1., 2.];\nconst o = { m(): f32 { return a[0]; } };\n' +
        'a.fill(9.);\nreturn o.m();',
      '',
    ],
    [
      'the literal is returned, and the caller writes the object',
      9,
      'const p = new P();\nconst o = mk(p);\np.x = 9.;\nreturn o.m();',
      `${P}function mk(p: P) { return { m(): f32 { return p.x; } }; }\n`,
    ],
    [
      'the literal is returned through two calls',
      5,
      'const p = new P();\nconst s = over(p);\np.x = 5.;\nreturn s.m();',
      `${P}${made}function over(p: P): S { return mk(p); }\n`,
    ],
    [
      'the literal is made again in a loop that writes the object',
      9,
      'const p = new P();\nlet s = mk(p);\nlet t = 0.;\nfor (let i = 0; i < 3; i++) {\n' +
        '  p.x += 1.;\n  t += s.m();\n  s = mk(p);\n}\nreturn t;',
      P + made,
    ],
    [
      'the object is written in a constructor alone',
      9,
      'return new Q().r;',
      `${P}${made}class Q {\n  r: f32 = 0.;\n  constructor() {\n    const p = new P();\n` +
        '    const s = mk(p);\n    p.x = 9.;\n    this.r = s.m();\n  }\n}\n',
    ],
    [
      'the literal is in a cell that another literal holds',
      5,
      'const p = new P();\nconst q = new P();\nlet s = mk(p);\n' +
        'const g = { m(): f32 { return s.m(); } };\nif (q.x > 3.) { s = mk(q); }\np.x = 5.;\n' +
        'return g.m();',
      P + made,
    ],
    [
      'a loop writes it before a call that keeps the literal',
      12,
      'const p = new P();\nlet t = 0.;\nfor (let i = 0; i < 3; i++) {\n  if (i > 0) { t += s.m(); }\n' +
        '  p.x += 1.;\n  if (i > 0) { t += s.m(); }\n  keep(p);\n}\nreturn t;',
      `${P}interface S { m(): f32 }\nlet s: S;\n` +
        'function keep(p: P): void { s = { m(): f32 { return p.x; } }; }\n',
    ],
    [
      'a later argument of the call writes it',
      2,
      'const p = new P();\nconst s = also(p, inc(p));\nreturn s.m();',
      `${P}interface S { m(): f32 }\nfunction inc(p: P): f32 { p.x += 1.; return p.x; }\n` +
        'function also(p: P, k: f32): S { return { m(): f32 { return p.x; } }; }\n',
    ],
    [
      'a function writes it after a call kept the literal',
      5,
      'const p = new P();\nkeep(p);\np.x = 5.;\nreturn s.m();',
      `${P}interface S { m(): f32 }\nlet s: S;\n` +
        'function keep(p: P): void { inner(p); }\n' +
        'function inner(p: P): void { s = { m(): f32 { return p.x; } }; }\n',
    ],
    [
      'the literal is kept in a module variable',
      5,
      'const p = new P();\nkeep(p);\np.x = 5.;\nreturn s.m();',
      `${P}interface S { m(): f32 }\nlet s: S;\n` +
        'function keep(p: P): void { s = { m(): f32 { return p.x; } }; }\n',
    ],
    [
      'a method of the literal writes it, and the caller reads it after',
      2,
      'const p = new P();\nconst t = count(p);\nt.n();\nreturn p.x;',
      P + counter,
    ],
    [
      'two literals write it',
      3,
      'const p = new P();\nconst t = count(p);\nconst u = count(p);\nt.n();\nreturn u.n();',
      P + counter,
    ],
    [
      'under a literal that calls the one that holds it, and not the object itself',
      1,
      'const p = new P();\nconst q = new P();\n' +
        'const o = { m(): f32 { return q.x; } };\nconst u = { m(): f32 { return o.m(); } };\np.x = 3.;\nreturn u.m();',
      P,
    ],
    [
      'under a literal that calls the one that holds it',
      22,
      'const q = new P();\n' +
        'const o = { m(): f32 { return q.x; } };\nconst u = { m(): f32 { return o.m(); } };\nq.inc();\nreturn u.m() * 10. + o.m();',
      P,
    ],
  ];
  for (const [form, value, body, before] of cases) {
    it(form, () => {
      expect(typescriptValue(fragmentProgram(body, before))).toBe(value);
      agreesWithTypeScript(body, before);
    });
  }
});

describe('a capture that a copy or a cell cannot follow is refused (issue #2554, Rules 8.17 and 12.5)', () => {
  const passIt =
    ' Give the method a parameter for the object, and pass the object at each call. A method that ' +
    'writes the object cannot take it yet: write it in a function of the file.';
  const after = (name: string): string =>
    `"${name}" is read by a method of an object literal, and it is written after the literal ` +
    `exists. A method keeps the value "${name}" had when the literal was built, and a variable ` +
    `that changes later is not supported yet (change 0166, deviation D-1).${passIt}`;
  const oneObject = (name: string, why: string): string =>
    `A method of an object literal reads "${name}", which changes or may change after the literal ` +
    `exists, so the method must hold that same variable or object, and ${why}. That is not ` +
    `supported yet (change 0166, deviation D-1). To read "${name}", pass it to the method as an ` +
    'argument, and write it outside the method.';
  const noVariable =
    'a call passes it something that is no variable of its own, such as a field or an element';
  const sharedName = (name: string): string =>
    `the object of "${name}" is also stored, returned or given a second name`;
  const assignedWhole = (name: string): string =>
    `an object of the type of "${name}" is assigned as a whole somewhere`;
  const twoWays = (callee: string): string =>
    `A method of an object literal holds a variable or an object in a cell, and a call passes it ` +
    `to "${callee}" while code that "${callee}" runs reads or writes the cell: one object reached ` +
    'two ways in one call is not supported yet (change 0162, deviation D5: the cell of a ' +
    'by-reference capture). Read what the call needs from it before the call, and pass that value.';
  const outlives =
    '"p" is used by a method of an object literal, and another name can hold the object after ' +
    'this call. The literal has its own copy of the object, so a write on one side does not ' +
    `reach the other. That is not supported yet (change 0166, deviation D-1).${passIt}`;
  it.each([
    [
      'a second name of an object is written',
      [
        '"q" is a second name of an object that already has a name, and a function inside this one ' +
          'uses it, which is not supported yet (change 0142, stage 2). Use the first name in that ' +
          'function.',
        after('q'),
      ],
      'const w = new W(new P());\nconst q = w.p;\nconst o = { m(): f32 { return q.x; } };\nq.x = 5.;\n' +
        'return o.m();',
      P + holder,
    ],
    [
      'a call may hand the object on under another name',
      oneObject('p', noVariable),
      'const p = new P();\nconst s = mk(id(p));\np.x = 5.;\nreturn s.m();',
      `${P}${made}function id(p: P): P { return p; }\n`,
    ],
    [
      'one of two objects is picked',
      oneObject('p', noVariable),
      'const p = new P();\nconst q = new P();\nconst s = mk(p.x > 0. ? p : q);\np.x = 5.;\n' +
        'return s.m();',
      P + made,
    ],
    [
      'an object that holds it is written',
      oneObject('p', sharedName('p')),
      'const p = new P();\nconst s = mk(p);\nconst w = new W(p);\nw.p.x = 5.;\nreturn s.m();',
      P + made + holder,
    ],
    [
      'a function writes it through an object that holds it',
      oneObject('p', sharedName('p')),
      'const p = new P();\nconst s = mk(p);\nconst w = new W(p);\nwr(w);\nreturn s.m();',
      `${P}${made}${holder}function wr(w: W): void { w.p.x = 5.; }\n`,
    ],
    [
      'a constructor stores and writes it',
      oneObject('p', sharedName('p')),
      'const p = new P();\nconst s = mk(p);\nconst k = new K(p);\nreturn s.m() + k.p.x;',
      `${P}${made}class K {\n  p: P;\n  constructor(p: P) { this.p = p; this.p.x = 5.; }\n}\n`,
    ],
    [
      'a constructor keeps it beside the literal',
      oneObject('p', sharedName('p')),
      'const k = new K(new P());\nk.p.x = 5.;\nreturn k.s.m();',
      `${P}${made}class K {\n  s: S;\n  p: P;\n  constructor(p: P) { this.s = mk(p); this.p = p; }\n}\n`,
    ],
    [
      'it is taken out of an object by destructuring',
      outlives,
      'const w = new W(new P());\nconst s = of(w);\nw.p.x = 5.;\nreturn s.m();',
      `${P}${holder}interface S { m(): f32 }\n` +
        'function of(w: W): S { const { p } = w; return { m(): f32 { return p.x; } }; }\n',
    ],
    [
      'a field named as a capture holds it',
      oneObject('p', sharedName('p')),
      'const p = new P();\nconst s = mk(p);\nconst r: R = { k: 1., captured_p: p };\n' +
        'r.captured_p.x = 5.;\nreturn s.m();',
      `${P}${made}interface R { captured_p: P; k: f32 }\n`,
    ],
    [
      'the function returns it and keeps a literal over it',
      outlives,
      'const p = make();\np.x = 3.;\nreturn s.m();',
      `${P}interface S { m(): f32 }\nlet s: S;\nfunction make(): P {\n  const p = new P();\n` +
        '  s = { m(): f32 { return p.x; } };\n  p.inc();\n  return p;\n}\n',
    ],
    [
      'the function assigns, returns it and keeps a literal over it',
      outlives,
      'const p = make();\np.x = 3.;\nreturn s.m();',
      `${P}interface S { m(): f32 }\nlet s: S;\nfunction make(): P {\n  const p = new P();\n` +
        '  s = { m(): f32 { return p.x; } };\n  p.x = 2.;\n  return p;\n}\n',
    ],
    [
      'a field initializer takes a module object',
      outlives.replaceAll('"p"', '"w"'),
      'g = new P();\nconst w = new W();\nconst o = { m(): f32 { return w.p.x; } };\ng.x = 5.;\n' +
        'return o.m();',
      `${P}let g: P;\nclass W { p: P = g; }\n`,
    ],
    [
      'it is written, and then its name takes a new object',
      oneObject('p', assignedWhole('p')),
      'let p = new P();\nconst s = mk(p);\np.x = 2.;\np = new P();\nreturn s.m();',
      P + made,
    ],
    [
      'an object that holds it is made in a branch',
      oneObject('w', assignedWhole('w')),
      'const p = new P();\nlet w = new W(new P());\nif (p.x > 0.) { w = new W(p); }\n' +
        'const s = mkw(w);\nw.p.x = 6.;\nreturn s.m();',
      `${P}${holder}interface S { m(): f32 }\n` +
        'function mkw(w: W): S { return { m(): f32 { return w.p.x; } }; }\n',
    ],
    [
      'a method of the literal writes a module object that another function reads',
      oneObject('p', '"gp" is not a variable of "f"'),
      'gp = new P();\nconst r = four(gp);\nreturn r * 10. + read();',
      `${P}${writer}let gp: P;\nfunction read(): f32 { return gp.x; }\n`,
    ],
    [
      'a method of the literal writes it, and another parameter can be the object',
      twoWays('two'),
      'const p = new P();\nreturn two(p, p);',
      `${P}function two(p: P, q: P): f32 {\n  const o = { b(): void { p.x += 4.; } };\n  o.b();\n` +
        '  return q.x;\n}\n',
    ],
    [
      'it changes its place with another object',
      oneObject('p', noVariable),
      'const w = new Two();\nconst s = mk(w.a);\n[w.a, w.b] = [w.b, w.a];\nw.b.x = 5.;\nreturn s.m();',
      `${P}${made}class Two {\n  a: P = new P();\n  b: P = new P();\n}\n`,
    ],
    [
      'an object that holds it goes to another object',
      oneObject('q', noVariable),
      'const h = new Hold();\nconst s = lit(h.q);\nconst w = new Wrap(h);\nw.h.q.x = 5.;\nreturn s.m();',
      `${lit}class Hold { q: Q = new Q(); }\n` +
        'class Wrap {\n  h: Hold;\n  constructor(h: Hold) { this.h = h; }\n}\n',
    ],
    [
      'a callee puts it in an object of its own',
      oneObject('q', noVariable),
      'const h = new Hold();\nconst s = lit(h.q);\ntake(h);\nreturn s.m();',
      `${lit}class Hold { q: Q = new Q(); }\nclass Other { q: Q = new Q(); }\n` +
        'function change(h: Hold, o: Other): void { [h.q, o.q] = [o.q, h.q]; }\n' +
        'function take(h: Hold): void {\n  const o = new Other();\n  change(h, o);\n  o.q.x = 5.;\n}\n',
    ],
    [
      'a method of a literal gives it back',
      oneObject('q', noVariable),
      'const q = new Q();\nconst g = getter(q);\nconst s = lit(g.get());\nq.x = 5.;\nreturn s.m();',
      `${lit}interface G { get(): Q }\n` +
        'function getter(q: Q): G { return { get(): Q { return q; } }; }\n',
    ],
    [
      'a constructor hands its new object to a call',
      oneObject('q', sharedName('this')),
      'return new Q().r;',
      'interface S { m(): f32 }\nfunction mk(q: Q): S { return { m(): f32 { return q.v; } }; }\n' +
        'class Q {\n  v: f32 = 1.;\n  r: f32 = 0.;\n  constructor() {\n    const s = mk(this);\n' +
        '    this.v = 9.;\n    this.r = s.m();\n  }\n}\n',
    ],
    [
      'a method writes its object in a loop while a literal reads it',
      twoWays('Ray_step'),
      'const r = new Ray();\nr.step({ at(): f32 { return r.t * 0.5; } });\nreturn r.t;',
      'interface D { at(): f32 }\nclass Ray {\n  t: f32 = 1.;\n  step(d: D): void {\n' +
        '    for (let i = 0; i < 3; i++) { this.t += d.at(); }\n  }\n}\n',
    ],
    [
      'by the function that makes it',
      oneObject('p', noVariable),
      'return mk(make(2.)).m();',
      `${P}${made}function make(x: f32): P {\n  const p = new P();\n  p.x = x;\n  return p;\n}\n`,
    ],
    [
      'in another element of the array',
      oneObject('p', noVariable),
      'const ps = [new P(), new P()];\nconst s = mk(ps[0]);\nps[1].x = 3.;\nreturn s.m();',
      P + made,
    ],
    [
      'in a new object that the function gives back',
      oneObject('p', sharedName('p')),
      'return g(new P()).x;',
      `${P}function g(p: P): P {\n  ${o}  p.x = 3.;\n  const t = o.m();\n  p.x += t;\n  return p;\n}\n`,
    ],
    [
      'by a method that nothing calls, under an object that keeps both',
      oneObject('p', noVariable),
      'return new Scene().go();',
      `${P}${made}class Scene {\n  p: P = new P();\n  s: S;\n  constructor() { this.s = mk(this.p); }\n` +
        '  go(): f32 { return this.s.m(); }\n}\n',
    ],
    [
      'before the literal, by a method that gives its object back',
      oneObject('p', sharedName('p')),
      'const p = new Chain();\np.set(3.);\nreturn over(p).m();',
      'class Chain {\n  x: f32 = 1.;\n  set(v: f32): Chain { this.x = v; return this; }\n}\n' +
        'interface S { m(): f32 }\nfunction over(p: Chain): S { return { m(): f32 { return p.x; } }; }\n',
    ],
    [
      'by a new object in its place',
      oneObject('p', noVariable),
      'const ps = [new P(), new P()];\nconst s = mk(ps[0]);\nps[0] = new P();\nps[0].x = 3.;\n' +
        'return s.m();',
      P + made,
    ],
    [
      'by a builtin that the compiler writes as a function, under a name that a getter gave',
      outlives,
      'const f = new F();\nconst p = f.p;\nconst o = { m(): f32 { return p[0]; } };\nw();\nreturn o.m();',
      'let ga: array<f32, 2> = [1., 2.];\nclass F {\n  v: f32 = 0.;\n  get p(): array<f32, 2> { return ga; }\n}\n' +
        'function w(): void { ga.fill(7.); }\n',
    ],
  ] as const)('%s', (_, sentence, body, before) => {
    bothRefuse(fragmentProgram(body, before), 'TS8099', sentence);
  });
});

describe('what a refusal tells the author to write gives the value of TypeScript (issue #2554, Rule 12.5)', () => {
  const taking =
    'interface S { m(p: P): f32 }\nfunction mk(): S { return { m(p: P): f32 { return p.x; } }; }\n';
  const cases: readonly (readonly [form: string, value: number, body: string, before: string])[] = [
    [
      'a method that takes the object, where the owner writes it',
      55,
      'const p = new P();\nreturn g(p) * 10. + p.x;',
      `${P}function g(p: P): f32 {\n  const o = { m(q: P): f32 { return q.x; } };\n  p.x = 5.;\n` +
        '  return o.m(p);\n}\n',
    ],
    [
      'a method that takes the object, where another object holds it',
      5,
      'const s = mk();\nconst w = new W(new P());\nw.p.x = 5.;\nreturn s.m(w.p);',
      P + holder + taking,
    ],
    [
      'a method that takes the object whose method calls it in a loop',
      3.375,
      'const r = new Ray();\nr.step({ at(q: Ray): f32 { return q.t * 0.5; } });\nreturn r.t;',
      'interface D { at(r: Ray): f32 }\nclass Ray {\n  t: f32 = 1.;\n  step(d: D): void {\n' +
        '    for (let i = 0; i < 3; i++) { this.t += d.at(this); }\n  }\n}\n',
    ],
    [
      'a function of the file that writes the object',
      32,
      'const p = new P();\ncount(p);\nreturn count(p) * 10. + p.x - 1.;',
      `${P}function count(p: P): f32 { p.x += 1.; return p.x; }\n`,
    ],
  ];
  for (const [form, value, body, before] of cases) {
    it(form, () => {
      expect(typescriptValue(fragmentProgram(body, before))).toBe(value);
      agreesWithTypeScript(body, before);
    });
  }
});
