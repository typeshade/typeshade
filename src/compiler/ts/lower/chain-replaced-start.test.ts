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
function renewOther(): f32 { other = new Q(); other.k = 70.; return 8.; }
function renewSecond(): f32 { gs[1] = new Q(); gs[1].k = 50.; return 5.; }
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
        `"Q.set" changes the object that "${call}" gives back, and that call puts another object ` +
          `in "${place}". That is not supported yet (change 0142, stage 2). Put the other object ` +
          'there in a statement of its own, before or after this one.',
      );
    });
  },
);
