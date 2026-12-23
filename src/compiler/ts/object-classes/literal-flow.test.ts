// Verifies: Rule 8.17, Rule 8.25 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import { agreesWithTypeScript, fragmentProgram } from '../../../testing/typescript-value.js';

const HEAD = `class Cell { v: f32 = 0.; }
interface H { q: array<Cell, 2>; n: f32 }
class M { n: f32 = 0.; w(a: array<Cell, 2>): void { a.forEach(ad); } }
function ad(c: Cell): void { c.v += 1.; }
function setA(q: array<Cell, 2>): void { q.forEach(ad); }
function sum(q: array<Cell, 2>): f32 { return q[0].v + q[1].v * 10.; }
`;
const Q = 'const q: array<Cell, 2> = [new Cell(), new Cell()];';
const Z = 'const z: array<Cell, 2> = [new Cell(), new Cell()];';
const HQ = 'const h: H = { q: [new Cell(), new Cell()], n: 1. };';
const w = (body: string): string => `const o = { w(a: array<Cell, 2>): f32 { ${body} } };`;

describe('a method writes the object that its literal captured through a parameter', () => {
  const refused: readonly (readonly [string, string])[] = [
    ['a function', `${Q} ${w('setA(a); return q[1].v;')} return o.w(q);`],
    ['forEach', `${Q} ${w('a.forEach(ad); return q[1].v;')} return o.w(q);`],
    ['a class method', `${Q} const m = new M(); ${w('m.w(a); return q[1].v;')} return o.w(q);`],
    [
      'a function that takes a field of the parameter',
      `${HQ} const o = { w(a: H): f32 { setA(a.q); return h.q[1].v; } }; return o.w(h);`,
    ],
    ['a function, and hands the capture on', `${Q} ${w('setA(a); return sum(q);')} return o.w(q);`],
    [
      'a function, and reads the capture before and after',
      `${Q} ${w('const r = q[1].v; setA(a); return r + q[1].v;')} return o.w(q);`,
    ],
    [
      'a function in a loop that reads the capture first',
      `${Q} ${w('let r = 0.; for (let i: u32 = 0; i < 3; i++) { r += q[1].v; setA(a); } return r;')} return o.w(q);`,
    ],
    [
      'a function, and reads a name of an element',
      `${Q} ${w('const s = q[1]; setA(a); return s.v;')} return o.w(q);`,
    ],
    [
      'a function, and a nested literal reads the capture',
      `${Q} ${w('const i = { g(): f32 { return q[1].v; } }; setA(a); return i.g();')} return o.w(q);`,
    ],
    [
      'a function, by its second parameter',
      `${Q} ${Z} const o = { w(a: array<Cell, 2>, b: array<Cell, 2>): f32 { setA(b); return q[1].v + a[0].v; } }; return o.w(z, q);`,
    ],
    [
      'a function, after a call with another object',
      `${Q} ${Z} ${w('setA(a); return q[1].v;')} return o.w(z) + o.w(q);`,
    ],
    [
      'a function, in a literal with a field',
      `${Q} const o = { n: 2., w(a: array<Cell, 2>): f32 { setA(a); return q[1].v + this.n; } }; return o.w(q);`,
    ],
  ];
  for (const [name, body] of refused)
    it(`with ${name}, and reads the capture later: refused`, () => {
      const source = fragmentProgram(body, HEAD);
      const at = source.indexOf('const o =') + 'const o ='.length;
      const callee = `ObjectLiteral_${String(at)}_w`;
      bothRefuse(
        source,
        'TS8099',
        `A method of an object literal holds a variable or an object in a cell, and a call passes it to "${callee}" while code that "${callee}" runs reads or writes the cell: one object reached two ways in one call is not supported yet (change 0162, deviation D5: the cell of a by-reference capture). Read what the call needs from it before the call, and pass that value.`,
      );
    });

  const taken: readonly (readonly [string, string])[] = [
    [
      'reads the capture before the write',
      `${Q} ${w('const r = q[1].v; setA(a); return r;')} return o.w(q) * 10. + q[0].v;`,
    ],
    [
      'hands the capture on before the write',
      `${Q} ${w('const r = sum(q); setA(a); return r;')} return o.w(q) * 10. + q[0].v;`,
    ],
    [
      'reads another field of the capture',
      `${HQ} ${w('setA(a); return h.n;')} return o.w(h.q) * 10. + h.q[1].v;`,
    ],
    [
      'is called with another object only',
      `${Q} ${Z} ${w('setA(a); return q[1].v;')} return o.w(z) + z[0].v * 10.;`,
    ],
    [
      'reads the capture in a nested literal before the write',
      `${Q} ${w('const i = { g(): f32 { return q[1].v; } }; const r = i.g(); setA(a); return r;')} return o.w(q) * 10. + q[1].v;`,
    ],
  ];
  for (const [name, body] of taken)
    it(`and ${name}: the value of TypeScript`, () => {
      expect(agreesWithTypeScript(body, HEAD).result.wgsl).not.toContain('cells_');
    });
});
