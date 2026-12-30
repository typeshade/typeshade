// Verifies: Rule 8.8 (docs/language-design.md; traced in reqs/).
import { describe, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const FIELDS = {
  'an arrow function': 'set = (x: f32): Q => { this.k[0] = x; return this; };',
  'an arrow function with no return type': 'set = (x: f32) => { this.k[0] = x; return this; };',
  'an arrow function that writes nothing': 'set = (x: f32): Q => this;',
};

const withField = (field: string, body: string): string => `"use typeshade";
class Q {
  k: array<f32, 2> = [3., 4.];
  v: f32 = 1.;
  ${field}
  replace(): void { this.k = [8., 9.]; }
}
class H { q: Q = new Q(); }
let gq: Q;
function rep(): void { gq.k = [8., 9.]; }
export function f(x: f32): f32 {
  gq = new Q();
  const p = new Q();
  const h = new H();
  let ls = [new Q(), new Q()];
  const j = x > 0. ? 1 : 0;
  ${body}
}
`;

const withAbstract = (body: string, before = '', classes = ''): string => `"use typeshade";
abstract class A {
  k: array<f32, 2> = [1., 2.];
  v: f32 = 1.;
  abstract me(): A;
  replace(): void { this.k = [8., 9.]; }
  go(): f32 { ${body} }
}
class B extends A { n: f32 = 1.; me(): B { this.k[0] = 5.; return this; } }
${classes}export function f(x: f32): f32 { const b = new B(); ${before}return b.go(); }
`;

const replaced = (place: string): string =>
  `"s" names "${place}", and this statement puts another object there while "s" is still ` +
  'used. That is not supported yet (change 0142, stage 2). Read what you need from "s" ' +
  'before this statement.';

const takes = (source: string): void => {
  for (const x of [0, 1]) takesAsTypeScript(source, 'f', [x], typescriptValue(source, 'f', [x]));
};

describe('a name behind a function in a field that gives back its object (rule 5)', () => {
  describe.each(Object.entries(FIELDS))('%s', (_kind, field) => {
    it.each([
      ['p.set(5.).k', 'p.k = [8., 9.];'],
      ['p.set(5.).set(6.).k', 'p.k = [8., 9.];'],
      ['h.q.set(5.).k', 'h.q.k = [8., 9.];'],
      ['h.q.set(5.).k', 'h.q = new Q();'],
      ['ls[j].set(5.).k', 'ls[j].k = [8., 9.];'],
      ['p.set(5.).k', 'p.replace();'],
    ])('refuses %s where %s follows', (place, replacing) => {
      const source = withField(field, `const s = ${place}; ${replacing} return s[0];`);
      bothRefuse(source, 'TS8099', replaced(place));
    });

    it.each([
      'const s = p.set(5.).k; return s[0];',
      'const s = p.set(5.).k; s[1] = 6.; return s[0] + p.k[1];',
      'const s = p.set(5.).k; p.k[0] = 6.; p.v = 2.; return s[0];',
      'const s = p.set(5.).k; h.q.k = [8., 9.]; return s[0];',
      'const s = p.set(5.).k; const y = s[0]; p.k = [8., 9.]; return y;',
      'const s = gq.set(5.).k; rep(); return s[0] + gq.k[0];',
    ])('takes %s', (body) => {
      takes(withField(field, body));
    });
  });
});

describe('a name behind an abstract method that gives back its object (rule 5)', () => {
  it.each([
    ['this.me().k', 'this.k = [8., 9.];'],
    ['this.me().me().k', 'this.k = [8., 9.];'],
    ['this.me().k', 'this.replace();'],
  ])('refuses %s where %s follows', (place, replacing) => {
    const source = withAbstract(`const s = ${place}; ${replacing} return s[0];`);
    bothRefuse(source, 'TS8099', replaced(place));
  });

  it('refuses it where another class gives back another object', () => {
    const source = withAbstract(
      'const s = this.me().k; this.k = [8., 9.]; return s[0];',
      'const c = new C(); const y = c.go(); ',
      'class C extends A { b: B = new B(); me(): B { return this.b; } }\n',
    );
    bothRefuse(source, 'TS8099', [
      '"s" would name an object that "this.me().k" gives back, which may already have a name, ' +
        'and the function writes an object after that. One object under two names is not ' +
        'supported yet (change 0142, stage 2). Read what you need from the call first, or write ' +
        'through the name that holds the object.',
      replaced('this.me().k'),
    ]);
  });

  it.each([
    'const s = this.me().k; return s[0];',
    'const s = this.me().k; this.k[0] = 6.; this.v = 2.; return s[0];',
    'const s = this.me().k; const y = s[0]; this.k = [8., 9.]; return y;',
  ])('takes %s', (body) => {
    takes(withAbstract(body));
  });
});

describe('a later call that replaces another field, in both orders of the members (rule 5)', () => {
  const GO = 'go(): f32 { const s = this.me().k; this.t(); return s[0]; }';
  const T = 't(): void { this.me().rj(); }';
  const FIELDS = 'k: array<f32, 2> = [3., 4.]; j: array<f32, 2> = [1., 1.];';
  const RJ = 'rj(): void { this.j = [8., 9.]; }';
  const ENTRY = 'export function f(x: f32): f32 { const b = new B(); return b.go(); }';

  it.each([
    ['the reader first', `${GO} ${T}`],
    ['the writer first', `${T} ${GO}`],
  ])('takes it with %s', (_order, members) => {
    takes(`"use typeshade";
class B { ${FIELDS} me = (): B => { this.k[0] = 5.; return this; }; ${RJ} ${members} }
${ENTRY}
`);
    takes(`"use typeshade";
abstract class A { ${FIELDS} abstract me(): A; ${RJ} ${members} }
class B extends A { n: f32 = 1.; me(): B { this.k[0] = 5.; return this; } }
${ENTRY}
`);
  });
});

describe('a write through the name itself, where another member has the name of the call', () => {
  const Q =
    'class Q { k: array<f32, 2> = [3., 4.]; r: R = new R(); set = (x: f32): Q => { this.k[0] = x; return this; }; }';
  const own = (other: string, body: string): string => `"use typeshade";
class R { l: array<f32, 2> = [1., 2.]; rl(): void { this.l = [7., 8.]; } }
${other}
${Q}
export function f(x: f32): f32 { const p = new Q(); ${body} }
`;

  it.each([
    ['a field', 'class U { set: f32 = 0.; }'],
    ['a method', 'class U { set(x: f32): f32 { return x; } }'],
    ['a function in a field', 'class U { set = (x: f32): f32 => x; }'],
    ['no other member', ''],
  ])('takes it beside %s', (_kind, other) => {
    takes(own(other, 'const s = p.set(5.).set(4.).k; s[0] = 6.; return s[0] + p.k[0];'));
    takes(own(other, 'const s = p.set(5.).set(4.).r; s.l = [5., 6.]; return s.l[0] + p.r.l[0];'));
    takes(own(other, 'const s = p.set(5.).set(4.).r; s.rl(); return s.l[0] + p.r.l[0];'));
    takes(own(other, 'const s = p.set(5.).set(4.).r; const u = s; u.l = [5., 6.]; return s.l[0];'));
  });

  it('takes it where another class of the abstract method gives back another object', () => {
    takes(`"use typeshade";
abstract class A { k: array<f32, 2> = [1., 2.]; abstract me(): A; go(): f32 { const s = this.me().k; s[0] = 6.; return s[0] + this.k[0]; } }
class B extends A { n: f32 = 1.; me(): B { this.k[0] = 5.; return this; } }
class C extends A { b: B = new B(); me(): B { return this.b; } }
export function f(x: f32): f32 { const b = new B(); const c = new C(); return b.go() + c.b.k[0]; }
`);
  });
});
