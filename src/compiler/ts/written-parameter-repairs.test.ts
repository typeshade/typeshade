// Verifies: Rule 8.25, Rule 12.5 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { agreesWithTypeScript, fragmentProgram } from '../../testing/typescript-value.js';
import { bothHalves } from '../../testing/both-halves.js';

const FILE = `class In { w: f32 = 0.; }
class Cell { v: f32 = 1.; inner: In = new In(); }
function add(c: Cell): void { c.v += 1.; }
function twice(c: Cell): void { c.v *= 2.; }
function count(a: Cell, c: Cell): Cell { a.v += c.v; return a; }
function pick(q: array<Cell, 2>, e: array<Cell, 2>, b: bool): array<Cell, 2> { if (b) { return q; } return e; }
function addAll(p: array<Cell, 2>): f32 { p.forEach(add); return p[0].v; }
`;
const CELLS =
  'const q: array<Cell, 2> = [new Cell(), new Cell()]; ' +
  'const e: array<Cell, 2> = [new Cell(), new Cell()]; const c = new Cell(); e[1].v = 5.;';

interface Half {
  readonly file?: string;
  readonly body: string;
}

const repairs: readonly (readonly [says: string, refused: Half, repaired: Half])[] = [
  [
    'Write an if that calls "addAll" with each object by its name.',
    { body: 'const s = addAll(pick(q, e, c.v > 1.)); return s + q[0].v + e[0].v * 10.;' },
    {
      body: 'let s: f32 = 0.; if (c.v > 1.) { s = addAll(q); } else { s = addAll(e); } return s + q[0].v + e[0].v * 10.;',
    },
  ],
  [
    'Write a for loop that calls "count".',
    { body: 'const r = e.reduce(count, c); return c.v;' },
    { body: 'for (const x of e) { count(c, x); } return c.v;' },
  ],
  [
    'Write a for loop that writes that element itself.',
    { body: 'const r = e.reduce(count); return e[0].v;' },
    { body: 'for (let i: u32 = 1; i < 2; i++) { e[0].v += e[i].v; } return e[0].v;' },
  ],
  [
    'Return "a" from "last".',
    {
      file: 'function last(a: Cell, c: Cell): Cell { a.v += c.v; return c; }',
      body: 'return e.reduce(last, new Cell()).v;',
    },
    {
      file: 'function last(a: Cell, c: Cell): Cell { a.v += c.v; return a; }',
      body: 'return e.reduce(last, new Cell()).v;',
    },
  ],
  [
    'Write a for loop that calls the function.',
    { body: 'const g = c.v > 1. ? add : twice; e.forEach(g); return e[1].v;' },
    { body: 'const g = c.v > 1. ? add : twice; for (const x of e) { g(x); } return e[1].v;' },
  ],
  ...['const k = c.inner; k.w = 3.;', 'add(c);'].flatMap((write): [string, Half, Half][] => {
    const says = 'Write this function as a function of the file or of a namespace';
    const repaired = {
      file: `function go(c: Cell): f32 { ${write} return c.v; }`,
      body: 'return go(c) + c.v * 10. + c.inner.w;',
    };
    return [
      [
        says,
        {
          file: `class K { go(c: Cell): f32 { ${write} return c.v; } }`,
          body: 'return new K().go(c) + c.v * 10. + c.inner.w;',
        },
        repaired,
      ],
      [
        says,
        {
          file: `function go<T extends Cell>(c: T): f32 { ${write} return c.v; }`,
          body: 'return go(c) + c.v * 10. + c.inner.w;',
        },
        repaired,
      ],
      [
        says,
        {
          body: `const go = (c: Cell): f32 => { ${write} return c.v; }; return go(c) + c.v * 10. + c.inner.w;`,
        },
        repaired,
      ],
    ];
  }),
];

describe('what a refusal of a written parameter says to write is accepted', () => {
  it.each(repairs)('%s', (says, refused, repaired) => {
    const { compiler, editor } = bothHalves(
      fragmentProgram(`${CELLS} ${refused.body}`, `${FILE}${refused.file ?? ''}\n`),
    );
    for (const said of [compiler, editor]) expect(said.join('\n')).toContain(says);
    agreesWithTypeScript(`${CELLS} ${repaired.body}`, `${FILE}${repaired.file ?? ''}\n`);
  });

  it('names the parameter and not the second name that a generic function writes', () => {
    const { compiler } = bothHalves(
      fragmentProgram(
        `${CELLS} return go(c);`,
        `${FILE}function go<T extends Cell>(c: T): f32 { const k = c; k.v = 1.; return k.v; }\n`,
      ),
    );
    expect(compiler.join('\n')).toContain('Cannot write through parameter "c"');
  });
});
