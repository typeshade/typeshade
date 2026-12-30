// Verifies: Rule 8.8, Rule 8.10 (docs/language-design.md; traced in reqs/).
import { describe, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const takes = (source: string): void => {
  takesAsTypeScript(source, 'f', [1], typescriptValue(source, 'f', [1]));
};

const program = (members: string, body: string): string => `"use typeshade";
class Q { k: f32 = 1.; ${members} }
class H { q: Q = new Q(); renew(): f32 { this.q = new Q(); this.q.k = 50.; return 5.; } }
let g: Q;
let other: Q;
let gs: array<Q, 2>;
function renew(): f32 { g = new Q(); g.k = 50.; return 5.; }
function poke(): f32 { g.k = g.k + 7.; return 8.; }
function maybe(x: f32): f32 { if (x > 0.) { g = new Q(); } return 5.; }
function renewOther(): f32 { other = new Q(); other.k = 70.; return 8.; }
function renewSecond(): f32 { gs[1] = new Q(); gs[1].k = 50.; return 5.; }
function id(q: Q, v: f32): Q { return q; }
function di(v: f32, q: Q): Q { return q; }
function mid(v: f32, q: Q, w: f32): Q { return q; }
function renewed(v: f32): Q { g = new Q(); return g; }
export function f(x: f32): f32 {
  g = new Q();
  other = new Q();
  gs = [new Q(), new Q()];
  const h = new H();
  ${body}
}
`;

const KINDS = {
  methods: 'me(v: f32): Q { return this; } set(v: f32): Q { this.k = v; return this; }',
  'functions in fields':
    'me = (v: f32): Q => this; set = (v: f32): Q => { this.k = v; return this; };',
};

it('refuses a later argument that writes, where the object may be another one', () => {
  bothRefuse(
    program(KINDS.methods, 'return g.me(maybe(x)).me(poke()).k;'),
    'TS8099',
    '"g.me(maybe(x)).me(poke())" passes an object, and a later argument may write into it. Which ' +
      'object it is depends on the run, so the function reads a copy from before that write, ' +
      'which is not supported yet. To read what the later argument wrote, take that argument in a ' +
      'const on a line of its own first. To read the object as it was, pass a copy of it.',
  );
});

it.each(['g.me(1.).set(2.); return g.k;', 'const s = g; g.me(1.); return s.k;'])(
  'takes %s beside a function in a field that is not called and replaces the object',
  (body) => {
    const swap = 'swap = (v: f32): Q => { g = new Q(); return this; };';
    const other = 'class Other { n: f32 = 0.; me = (v: f32): Q => { g = new Q(); return g; }; }';
    const source = program(`${KINDS['functions in fields']} ${swap}`, body);
    takes(source.replace('let g: Q;', `${other}\nlet g: Q;`));
  },
);

describe.each(Object.entries(KINDS))(
  'a chain of %s whose call puts another object at its start',
  (_kind, members) => {
    it.each([
      'return g.me(renew()).k;',
      'return g.me(renew()).k * 100. + g.k;',
      'const s = g.me(renew()).k; return s;',
      'return g.me(1.).me(renew()).k;',
      'return g.set(2.).me(renew()).k;',
      'return g.me(renew()).me(1.).k;',
      'return g.me(renew()).me(poke()).k;',
      'return g.me(renew()).me(1.).me(poke()).k * 100. + g.k;',
      'const s = g.me(renew()).me(poke()); return s.k;',
      'const s = g.me(1.).me(renew()).me(poke()); return s.k * 100. + g.k;',
      'return id(id(g, renew()), poke()).k;',
      'return id(di(renew(), g), poke()).k * 100. + g.k;',
      'return id(di(maybe(x), g), poke()).k;',
      'return id(id(di(renew(), g), 1.), poke()).k;',
      'return id(mid(renew(), g, renew()), poke()).k;',
      'return id(renewed(1.), poke()).k;',
      'return renewed(1.).me(poke()).k * 100. + g.k;',
      'return g.set(4.).me(renew()).me(poke()).k;',
      'return h.q.me(h.renew()).k;',
      'return gs[1].me(renewSecond()).k;',
      'let i = 1; return gs[i].me(renewSecond()).k;',
    ])('reads the object from before in %s', (body) => {
      takes(program(members, body));
    });

    it.each([
      'g.set(renewOther()).set(3.); return g.k;',
      'return g.set(2.).set(renewOther()).k;',
      'g.me(1.).set(3.); return g.k;',
    ])('still writes the object in %s', (body) => {
      takes(program(members, body));
    });

    it.each([
      ['g.me(renew())', 'g', 'g.me(renew()).set(3.); return g.k;'],
      ['g.me(renew())', 'g', 'let s = g.me(renew()).set(3.); return g.k;'],
      ['g.me(renew())', 'g', 'return g.me(renew()).set(3.).k;'],
      ['h.q.me(h.renew())', 'h.q', 'h.q.me(h.renew()).set(3.); return h.q.k;'],
    ])('refuses a write after %s, which replaces %s, in %s', (call, place, body) => {
      bothRefuse(
        program(members, body),
        'TS8099',
        `"Q.set" changes the object that "${call}" gives back, and that call may put another object ` +
          `in "${place}". That is not supported yet (change 0142, stage 2). Put the other object ` +
          'there in a statement of its own, before or after this one.',
      );
    });
  },
);
