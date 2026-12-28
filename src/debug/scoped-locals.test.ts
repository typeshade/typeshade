// Verifies: Rule 3.2
import { describe, expect, it } from 'bun:test';
import { describeStop } from '../mcp/run/report.js';
import { bothTake } from '../testing/both-halves.js';
import { startDebugSession } from './session.js';
import { at, NOT_YET, start, stops, UNKNOWN } from '../testing/debug-stops.js';

describe('a pause names the binding in scope at its statement (Rule 3.2, #2223)', () => {
  it('1: a block', () => {
    const got = stops(
      `export function f(a: f32): f32 {
  let x = a + 1.;
  {
    let x = a * 10.;
    a = a + x; // A
  }
  return a + x; // B
}`,
      { watch: ['x', 'x + 1.', 'x_1'] },
    );
    expect(at(got)).toEqual([
      ['A', { a: 2, x: 20 }, { x: 20, 'x + 1.': 21, x_1: UNKNOWN('x_1') }],
      ['B', { a: 22, x: 3 }, { x: 3, 'x + 1.': 4, x_1: UNKNOWN('x_1') }],
    ]);
  });

  it('2: a for body, with its counter', () => {
    const got = stops(`export function f(a: f32): f32 {
  let x = a + 1.;
  for (let i: u32 = 0; i < 2; i++) {
    let x = a * 10.;
    a = a + x; // A
  }
  return a + x; // B
}`);
    expect(at(got)).toEqual([
      ['A', { a: 2, x: 20, i: 0 }, { x: 20 }],
      ['A', { a: 22, x: 220, i: 1 }, { x: 220 }],
      ['B', { a: 242, x: 3 }, { x: 3 }],
    ]);
  });

  it('3: an inner name written first', () => {
    const got = stops(`export function f(a: f32): f32 {
  if (a > 0.) {
    let x = a * 10.;
    a = a + x; // A
  }
  let x = a + 1.;
  return a + x; // B
}`);
    expect(at(got)).toEqual([
      ['A', { a: 2, x: 20 }, { x: 20 }],
      ['B', { a: 22, x: 23 }, { x: 23 }],
    ]);
  });

  it('4: before the inner declaration, of another type', () => {
    const got = stops(
      `export function f(a: f32): f32 {
  let x = a + 1.;
  if (a > 0.) {
    a = a + x; // P
    let x = vec2(a, a);
    a = a + x.y; // A
  }
  return a + x; // B
}`,
      { usedEarly: true },
    );
    expect(at(got)).toEqual([
      ['P', { a: 2 }, { x: NOT_YET('f', 'x') }],
      ['A', { a: 5, x: [5, 5] }, { x: [5, 5] }],
      ['B', { a: 10, x: 3 }, { x: 3 }],
    ]);
  });

  it('5: an authored x_1 before the shadow', () => {
    const got = stops(
      `export function f(a: f32): f32 {
  let x = a + 1.;
  let x_1 = 100.;
  {
    let x = a * 10.;
    a = a + x + x_1; // A
  }
  return a + x + x_1; // B
}`,
      { watch: ['x', 'x_1', 'x_2'] },
    );
    expect(at(got)).toEqual([
      ['A', { a: 2, x_1: 100, x: 20 }, { x: 20, x_1: 100, x_2: UNKNOWN('x_2') }],
      ['B', { a: 122, x: 3, x_1: 100 }, { x: 3, x_1: 100, x_2: UNKNOWN('x_2') }],
    ]);
  });

  it('5b: an authored x_1 inside the shadowing block', () => {
    const got = stops(
      `export function f(a: f32): f32 {
  let x = a + 1.;
  {
    let x = a * 10.;
    let x_1 = 100.;
    a = a + x + x_1; // A
  }
  return a + x; // B
}`,
      { watch: ['x', 'x_1'] },
    );
    expect(at(got)).toEqual([
      ['A', { a: 2, x: 20, x_1: 100 }, { x: 20, x_1: 100 }],
      ['B', { a: 122, x: 3 }, { x: 3, x_1: UNKNOWN('x_1') }],
    ]);
  });

  it('6: an arrow parameter', () => {
    const got = stops(`export function f(a: f32): f32 {
  let x = a + 1.;
  const g = (x: f32): f32 => {
    return x * 2.; // A
  };
  return g(a * 10.) + x; // B
}`);
    expect(got.map((s) => [s.mark, s.frames, s.watch])).toEqual([
      ['B', [{ a: 2, x: 3 }], { x: 3 }],
      ['A', [{ x: 20 }, { a: 2, x: 3 }], { x: 20 }],
    ]);
  });

  it('7: a local of an arrow', () => {
    const got = stops(`export function f(a: f32): f32 {
  let x = a + 1.;
  const g = (v: f32): f32 => {
    let x = v * 2.;
    return x; // A
  };
  return g(a * 10.) + x; // B
}`);
    expect(got.map((s) => [s.mark, s.frames, s.watch])).toEqual([
      ['B', [{ a: 2, x: 3 }], { x: 3 }],
      [
        'A',
        [
          { v: 20, x: 40 },
          { a: 2, x: 3 },
        ],
        { x: 40 },
      ],
    ]);
  });

  it.each([
    ['8: a parameter', '', 2],
    ['8b: an assigned parameter', '\n  x = x + 1.;', 3],
  ])('%s under a block local', (_, assign, outer) => {
    const got = stops(`export function f(x: f32): f32 {${assign}
  let a = 0.;
  {
    let x = 50.;
    a = x; // A
  }
  return a + x; // B
}`);
    expect(at(got)).toEqual([
      ['A', { a: 0, x: 50 }, { x: 50 }],
      ['B', { x: outer, a: 50 }, { x: outer }],
    ]);
  });

  it('9: a local over a module const', () => {
    const got = stops(
      `const x: f32 = 7.;
export function f(a: f32): f32 {
  let b = a + x; // P
  let x = a * 10.;
  return b + x; // B
}`,
      { usedEarly: true },
    );
    expect(at(got)).toEqual([
      ['P', { a: 2 }, { x: NOT_YET('f', 'x') }],
      ['B', { a: 2, b: 9, x: 20 }, { x: 20 }],
    ]);
  });

  it('10: a local over a supplied uniform', () => {
    const got = stops(
      `declare const x: uniform<f32>;
export function f(a: f32): f32 {
  let x = a * 10.; // P
  return x; // B
}`,
      { session: { bindings: { x: 9 } } },
    );
    expect(at(got)).toEqual([
      ['P', { a: 2 }, { x: NOT_YET('f', 'x') }],
      ['B', { a: 2, x: 20 }, { x: 20 }],
    ]);
  });

  it('keeps the uniform where no local of its name is in scope', () => {
    const got = stops(
      `declare const x: uniform<f32>;
export function f(a: f32): f32 {
  if (a > 0.) {
    let x = a * 10.;
    a = x; // A
  }
  return a; // B
}`,
      { session: { bindings: { x: 9 } } },
    );
    expect(at(got)).toEqual([
      ['A', { a: 2, x: 20 }, { x: 20 }],
      ['B', { a: 20 }, { x: 9 }],
    ]);
  });

  it('a captured shadow in the arrow, and an uncaptured one over a uniform', () => {
    const got = stops(
      `declare const y: uniform<f32>;
export function f(a: f32): f32 {
  let x = a + 1.;
  let y = 4.;
  {
    let x = a * 10.;
    const g = (v: f32): f32 => {
      return v + x; // A
    };
    a = g(1.);
  }
  return a + x + y; // B
}`,
      { watch: ['x', 'y'], session: { bindings: { y: 9 } } },
    );
    expect(got.map((s) => [s.mark, s.frames, s.watch])).toEqual([
      [
        'A',
        [
          { x: 20, v: 1 },
          { a: 2, y: 4, x: 20 },
        ],
        { x: 20, y: UNKNOWN('y') },
      ],
      ['B', [{ a: 21, x: 3, y: 4 }], { x: 3, y: 4 }],
    ]);
  });

  it('a second name of an object that shadows a local', () => {
    const got = stops(
      `export class S { v: f32; constructor(v: f32) { this.v = v; } }
export function f(a: f32): f32 {
  let q = 1.;
  let p = new S(a);
  {
    const q = p;
    q.v = 5.;
    a = q.v; // A
  }
  return a + p.v + q; // B
}`,
      { watch: ['q'] },
    );
    expect(at(got)).toEqual([
      ['A', { a: 2, q: { v: 5 }, p: { v: 5 } }, { q: { v: 5 } }],
      ['B', { a: 5, q: 1, p: { v: 5 } }, { q: 1 }],
    ]);
  });

  it('x += at f32 reads the binding of its own block', () => {
    const got = stops(`export function f(a: f32): f32 {
  let x = 16777216.;
  {
    let x = a;
    x += 1.;
    a = x; // A
  }
  x += 1.;
  return x + a; // B
}`);
    expect(got.map((s) => s.watch)).toEqual([{ x: 3 }, { x: 16777216 }]);
  });

  it('marks the stand-in under the name of the binding that holds it', () => {
    const { session } = start(
      `export function f(a: f32): f32 {
  let x = a;
  {
    let x = dpdx(a);
    a = x; // A
  }
  return a + x; // B
}`,
      { session: { gpuStubs: true } },
    );
    expect([...session.pause!.frames[0]!.stubbedLocals]).toEqual(['x']);
    session.continue();
    expect([...session.pause!.frames[0]!.stubbedLocals]).toEqual(['a']);
  });

  it('describes a stop by the authored names', () => {
    const { session } = start(`export function f(a: f32): f32 {
  let x = a + 1.;
  {
    let x = a * 10.;
    a = a + x; // A
  }
  return a + x;
}`);
    expect(describeStop(session.pause!, (v) => JSON.stringify(v))).toBe(
      'line 6, in f: a = 2, x = 20',
    );
  });

  it('a linked program resolves in the imported file', () => {
    const util = `"use typeshade";
export function half(x: f32): f32 {
  let h = x;
  {
    let h = x * 0.5;
    return h; // A
  }
}`;
    const readDocument = (f: string) => (f === 'lib/util.ts' ? util : undefined);
    const source = `"use typeshade";
import { half } from "../lib/util";
export function f(a: f32): f32 {
  return half(a);
}`;
    const halves = bothTake(source, { fileName: 'app/main.ts', compile: { readDocument } });
    const s = startDebugSession(halves.result.module, 'f', [2], {
      breakpoints: [{ file: 'lib/util.ts', line: 5 }],
      stopOnEntry: false,
    });
    expect(Object.fromEntries(s.pause!.frames[0]!.locals)).toEqual({ x: 2, h: 1 });
    expect(s.evaluate('h').value).toBe(1);
  });
});
