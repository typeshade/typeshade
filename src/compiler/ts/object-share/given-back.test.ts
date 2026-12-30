// Verifies: Rule 8.8 (docs/language-design.md; traced in reqs/).
import { describe, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const takes = (source: string): void => {
  for (const x of [0, 1]) takesAsTypeScript(source, 'f', [x], typescriptValue(source, 'f', [x]));
};

const mayHaveAName = (name: string, call: string): string =>
  `"${name}" would name an object that "${call}" gives back, which may already have a name, and ` +
  'the function writes an object after that. One object under two names is not supported yet ' +
  '(change 0142, stage 2). Read what you need from the call first, or write through the name ' +
  'that holds the object.';

const SETTERS = {
  'a method': 'set(x: f32): Q { this.k[0] = x; return this; }',
  'an arrow function in a field': 'set = (x: f32): Q => { this.k[0] = x; return this; };',
  'a function expression in a field':
    'set = function (this: Q, x: f32): Q { this.k[0] = x; return this; };',
};

const withSetter = (setter: string, body: string, members = ''): string => `"use typeshade";
class Q {
  k: array<f32, 2> = [3., 4.];
  ${setter}
  ${members}
}
class H { q: Q = new Q(); }
let gq: Q;
function write(q: Q): void { q.set(7.); }
export function f(x: f32): f32 {
  gq = new Q();
  const p = new Q();
  const h = new H();
  ${body}
}
`;

describe('a name of the object that a call gives back is that object (rule 1)', () => {
  describe.each(Object.entries(SETTERS))('%s', (_kind, setter) => {
    it.each([
      'const s = p.set(5.); p.set(9.); return s.k[0];',
      'const s = p.set(5.); p.k = [8., 9.]; return s.k[0];',
      'const s = p.set(5.); s.k[0] = 9.; return p.k[0];',
      'const s = p.set(5.); s.set(9.); return p.k[0];',
      'const s = p.set(5.).set(6.); p.set(9.); return s.k[0];',
      'const r = p.set(5.); const s = r.set(6.); p.set(9.); return s.k[0] + r.k[0];',
      'const s = p.set(5.), t = p.set(7.); return s.k[0] + t.k[0];',
      'let s = p.set(5.); p.set(9.); return s.k[0];',
      'const s = h.q.set(5.); h.q.set(9.); return s.k[0];',
      'const s = gq.set(5.); gq.set(9.); return s.k[0];',
      'const s = p.set(5.); h.q.set(9.); return s.k[0] + h.q.k[0];',
      'const s = p.set(5.); write(p); return s.k[0];',
      'const s = new Q().set(5.); s.set(9.); return s.k[0];',
      'let t = 0.; for (let i = 0; i < 2; i++) { const s = p.set(5.); p.set(9.); t += s.k[0]; } return t;',
    ])('takes %s', (body) => {
      takes(withSetter(setter, body));
    });

    it('takes a write through the name in a method of the class', () => {
      const go = 'go(): void { const s = this.set(5.); s.k[0] = 9.; }';
      takes(withSetter(setter, 'p.go(); return p.k[0];', go));
    });
  });

  it('takes a write through a parameter whose method gives back its object', () => {
    takes(`"use typeshade";
class Q { k: array<f32, 2> = [3., 4.]; me = (): Q => this; }
function w(p: Q): void { const s = p.me().me(); s.k[0] = 7.; }
export function f(x: f32): f32 { const p = new Q(); w(p); return p.k[0]; }
`);
  });

  it('takes an abstract method that gives back its object in each class', () => {
    takes(`"use typeshade";
abstract class A { k: array<f32, 2> = [1., 2.]; abstract me(): A; go(): f32 { const s = this.me(); this.k[0] = 7.; return s.k[0]; } }
class B extends A { n: f32 = 0.; me(): B { return this; } }
export function f(x: f32): f32 { const b = new B(); return b.go(); }
`);
  });

  it('takes a function in a field that gives back a new object, beside a write', () => {
    takes(`"use typeshade";
class Q { k: array<f32, 2> = [3., 4.]; make = (): Q => new Q(); }
export function f(x: f32): f32 { const p = new Q(); const s = p.make(); p.k[0] = 7.; return s.k[0]; }
`);
  });
});

describe('a call that may give back another place is refused before a write (rule 5)', () => {
  const ARROWS = {
    'another function of a field':
      'to = (x: f32): Q => { this.k[0] = x; return this; }; set = (x: f32): Q => { return this.to(x); };',
    'a name of this': 'set = (x: f32): Q => { const t = this; t.k[0] = x; return t; };',
    'a choice': 'set = (x: f32): Q => { this.k[0] = x; return x > 0. ? this : this; };',
  };

  it.each(Object.entries(ARROWS))('refuses %s', (_kind, setter) => {
    bothRefuse(
      withSetter(setter, 'const s = p.set(5.).k; p.set(7.); return s[0];'),
      'TS8099',
      mayHaveAName('s', 'p.set(5.).k'),
    );
  });

  it.each(Object.entries(ARROWS))('takes %s where no write follows', (_kind, setter) => {
    takes(withSetter(setter, 'const s = p.set(5.).k; return s[0];'));
  });

  it('refuses a getter of the object', () => {
    const getter = 'get kk(): array<f32, 2> { return this.k; }';
    bothRefuse(
      withSetter(
        SETTERS['an arrow function in a field'],
        'const s = p.set(5.).kk; p.set(7.); return s[0];',
        getter,
      ),
      'TS8099',
      mayHaveAName('s', 'p.set(5.).kk'),
    );
  });

  const another = (entry: string): string => `"use typeshade";
abstract class A { k: array<f32, 2> = [1., 2.]; abstract me(): A; go(): f32 { const s = this.me().k; s[0] = 6.; return s[0]; } }
class B extends A { n: f32 = 0.; me(): B { this.k[1] = 5.; return this; } }
class C extends A { b: B = new B(); me(): B { return this.b; } }
export function f(x: f32): f32 { const b = new B(); const c = new C(); return ${entry}; }
`;

  it('refuses a write through a name of another object that a reached override gives back', () => {
    bothRefuse(another('b.go() + c.go()'), 'TS8099', mayHaveAName('s', 'this.me().k'));
  });

  it('takes the same class where only the override that gives back its object is reached', () => {
    takes(another('b.go() + c.b.k[0]'));
  });
});

describe('a call that puts another object at the place of its receiver (rule 5)', () => {
  const replaced = (place: string): string =>
    `"s" names "${place}", and its own declaration puts another object there. That is not ` +
    'supported yet (change 0142, stage 2). Put the other object there in a statement of its own, ' +
    'before or after this one.';
  const program = (me: string, body: string): string => `"use typeshade";
class Q { k: f32 = 1.; ${me} }
class H { q: Q = new Q(); renew(): f32 { this.q = new Q(); this.q.k = 50.; return 5.; } }
let g: Q;
function renew(): f32 { g = new Q(); g.k = 50.; return 5.; }
function first(q: Q, v: f32): Q { return q; }
function second(v: f32, q: Q): Q { return q; }
export function f(x: f32): f32 { g = new Q(); const h = new H(); const p = new Q(); ${body} }
`;

  describe.each([
    ['a method', 'me(v: f32): Q { return this; }'],
    ['an arrow function in a field', 'me = (v: f32): Q => this;'],
  ])('%s', (_kind, me) => {
    it.each([
      ['g', 'const s = g.me(renew()); g.k += 1.; return s.k;'],
      ['g', 'const s = g.me(1.).me(renew()); g.k += 1.; return s.k;'],
      [
        'l',
        'let l = new Q(); const r = (): f32 => { l = new Q(); l.k = 9.; return 1.; }; const s = first(l, r()); return s.k;',
      ],
      ['h.q', 'const s = h.q.me(h.renew()); h.q.k += 1.; return s.k;'],
    ])('refuses a name of %s in %s', (place, body) => {
      bothRefuse(program(me, body), 'TS8099', replaced(place));
    });

    it.each([
      'const s = g.me(renew()); return s.k;',
      'let s = g.me(renew()); return s.k;',
      'let s = g.me(renew()).me(1.); return g.k;',
      'const s = g.me(renew()).me(1.); return s.k;',
      'const s = first(g, renew()); return s.k;',
      'const s = p.me(renew()); p.k = 8.; return s.k;',
      'let l = new Q(); const r = (): f32 => { l = new Q(); l.k = 9.; return 1.; }; const s = second(r(), l); return s.k;',
      'let l = new Q(); const r = (): f32 => { l = new Q(); l.k = 9.; return 1.; }; const s = second(r(), l); l.k = 4.; return s.k;',
    ])('takes %s', (body) => {
      takes(program(me, body));
    });
  });
});

describe('a function in a field that calls itself', () => {
  it.each([
    `class Leaf { k: f32 = 2.; make = (): Leaf => new Leaf(); }
class Wrap { inner: Leaf = new Leaf(); pick = (): Leaf => this.inner; make = (): Leaf => this.pick().make(); }
export function f(x: f32): f32 { const w = new Wrap(); const s = w.make(); return s.k; }`,
    `class Q { k: f32 = 1.; make = (n: i32): Q => n > 0 ? new Q() : this.make(n + 1); }
export function f(x: f32): f32 { const s = new Q().make(1); return s.k; }`,
  ])('takes %s', (body) => {
    takes(`"use typeshade";\n${body}\n`);
  });
});
