import { describe, expect, it } from 'bun:test';
import { compileTsSource } from './source-file.js';
import { compile } from './compile.js';

const TWINS = `
  class P {
    a: f32
    b: f32
  }
  class Q {
    a: f32
    b: f32
  }
`;

function wgslOf(source: string): string {
  const r = compileTsSource(`"use typeshade";\n${source}`);
  expect(r.diagnostics).toEqual([]);
  return r.wgsl!;
}

function diagnose(source: string): string {
  const r = compileTsSource(`"use typeshade";\n${source}`);
  expect(r.diagnostics.length).toBeGreaterThan(0);
  return r.diagnostics[0]!.message;
}

describe('the three positions that declare a type', () => {
  it('1. a return type names the struct, even against a twin', () => {
    expect(wgslOf(`${TWINS}\nexport function f(): P {\n  return { a: 1., b: 2. };\n}`)).toContain(
      'return P(1.0, 2.0);',
    );
    expect(wgslOf(`${TWINS}\nexport function f(): Q {\n  return { a: 1., b: 2. };\n}`)).toContain(
      'return Q(1.0, 2.0);',
    );
  });

  it('2. a let/const annotation names it', () => {
    const w = wgslOf(`
      ${TWINS}
      export function f(): Q {
        const o: Q = { a: 1., b: 2. };
        return o;
      }
    `);
    expect(w).toContain('return Q(1.0, 2.0);');
  });

  it('3. a parameter type names it', () => {
    const w = wgslOf(`
      ${TWINS}
      export function g(p: Q): f32 {
        return p.a;
      }
      export function f(): f32 {
        return g({ a: 1., b: 2. });
      }
    `);
    expect(w).toContain('return g(Q(1.0, 2.0));');
  });

  it('reaches through parentheses, and into a nested literal', () => {
    expect(wgslOf(`${TWINS}\nexport function f(): P {\n  return ({ a: 1., b: 2. });\n}`)).toContain(
      'return P(1.0, 2.0);',
    );
    const w = wgslOf(`
      class Inner {
        x: f32
      }
      class Outer {
        i: Inner
      }
      export function f(): Outer {
        const o: Outer = { i: { x: 1. } };
        return o;
      }
    `);
    expect(w).toContain('Outer(Inner(1.0))');
  });

  it('carries the context INTO a nested literal, where twins make it the only answer', () => {
    const w = wgslOf(`
      class Inner {
        x: f32
      }
      class InnerTwin {
        x: f32
      }
      class Outer {
        i: Inner
      }
      export function f(): Outer {
        return { i: { x: 1. } };
      }
    `);
    expect(w).toContain('return Outer(Inner(1.0));');
  });
});

describe('name matching is still the fallback', () => {
  it('resolves a literal in a position that declares nothing', () => {
    const w = wgslOf(`
      class P {
        a: f32
        b: f32
      }
      export function f(): P {
        const o = { a: 1., b: 2. };
        return o;
      }
    `);
    expect(w).toContain('return P(1.0, 2.0);');
  });

  it('still refuses what it cannot resolve without a context', () => {
    expect(
      diagnose(`
        ${TWINS}
        export function f(): P {
          const o = { a: 1., b: 2. };
          return o;
        }
      `),
    ).toBe('Object literal { a, b } does not match a known struct.');
    expect(
      diagnose(`
        class P {
          a: f32
          b: f32
        }
        export function f(): P {
          const o = { a: 1., b: 2., c: 3. };
          return o;
        }
      `),
    ).toBe('Object literal { a, b, c } does not match a known struct.');
  });
});

describe('with a declared struct, the field diagnostics name it', () => {
  it('reports a missing field against the struct the position declared', () => {
    expect(
      diagnose(
        'class P {\n  a: f32\n  b: f32\n}\nexport function f(): P {\n  return { a: 1. };\n}',
      ),
    ).toBe('Missing field "b" for struct P.');
  });

  it('reports a field the struct does not have', () => {
    expect(
      diagnose(
        'class P {\n  a: f32\n  b: f32\n}\nexport function f(): P {\n  return { a: 1., c: 2. };\n}',
      ),
    ).toBe('Struct P has no field "c".');
  });

  it('still reports a field whose type does not fit', () => {
    expect(
      diagnose(
        'class P {\n  a: f32\n  b: f32\n}\nexport function f(i: i32): P {\n  return { a: i, b: 2. };\n}',
      ),
    ).toContain('field P.a');
  });

  it('ignores a contextual type that is not a struct, leaving the position to report it', () => {
    const r = compileTsSource(`
      "use typeshade";
      class P {
        a: f32;
      }
      export function f(): f32 {
        const o: f32 = { a: 1. };
        return o;
      }
    `);
    expect(r.diagnostics.length).toBeGreaterThan(0);
    expect(r.diagnostics[0]!.message).toContain('let/const o');
  });

  it('but the declaration only gets to report it when the fallback resolves first', () => {
    const r = compileTsSource(
      `"use typeshade";${TWINS}export function f(): f32 {\n  const o: f32 = { a: 1., b: 2. };\n  return o;\n}`,
    );
    expect(r.diagnostics.map((d) => d.message)).toEqual([
      'Object literal { a, b } does not match a known struct.',
    ]);
  });
});

describe('the CPU oracle agrees', () => {
  it('builds and reads the struct the declaration named', () => {
    const c = compile(`
      "use typeshade";
      ${TWINS}
      export function mk(): Q {
        return { a: 3., b: 4. };
      }
      export function sum(): f32 {
        const o: P = { a: 1., b: 2. };
        return o.a + o.b;
      }
    `);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.eval('mk', [])).toEqual({ a: 3, b: 4 });
    expect(c.eval('sum', [])).toBe(3);
  });
});

describe('what this item does NOT change', () => {
  it('still takes the last of a repeated field, in every position', () => {
    const P = 'class P {\n  a: f32\n  b: f32\n}\n';
    expect(
      wgslOf(
        `${P}function first(o: P): f32 {\n  return o.a;\n}\nexport function f(): f32 {\n  const o = { a: 1., a: 2., b: 3. };\n  return first(o);\n}`,
      ),
    ).toContain('var o: P = P(2.0, 3.0);');
    expect(wgslOf(`${P}export function f(): P {\n  return { a: 1., a: 2., b: 3. };\n}`)).toContain(
      'return P(2.0, 3.0);',
    );
  });

  it('names the struct when a declared position gets a field it does not have', () => {
    const r = compileTsSource(`
      "use typeshade";
      class P {
        a: f32;
        b: f32;
      }
      export function f(): P {
        return { c: 1., d: 2. };
      }
    `);
    expect(r.diagnostics.length).toBeGreaterThan(0);
    expect(r.diagnostics[0]!.message).toBe('Struct P has no field "c".');
  });

  it('leaves the positions that declare nothing to name matching', () => {
    const r = compileTsSource(
      `"use typeshade";${TWINS}export function f(): f32 {\n  return ({ a: 1., b: 2. }).a;\n}`,
    );
    expect(r.diagnostics.map((d) => d.message)).toContain(
      'Object literal { a, b } does not match a known struct.',
    );
  });
});

describe('a position that declares a type through something else', () => {
  it('an assignment target carries the type its declaration gave it', () => {
    const w = wgslOf(
      `${TWINS}export function f(): P {\n  let o: P = { a: 1., b: 2. };\n  o = { a: 3., b: 4. };\n  return o;\n}`,
    );
    expect(w).toContain('return P(3.0, 4.0);');
    const wq = wgslOf(
      `${TWINS}export function f(): Q {\n  let o: Q = { a: 1., b: 2. };\n  o = { a: 3., b: 4. };\n  return o;\n}`,
    );
    expect(wq).toContain('return Q(3.0, 4.0);');
  });

  it("both arms of a ternary sit in the ternary's own position", () => {
    const w = wgslOf(
      `${TWINS}export function f(c: bool): Q {\n  return c ? { a: 1., b: 2. } : { a: 3., b: 4. };\n}`,
    );
    expect(w).toContain('    _sel0 = Q(1.0, 2.0);');
    expect(w).toContain('    _sel0 = Q(3.0, 4.0);');
  });

  it('an array constructor names its element type in its own type argument', () => {
    const w = wgslOf(
      `${TWINS}export function f(n: u32): f32 {\n  const xs = array<Q, 2>({ a: 1., b: 2. }, { a: 3., b: 4. });\n  return xs[n].a;\n}`,
    );
    expect(w).toContain('array<Q, 2>(Q(1.0, 2.0), Q(3.0, 4.0))');
  });
});
