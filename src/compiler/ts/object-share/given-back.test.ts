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
