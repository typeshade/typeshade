// Verifies: Rule 8.23 (docs/language-design.md; traced in reqs/).

import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';
import { facesOf, load, type Loaded } from '../../testing/growing-load.js';
import { madeOf } from '../../core/kernel-made-face.js';
import { notKnown } from './lower/made-array/readable.js';

const TYPES = `"use typeshade";
interface S { n: u32 }
export interface P { x: u32; y: u32 }
class Count {
  n: u32;
  constructor(n: u32) { this.n = n; }
  add(): void { this.n += 3; }
}
`;

const WRITES: readonly (readonly [string, string])[] = [
  ['in place', 'o.n += 3;'],
  ['in an arrow function', 'const f = (): void => { o.n += 3; }; f();'],
  ['in a nested function', 'function f(): void { o.n += 3; } f();'],
  ['two calls deep', 'const f = (): void => { o.n += 3; }; const g = (): void => { f(); }; g();'],
  ['in a callback', 'const g = (h: () => void): void => { h(); }; g(() => { o.n += 3; });'],
];

const MADE: readonly (readonly [string, string, string])[] = [
  [
    'a length',
    'const out = new Array<u32>(o.n).fill(1);',
    notKnown('"new Array<u32>(o.n).fill(1)" takes its length from "o.n", which'),
  ],
  [
    'a fill value',
    'const out = new Array<u32>(n).fill(o.n);',
    notKnown('The value "new Array<u32>(n).fill(o.n)" fills its array with', true),
  ],
  [
    'the bound of a loop that pushes',
    'const out: u32[] = []; for (let i: u32 = 0; i < o.n; i++) { out.push(i); }',
    notKnown('"for (let i: u32 = 0; i < o.n; i++)" pushes onto "out", and its start or bound'),
  ],
];

const takenByBoth = (source: string): void => {
  const halves = bothHalves(source);
  expect(halves.compiler).toEqual([]);
  expect(halves.editor).toEqual(
    halves.result.diagnostics.map((d) => `typeshade ${d.code}: ${d.message}`),
  );
};

const bounded = (name: string, setup: string, bound: string, body: string): string => `
export function ${name}(n: u32): u32[] {
  ${setup}
  const out: u32[] = [];
  for (let i: u32 = 0; i < ${bound}; i++) { ${body} out.push(i); }
  return out;
}`;

const sharing = (name: string, step: string): string => `
export function ${name}(n: u32): P[] {
  let z: u32 = 0;
  const out = new Array(n).fill({ x: 1, y: 2 });
  for (let i: u32 = 0; i < n; i++) { ${step} }
  return out;
}`;

const SOURCE = `${TYPES}
let limit: u32 = 0;
function raise(): void { if (limit < 8) { limit += 1; } }
${bounded('fieldHere', 'const o: S = { n: n };', 'o.n', 'if (o.n < 8) { o.n += 1; }')}
${bounded('fieldInArrow', 'const o: S = { n: n };', 'o.n', 'const f = (): void => { if (o.n < 8) { o.n += 1; } }; f();')}
${bounded('letInArrow', 'let m: u32 = n;', 'm', 'const f = (): void => { if (m < 8) { m += 1; } }; f();')}
${bounded('moduleInFunction', 'limit = n;', 'limit', 'raise();')}
${bounded('parameterInArrow', '', 'n', 'const f = (): void => { if (n < 8) { n += 1; } }; f();')}
${bounded('readInArrow', 'const o: S = { n: n }; let z: u32 = 0;', 'o.n', 'const f = (): u32 => o.n; z += f();')}
${sharing('skipHere', 'out[i] = { x: 5, y: 6 }; i += 1;')}
${sharing('skipInArrow', 'const f = (): void => { i += 1; }; out[i] = { x: 5, y: 6 }; f();')}
${sharing('everyInArrow', 'const f = (): void => { z += 1; }; out[i] = { x: 5, y: 6 }; f();')}
`;

describe('an array a kernel function makes from a value that a call writes', () => {
  for (const [how, write] of WRITES)
    for (const [what, make, text] of MADE)
      it(`refuses ${what} that reads a field written ${how}`, () => {
        bothRefuse(
          `${TYPES}export function made(n: u32): u32[] { const o: S = { n: n }; ${write} ${make} return out; }`,
          'TS8099',
          text,
        );
      });

  it('refuses a length that reads a field a method writes', () => {
    bothRefuse(
      `${TYPES}export function made(n: u32): u32[] { const c = new Count(n); c.add(); const out = new Array<u32>(c.n).fill(1); return out; }`,
      'TS8099',
      notKnown('"new Array<u32>(c.n).fill(1)" takes its length from "c.n", which'),
    );
  });
});

describe('a loop of such a function whose bound or counter a call writes', () => {
  let program: Loaded;
  beforeAll(async () => {
    program = await load(SOURCE);
  });
  afterAll(() => {
    program.dispose();
  });

  it('gives no error in either half', () => {
    takenByBoth(SOURCE);
  });

  it.each(['fieldHere', 'fieldInArrow', 'letInArrow', 'parameterInArrow', 'moduleInFunction'])(
    'runs %s to the bound as it stands before each iteration',
    async (name) => {
      const got = (await program.call[name]!(2)) as ArrayLike<number>;
      expect(Array.from(got)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    },
  );

  it('keeps the reserved capacity where the function only reads the bound', async () => {
    expect(program.made('readInArrow').capacity).toBeDefined();
    const got = (await program.call['readInArrow']!(3)) as ArrayLike<number>;
    expect(Array.from(got)).toEqual([0, 1, 2]);
  });

  it.each(['skipHere', 'skipInArrow'])(
    'keeps the one object of the fill in the elements %s does not write',
    async (name) => {
      const got = (await program.call[name]!(4)) as ArrayLike<object>;
      expect(Array.from(got)).toEqual([
        { x: 5, y: 6 },
        { x: 1, y: 2 },
        { x: 5, y: 6 },
        { x: 1, y: 2 },
      ]);
      expect(got[1]).toBe(got[3]!);
      expect(got[0]).not.toBe(got[2]!);
    },
  );

  it('marks no write where the loop writes every element', () => {
    const faces = facesOf(SOURCE);
    const made = (name: string) => madeOf(faces.get(name)!);
    expect(made('everyInArrow')).toBeDefined();
    expect(made('everyInArrow')!.share).toBeUndefined();
    expect(made('skipInArrow')!.share).toBe('unwritten');
  });
});

const storing = (name: string, loop: string, store: string): string => `
export function ${name}(n: u32): P[] {
  const out = new Array(n).fill({ x: 1, y: 2 });
  let k: u32 = 0;
  const g = (): u32 => { k += 1; return k; };
  for (${loop}) {
    const f = (): u32 => { i += 1; return i; };
    ${store}
  }
  return out;
}`;

const wrapping = (name: string, index: string, count: string): string => `
export function ${name}(n: u32): P[] {
  const out = new Array(n).fill({ x: 1, y: 2 });
  let k: u32 = 0;
  const o: S = { n: 0 };
  const read = (): u32 => k;
  const f = wrap(() => { ${count} += 1; return ${count}; });
  for (let i: u32 = 0; i < 2; i++) { out[${index}] = { x: 5, y: f() }; }
  return out;
}`;

const EACH = 'let i: u32 = 0; i < n; i++';
const STORES = `${TYPES}
let turn: u32 = 0;
function next(): u32 { turn += 1; return turn; }
function wrap(h: () => u32): () => u32 { return () => h(); }
${wrapping('functionValueMovesLocal', 'k', 'k')}
${wrapping('functionValueMovesField', 'o.n', 'o.n')}
${wrapping('functionValueMovesReadLocal', 'read()', 'k')}
export function functionValueReadsMovedLocal(n: u32): P[] {
  const out = new Array(n).fill({ x: 1, y: 2 });
  let k: u32 = 0;
  const at = wrap(() => k);
  const inc = (): u32 => { k += 1; return k; };
  for (let i: u32 = 0; i < 2; i++) { out[at()] = { x: 5, y: inc() }; }
  return out;
}
export function functionValueReadsMovedField(n: u32): P[] {
  const out = new Array(n).fill({ x: 1, y: 2 });
  const o: S = { n: 0 };
  const at = wrap(() => o.n);
  const inc = (): u32 => { o.n += 1; return o.n; };
  for (let i: u32 = 0; i < 2; i++) { out[at()] = { x: 5, y: inc() }; }
  return out;
}
export function methodMovesIndex(n: u32): P[] {
  const xs: array<u32, 3> = [1, 1, 1];
  const out = new Array(n).fill({ x: 1, y: 2 });
  let k: u32 = 0;
  for (let i: u32 = 0; i < 1; i++) {
    out[k] = { x: xs.reduce((a: u32, x: u32): u32 => { k += x; return a + x; }, u32(0)), y: k };
  }
  return out;
}
${storing('valueMovesCounter', EACH, 'out[i] = { x: 5, y: f() };')}
${storing('valueMovesCounterBackAgain', EACH, 'out[i] = { x: 5, y: f() }; i -= 1;')}
${storing('indexMovesCounter', EACH.replace('i < n', 'i + 1 < n'), 'out[f()] = { x: 5, y: 6 };')}
${storing('valueMovesIndex', EACH, 'out[k] = { x: 5, y: g() };')}
${storing('twoStores', 'let i: u32 = 0; i + 1 < n; i++', 'out[i] = { x: 5, y: f() }; out[i] = { x: 7, y: g() };')}
export function indexReadsTheElement(n: u32): P[] {
  const out = new Array(n).fill({ x: 0, y: 2 });
  out[out[0].x] = { x: 2, y: 9 };
  return out;
}
export function valueMovesModuleVariable(n: u32): P[] {
  const out = new Array(n).fill({ x: 1, y: 2 });
  turn = 0;
  for (let i: u32 = 0; i < n; i += 2) { out[turn] = { x: 5, y: next() }; }
  return out;
}
`;
const same = { x: 1, y: 2 };
const zero = { x: 0, y: 2 };

describe('a store into a made array whose index a call moves', () => {
  let program: Loaded;
  beforeAll(async () => {
    program = await load(STORES);
  });
  afterAll(() => {
    program.dispose();
  });

  it('gives no error in either half', () => {
    takenByBoth(STORES);
  });

  it('gives no warning where the call writes another name than the index reads', () => {
    bothTake(`${TYPES}
let offset: u32 = 1;
function make(o: S): P { o.n += 1; return { x: o.n, y: 1 }; }
function plain(i: u32): P { return { x: i, y: 1 }; }
export function own(n: u32): P[] {
  const out = new Array(n).fill({ x: 1, y: 2 });
  let t: u32 = n % 2;
  t += 1;
  for (let i: u32 = 0; i < n; i += 2) { const o: S = { n: i }; out[i + t] = make(o); }
  return out;
}
export function shared(n: u32): P[] {
  const out = new Array(n).fill({ x: 1, y: 2 });
  for (let i: u32 = 0; i < n; i += 2) { out[i + offset] = plain(i); }
  return out;
}`);
  });

  it.each([
    ['valueMovesCounter', [{ x: 5, y: 1 }, same, { x: 5, y: 3 }, same]],
    ['valueMovesCounterBackAgain', [1, 2, 3, 4].map((y) => ({ x: 5, y }))],
    ['indexMovesCounter', [same, { x: 5, y: 6 }, same, { x: 5, y: 6 }]],
    ['valueMovesIndex', [1, 2, 3, 4].map((y) => ({ x: 5, y }))],
    [
      'twoStores',
      [
        { x: 5, y: 1 },
        { x: 7, y: 1 },
        { x: 5, y: 3 },
        { x: 7, y: 2 },
      ],
    ],
    ['indexReadsTheElement', [{ x: 2, y: 9 }, zero, zero, zero]],
    ['functionValueMovesLocal', [{ x: 5, y: 1 }, { x: 5, y: 2 }, same, same]],
    ['functionValueMovesField', [{ x: 5, y: 1 }, { x: 5, y: 2 }, same, same]],
    ['functionValueMovesReadLocal', [{ x: 5, y: 1 }, { x: 5, y: 2 }, same, same]],
    ['functionValueReadsMovedLocal', [{ x: 5, y: 1 }, { x: 5, y: 2 }, same, same]],
    ['functionValueReadsMovedField', [{ x: 5, y: 1 }, { x: 5, y: 2 }, same, same]],
    ['methodMovesIndex', [{ x: 3, y: 3 }, same, same, same]],
    ['valueMovesModuleVariable', [{ x: 5, y: 1 }, { x: 5, y: 2 }, same, same]],
  ] as const)('%s keeps each value, and shares the rest', async (name, want) => {
    const got = (await program.call[name]!(4)) as ArrayLike<object>;
    expect(Array.from(got)).toEqual([...want]);
    expect(madeOf(facesOf(STORES).get(name)!)!.share).toBe('unwritten');
  });
});

describe('a store after the loops into an array parameter', () => {
  it('calls the function in its index once', async () => {
    const source = `"use typeshade";
export function store(out: array<u32>, n: u32): void {
  let m: u32 = n;
  const f = (): u32 => { m += 1; return m; };
  out[f()] = 5;
  out[0] = m;
}`;
    takenByBoth(source);
    const program = await load(source);
    const out = new Uint32Array([1, 1, 1, 1]);
    await program.call['store']!(out, 0);
    program.dispose();
    expect([...out]).toEqual([1, 5, 1, 1]);
  });
});

describe('a store whose index the only function value of the module reads', () => {
  it('keeps its value where the stored value moves that index', async () => {
    const source = `"use typeshade";
export interface P { x: u32; y: u32 }
function wrap(h: () => u32): () => u32 { return () => h(); }
export function made(n: u32): P[] {
  const out = new Array(n).fill({ x: 1, y: 2 });
  let k: u32 = 0;
  const at = wrap(() => k);
  const inc = (): u32 => { k += 1; return k; };
  out[at()] = { x: 5, y: inc() };
  return out;
}`;
    takenByBoth(source);
    const program = await load(source);
    const made = await program.call['made']!(3);
    program.dispose();
    const same = { x: 1, y: 2 };
    expect(made).toEqual([{ x: 5, y: 1 }, same, same]);
  });
});
