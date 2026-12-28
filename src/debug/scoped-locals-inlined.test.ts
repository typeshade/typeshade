// Verifies: Rule 3.2
import { describe, expect, it } from 'bun:test';
import { NOT_YET, stops, UNKNOWN, type Stop } from '../testing/debug-stops.js';

const run = (watch: string[], args: number[][] = [[3], [10]]) => ({
  entry: 'k',
  args,
  watch,
  halves: { allowedWarnings: ['This loop runs on the CPU'] },
});

const written = (all: Stop[]) =>
  all.map((s) => [
    s.mark,
    Object.fromEntries(
      Object.entries(s.frames[0]!).filter(([n]) => !n.startsWith('_') && n !== 'a' && n !== 'out'),
    ),
    s.watch,
  ]);

describe('a callback written into a loop sees what its own text sees (Rule 3.2)', () => {
  it('a kernel-level callback used directly and inside another callback', () => {
    const got = stops(
      `export function k(a: array<f32>, out: array<f32>): void {
  const g = (u: f32, j: i32): void => {
    const t = u * 2.; // P
    out[j] += t; // A
  };
  a.forEach(g);
  a.forEach((v, i) => {
    out.forEach(g);
  });
}`,
      run(['t', 'u']),
    );
    expect(written(got)).toEqual([
      ['P', { u: 3, j: 0 }, { t: NOT_YET('k', 't'), u: 3 }],
      ['A', { u: 3, j: 0, t: 6 }, { t: 6, u: 3 }],
      ['P', { u: 16, j: 0 }, { t: NOT_YET('k', 't'), u: 16 }],
      ['A', { u: 16, j: 0, t: 32 }, { t: 32, u: 16 }],
    ]);
  });

  it('a callback does not see the locals of the callback that runs it', () => {
    const got = stops(
      `export function k(a: array<f32>, out: array<f32>): void {
  let t = 100.;
  const h = (u: f32, j: i32): void => {
    const w = u + t;
    out[j] += w; // H
  };
  const g = (v: f32, i: i32): void => {
    let t = v + 1.;
    a.forEach(h);
    out[i] += t; // G
  };
  a.forEach(g);
}`,
      run(['t', 'u', 'v', 'w']),
    );
    expect(written(got)).toEqual([
      ['H', { t: 100, u: 3, j: 0, w: 103 }, { t: 100, u: 3, v: UNKNOWN('v'), w: 103 }],
      ['G', { v: 3, i: 0, t: 4 }, { t: 4, u: UNKNOWN('u'), v: 3, w: UNKNOWN('w') }],
    ]);
  });

  it('a callback declared inside a callback, the outer one run twice', () => {
    const got = stops(
      `export function k(a: array<f32>, out: array<f32>): void {
  const g = (v: f32, i: i32): void => {
    let t = v + 1.;
    const h = (u: f32, j: i32): void => {
      const t = u * 2. + v;
      out[j] += t; // H
    };
    a.forEach(h);
    out[i] += t; // G
  };
  a.forEach(g);
  a.forEach(g);
}`,
      run(['t', 'u', 'v']),
    );
    const inner = { t: 9, u: 3, v: 3 };
    const outer = { t: 4, u: UNKNOWN('u'), v: 3 };
    expect(got.map((s) => [s.mark, s.watch])).toEqual([
      ['H', inner],
      ['G', outer],
      ['H', inner],
      ['G', outer],
    ]);
  });

  it('a result local that a nested callback captures', () => {
    const got = stops(
      `export function k(a: array<f32>, out: array<f32>): void {
  const g = (acc: f32, v: f32): f32 => {
    let r = acc + v;
    const h = (u: f32): void => {
      out[0] += u + r; // H
    };
    a.forEach(h);
    return r;
  };
  const s = a.reduce(g, 0.);
  out[0] += s; // S
}`,
      run(['r', 'acc', 'u', 's']),
    );
    const after = {
      r: UNKNOWN('r'),
      acc: UNKNOWN('acc'),
      u: UNKNOWN('u'),
      s: 3,
    };
    expect(got.map((s) => [s.mark, s.watch])).toEqual([
      ['H', { r: 3, acc: 0, u: 3, s: NOT_YET('k', 's') }],
      ['S', after],
      ['S', after],
    ]);
  });

  it('a captured local declared after the callback, over a uniform of its name', () => {
    const got = stops(
      `declare const x: uniform<f32>;
export function k(a: array<f32>, out: array<f32>): void {
  const g = (u: f32, j: i32): void => {
    const t = u * x; // P
    out[j] += t; // A
  };
  const x = 3.;
  a.forEach(g);
}`,
      { ...run(['x', 't']), session: { bindings: { x: 9 } } },
    );
    expect(written(got)).toEqual([
      ['P', { x: 3, u: 3, j: 0 }, { x: 3, t: NOT_YET('k', 't') }],
      ['A', { x: 3, u: 3, j: 0, t: 9 }, { x: 3, t: 9 }],
    ]);
  });

  it('a function of the module sees no local of the kernel', () => {
    const got = stops(
      `function g(u: f32, w: f32): f32 {
  const t = u + w; // G
  return t;
}
export function k(a: array<f32>, out: array<f32>): void {
  const t = 5.;
  const s = a.reduce(g, 0.);
  out[0] = s + t; // S
}`,
      run(['t', 'u', 's']),
    );
    const after = { t: 5, u: UNKNOWN('u'), s: 3 };
    expect(got.map((s) => [s.mark, s.watch])).toEqual([
      ['G', { t: NOT_YET('k', 't'), u: 0, s: UNKNOWN('s') }],
      ['S', after],
      ['S', after],
    ]);
  });

  it('a compound assignment keeps the callback scope at f32', () => {
    const got = stops(
      `export function k(a: array<f32>, out: array<f32>): void {
  let t = 100.;
  const g = (u: f32, j: i32): void => {
    let t = u;
    t += 1.; // A
    out[j] += t; // B
  };
  a.forEach(g);
}`,
      { ...run(['t']), session: { precision: 'f32' } },
    );
    expect(got.map((s) => [s.mark, s.watch])).toEqual([
      ['A', { t: 3 }],
      ['B', { t: 4 }],
    ]);
  });
});

describe('a name a callback does not capture still hides a uniform (Rule 3.2)', () => {
  const uniform = 'declare const y: uniform<f32>;\n';
  const session = { bindings: { y: 11 } };
  const halves = {
    allowedWarnings: ['This function runs on the CPU', 'This loop runs on the CPU'],
  };
  const seen = (got: Stop[]) => got.map((s) => [s.mark, 'y' in s.frames[0]!, s.watch['y']]);
  const hidden = [
    ['W', false, UNKNOWN('y')],
    ['S', false, UNKNOWN('y')],
  ];
  const callbacks = `    const g = (v: f32, i: i32): void => {
      const w = v + 1.; // W
      out[i] += w; // S
    };
    const m = (): void => { a.forEach(g); };
    m();
`;
  const kernel = (body: string) =>
    stops(`${uniform}export function k(a: array<f32>, out: array<f32>): void {\n${body}}`, {
      entry: 'k',
      args: [[1], [0]],
      watch: ['y'],
      session,
      halves,
    });
  const plain = (head: string, parameters: string, local: string, args: number[]) =>
    stops(
      `${head}export function k(${parameters}): f32 {
  const xs: array<f32, 2> = [1., 2.];
${local}  let s = 0.;
  const g = (v: f32): void => {
    const w = v + 1.; // W
    s += w; // S
  };
  const m = (): void => { g(2.); };
  m();
  return s + y;
}`,
      {
        entry: 'k',
        args,
        watch: ['y'],
        session: head === uniform ? session : {},
      },
    );

  it('a kernel local, in a callback that another local function runs', () => {
    expect(seen(kernel(`  const y = 85.;\n${callbacks}  out[0] += y;\n`))).toEqual(hidden);
  });

  it('a loop header name, around that callback', () => {
    expect(seen(kernel(`  for (const y of a) {\n${callbacks}    out[0] += y;\n  }\n`))).toEqual(
      hidden,
    );
  });

  it('a local, a parameter and a module const of a plain function', () => {
    expect(seen(plain(uniform, 'a: f32', '  const y = 85.;\n', [1]))).toEqual(hidden);
    expect(seen(plain(uniform, 'y: f32', '', [85]))).toEqual(hidden);
    expect(seen(plain('const y: f32 = 85.;\n', 'a: f32', '', [1]))).toEqual(hidden);
  });
});
