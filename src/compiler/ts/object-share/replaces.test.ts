import { describe, it } from 'bun:test';
import { TS_CODES } from '../codes.js';
import { bothRefuse } from '../../../testing/both-halves.js';
import { agreesWithTypeScript, fragmentProgram } from '../../../testing/typescript-value.js';

// Verifies: Rule 8.25

const CLASSES = `class Cell { v: f32 = 0.; }
class Host {
  q: array<Cell, 2> = [new Cell(), new Cell()];
  bump(): void { this.q[0].v += 1.; }
  swap(): void { this.q[0] = new Cell(); }
  me(): Host { return this; }
}
function add(c: Cell): void { c.v += 1.; }
function put(p: array<Cell, 2>): void { p[0] = new Cell(); }
function handOn(p: array<Cell, 2>): void { put(p); }
function each(p: array<Cell, 2>): void { p.forEach(add); }
function same(p: array<Cell, 2>): array<Cell, 2> { return p; }
function direct(p: array<Cell, 2>): void { p[0].v += 1.; }
function build(p: array<Cell, 2>): void { const own = new Host(); own.bump(); p[0].v += own.q[0].v; }
`;

const NAMED = (call: string): string => `const h = new Host();
  const q = h.q;
  q[0].v = 3.;
  const c = q[0];
  ${call};
  return c.v * 10. + q[0].v;`;

const LOOPED = (call: string): string => `const q: array<Cell, 2> = [new Cell(), new Cell()];
  let r: f32 = 0.;
  for (const c of q) { ${call}; r = r * 10. + c.v; }
  return r;`;

const replaced = (name: string, place: string): string =>
  `"${name}" names "${place}", and this statement puts another object there while "${name}" is ` +
  `still used. That is not supported yet (change 0142, stage 2). Read what you need from ` +
  `"${name}" before this statement.`;

const LOOPS_OVER_THE_ARRAY =
  `This statement may put another object in "q" inside the loop that ` +
  `names its elements "c". A loop that must keep the array and the objects it found is not ` +
  `supported yet (change 0142, stage 2). Loop over the indexes, for (let i = 0; i < q.length; ` +
  `i++), and read q[i].`;

describe('a call while a name holds an element of its argument', () => {
  for (const call of ['each(q)', 'direct(q)', 'build(q)', 'each(same(q))', 'h.bump()'])
    it(`keeps the object of the name: ${call} writes only fields`, () => {
      agreesWithTypeScript(NAMED(call), CLASSES);
    });

  for (const call of ['each(q)', 'direct(q)', 'build(q)'])
    it(`keeps the elements of a loop: ${call} writes only fields`, () => {
      agreesWithTypeScript(LOOPED(call), CLASSES);
    });

  for (const [call, sentence] of [
    ['put(q)', replaced('c', 'q[0]')],
    ['handOn(q)', replaced('c', 'q[0]')],
    ['h.swap()', replaced('q', 'h.q')],
    ['put(same(q))', replaced('c', 'q[0]')],
    ['put(same(same(q)))', replaced('c', 'q[0]')],
    ['handOn(same(q))', replaced('c', 'q[0]')],
    ['h.me().swap()', replaced('q', 'h.q')],
  ] as const)
    it(`is refused where ${call} puts another object there`, () => {
      bothRefuse(fragmentProgram(NAMED(call), CLASSES), TS_CODES.UNSUPPORTED, [sentence]);
    });

  for (const call of ['put(q)', 'handOn(q)', 'put(same(q))', 'handOn(same(q))'])
    it(`is refused in a loop where ${call} puts another object there`, () => {
      bothRefuse(fragmentProgram(LOOPED(call), CLASSES), TS_CODES.UNSUPPORTED, [
        LOOPS_OVER_THE_ARRAY,
      ]);
    });

  for (const call of ['inner(q[0])', 'q.forEach(inner)', 'sameCups(q).forEach(inner)'])
    it(`is refused where ${call} puts another object in a field that has a name`, () => {
      bothRefuse(
        fragmentProgram(
          `const q: array<Cup, 2> = [new Cup(), new Cup()];
           const n = q[0].held;
           ${call};
           return n.w * 10. + q[0].held.w;`,
          `${CLASSES}class In { w: f32 = 0.; }
class Cup { held: In = new In(); }
function inner(c: Cup): void { c.held = new In(); c.held.w = 7.; }
function sameCups(p: array<Cup, 2>): array<Cup, 2> { return p; }
`,
        ),
        TS_CODES.UNSUPPORTED,
        [replaced('n', 'q[0].held')],
      );
    });
});
