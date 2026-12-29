import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../core/passes/opt/optimize.js';
import { emitModule } from '../../core/backends/wgsl.js';
import { emitGlslModule } from '../../core/backends/glsl.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

type Conversion = 'u32' | 'i32';
type Row = readonly [body: string, value: number, before?: string];

const program = (result: Conversion, body: string, before = ''): string =>
  `"use typeshade";\n${before}\nexport function t(f: f32, ii: i32): ${result} {\n  ${body}\n}\n`;

const taken = (source: string) => bothTake(source).result.module;

const valuesOf = (source: string): unknown[] => {
  const module = taken(source);
  return LEVELS.map((level) => {
    const cpu = compileModule(optimizeAt(module, level), { precision: 'f32' });
    return (cpu.fns['t'] as (...a: readonly unknown[]) => unknown)(1.5, -3);
  });
};

const hold = (result: Conversion, list: readonly Row[]): void => {
  for (const [body, value, before] of list) {
    expect(valuesOf(program(result, body, before)), `${before ?? ''} ${body}`).toEqual(
      LEVELS.map(() => value),
    );
  }
};

const K = 'let k = 5; k -= 8; ';
const MINUS_3 = 4294967293;

describe('a copy of a compiler-chosen f32 wraps as the binding it copies (issue 1510)', () => {
  it('a let, a const, a chain and a changed copy', () => {
    hold('u32', [
      [`${K}let j = k; return u32(j);`, MINUS_3],
      [`${K}const j = k; return u32(j);`, MINUS_3],
      [`${K}let j = k; let m = j; const n = m; return u32(n);`, MINUS_3],
      [`${K}let j = k; j -= 1; return u32(j);`, MINUS_3 - 1],
      [`${K}let j = k; k -= 1; return u32(j);`, MINUS_3],
      ['let k = 5; let j = k; k -= 8; return u32(j);', 5],
      [`${K}let j = k; return u32(j * 2);`, 4294967290],
      [`${K}let j = -k; return u32(-j);`, MINUS_3],
      ['let k = 5; k *= 1000000000; k *= 5; let j = k; return u32(j);', 3525163008],
    ]);
    hold('i32', [
      [`${K}let j = k; return i32(j);`, -3],
      ['let k = 5; k *= 1000000000; k *= 5; let j = k; return i32(j);', -769804288],
    ]);
  });

  it('a value in range keeps its value', () => {
    hold('u32', [
      ['let k = 5; k += 3; let j = k; return u32(j);', 8],
      ['let k = 5; k /= 2; let j = k; return u32(j);', 2],
      ['let [a, b] = [5, 6]; return u32(a) + u32(b);', 11],
    ]);
  });

  it('a value computed from chosen values and written numbers', () => {
    hold('u32', [
      [`${K}let j = k * 2.5; return u32(j);`, 4294967289],
      [`${K}let j = Math.floor(k); return u32(j);`, MINUS_3],
      [`${K}let j = min(k, 3); return u32(j);`, MINUS_3],
      [`${K}return u32(max(k, -9));`, MINUS_3],
      ['let j = 5 % 3; j -= 8; return u32(j);', 4294967290],
      ['let j = Math.floor(5); j -= 8; return u32(j);', MINUS_3],
    ]);
  });

  it('a conditional whose arms are chosen values or written numbers', () => {
    hold('u32', [
      [`${K}return u32(f > 1.0 ? k : 1);`, MINUS_3],
      [`${K}return u32(select(k, 1, f > 9.0));`, MINUS_3],
      [`${K}let j = f > 1.0 ? k : k * 2; return u32(j);`, MINUS_3],
      [`${K}let o = f > 1.0 ? k : null; return o === null ? 1 : u32(o);`, MINUS_3],
      [`${K}let r = u32(0); if (f > 1.0) { let j = k; r = u32(j); } return r;`, MINUS_3],
    ]);
  });
});

describe('a destructured name of a compiler-chosen f32 wraps (issue 1510)', () => {
  it('an array pattern', () => {
    hold('u32', [
      ['let [a, b] = [5, 6]; a -= 8; return u32(a);', MINUS_3],
      ['let [a, b] = [5, 6]; return u32(b - 8);', 4294967294],
      ['let [a, b] = [5, 6]; return u32(a - 8);', MINUS_3],
      ['let [a, b] = [5, 6]; a *= 1000000000; a *= 5; return u32(a);', 3525163008],
      ['const [a, b] = [5, 6]; return u32(a - 8);', MINUS_3],
      ['let [, b] = [5, 6]; b -= 8; return u32(b);', 4294967294],
      [`${K}let [a, b] = [k, 6]; return u32(a);`, MINUS_3],
      ['let xs = [5, 6]; xs[0] -= 8; let [a, b] = xs; return u32(a);', MINUS_3],
      ['let [a] = [K]; a -= 8; return u32(a);', MINUS_3, 'const K = 5;'],
      ['let [a] = K; a -= 8; return u32(a);', MINUS_3, 'const K = [5, 6];'],
    ]);
    hold('i32', [['let [a, b] = [5, 6]; a -= 8; return i32(a);', -3]]);
  });

  it('an object pattern over a field whose type the compiler chose', () => {
    hold('u32', [
      ['let c = new C(); c.a -= 8; let { a } = c; return u32(a);', MINUS_3, 'class C { a = 5; }'],
      [
        'let c = new C(); c.a -= 8; let { a: x } = c; return u32(x);',
        MINUS_3,
        'class C { a = 5; }',
      ],
    ]);
  });
});

describe('the other places a chosen f32 is read from (issue 1510)', () => {
  it('an element of a local list', () => {
    hold('u32', [
      ['let xs = [5, 6]; xs[0] -= 8; let a = xs[0]; return u32(a);', MINUS_3],
      [`${K}const xs = [k, k]; return u32(xs[1]);`, MINUS_3],
      [`${K}const xs = [k, k]; const ys = xs; let a = ys[ii + 3]; return u32(a);`, MINUS_3],
      [
        `${K}const xs = [k, k]; let r = u32(0); for (const x of xs) { r = u32(x); } return r;`,
        MINUS_3,
      ],
    ]);
  });

  it('a module variable, a field, a static field and a result', () => {
    hold('u32', [
      ['m -= 8; let j = m; return u32(j);', MINUS_3, 'let m = 5;'],
      ['let c = new C(); c.a -= 8; let j = c.a; return u32(j);', MINUS_3, 'class C { a = 5; }'],
      ['C.a -= 8; let j = C.a; return u32(j);', MINUS_3, 'class C { static a = 5; }'],
      ['return u32(g());', MINUS_3, `function g() { ${K}let j = k; return j; }`],
      ['let j = g(); return u32(j);', MINUS_3, `function g() { ${K}return k; }`],
    ]);
  });

  it('a closure over the copy, and a counter that starts from it', () => {
    hold('u32', [
      [`${K}let j = k; const h = () => u32(j); return h();`, MINUS_3],
      [`${K}let j = k; const h = () => { j -= 1; }; h(); return u32(j);`, MINUS_3 - 1],
      [`${K}let j = k; const h = () => j; return u32(h());`, MINUS_3],
      [`${K}let j = k; for (let n = j; n < 0; n++) { return u32(n); } return 7;`, MINUS_3],
    ]);
  });
});

describe('a type that names no GPU type decides nothing (issue 1510)', () => {
  it('number, on a name, a list, a pattern and a result', () => {
    hold('u32', [
      [`${K}let j: number = k; return u32(j);`, MINUS_3],
      ['let xs: [number, number] = [5, 6]; xs[0] -= 8; return u32(xs[0]);', MINUS_3],
      ['let [a, b]: [number, number] = [5, 6]; a -= 8; return u32(a);', MINUS_3],
      ['let j: N = 5; j -= 8; return u32(j);', MINUS_3, 'type N = number;'],
      ['let j: N = 5; j -= 8; return u32(j);', 0, 'type N = f32;'],
      [`${K}let j: f32 = k; return u32(j);`, MINUS_3, 'type f32 = number;'],
      [
        'return g(f);',
        0,
        'type N = number; function g<N extends f32>(a: N): u32 { let j: N = 5 as N; j = (a - 9.0) as N; return u32(j); }',
      ],
      ['let j: number | null = 5; j = -3; return u32(j ?? 1);', MINUS_3],
      ['let j: f32 | null = 5; j = -3; return u32(j ?? 1);', 0],
      ['let xs: [a: number, b: number] = [5, 6]; xs[0] -= 8; return u32(xs[0]);', MINUS_3],
      ['const h = (): number => -3; return u32(h());', MINUS_3],
      ['const h = (): f32 => -3; return u32(h());', 0],
      ['return u32(g());', MINUS_3, `function g(): number { ${K}let j = k; return j; }`],
    ]);
  });
});

describe('an object literal that holds a chosen f32 (issue 1510)', () => {
  it('a captured name and a field', () => {
    hold('u32', [
      [`${K}const o = { m() { return u32(k); } }; return o.m();`, MINUS_3],
      [`${K}let j = k; const o = { m() { return u32(j); } }; j -= 1; return o.m();`, MINUS_3 - 1],
      [`${K}const o = { a: k, m() { return u32(this.a); } }; return o.m();`, MINUS_3],
      [`${K}const o = { a: k, m() { return 1; } }; let { a } = o; return u32(a);`, MINUS_3],
      ['const o = { a: f, m() { return 1; } }; return u32(o.a - 8.0);', 0],
    ]);
  });
});

describe('an author f32 stored after the declaration (issue 1510, Amendment A10)', () => {
  it('does not change the origin of a copy, and an initializer that reads it is the author', () => {
    hold('u32', [
      [`${K}k += f; let j = k; return u32(j);`, 4294967295],
      [`${K}let j = k; j += f; return u32(j);`, 4294967295],
      [`${K}let j = k; if (f > 1.0) { j = f - 10.0; } return u32(j);`, 4294967288],
      [`${K}let j = f - 10.0; j = k; return u32(j);`, 0],
    ]);
  });
});

describe('a function result and a value the compiler holds in a temporary (issue 1510)', () => {
  const NEXT = 'let cnt = 5; function g() { cnt -= 8; return cnt; }';

  it('a call that writes state, inside another expression', () => {
    hold('u32', [
      ['return u32(f > 1.0 ? g() : 1);', MINUS_3, NEXT],
      ['let j = f > 1.0 ? g() : cnt; return u32(j);', MINUS_3, NEXT],
      ['let xs = [cnt, g()]; return u32(xs[1]);', MINUS_3, NEXT],
      ['let j = Math.max(cnt - 9, g()); return u32(j);', MINUS_3, NEXT],
      ['const h = (n: i32) => n < 0 ? g() : cnt; return u32(h(ii));', MINUS_3, NEXT],
    ]);
  });

  it('an optional value and its default', () => {
    hold('u32', [
      ['let o = f > 1.0 ? -3 : undefined; return u32(o ?? 1);', MINUS_3],
      ['let o = f > 1.0 ? 5 : null; let q = o ?? 1; q -= 8; return u32(q);', MINUS_3],
      [`${K}let o = f > 9.0 ? 1 : undefined; let q = o ?? k; return u32(q);`, MINUS_3],
      ['let o = f > 1.0 ? f : undefined; let q = o ?? 1; q -= 8; return u32(q);', 0],
    ]);
  });

  it('the order of the declarations does not decide', () => {
    const source =
      '"use typeshade";\nexport function t(f: f32, ii: i32): u32 { return u32(f > 1.0 ? h() : 1); }\n' +
      `function h() { return g(); }\nfunction g() { ${K}return k; }\n`;
    expect(valuesOf(source)).toEqual(LEVELS.map(() => MINUS_3));
  });

  it('a written result keeps one value in both orders of the declarations', () => {
    const ordered = (type: string, value: number): void => {
      const late = `function late(): ${type} { return -3; }`;
      const early = 'export function t(f: f32, ii: i32): u32 { return u32(late()); }';
      for (const body of [`${late}\n${early}`, `${early}\n${late}`]) {
        const source = `"use typeshade";\ntype N = number;\n${body}\n`;
        expect(valuesOf(source), body).toEqual(LEVELS.map(() => value));
      }
    };
    ordered('number', MINUS_3);
    ordered('f32', 0);
    ordered('N', 0);
  });

  it('the first return decides the origin of a result, as a declaration does', () => {
    const chosen = 'function g(n: i32, f: f32) { if (n > 0) { return -3; } return f; }';
    const author = 'function g(n: i32, f: f32) { if (n < 0) { return f; } return -3; }';
    const call = 'let j = g(ii, f - 9.0); return u32(j);';
    hold('u32', [
      [call, 4294967289, chosen],
      [call, 0, author],
      ['return u32(g(ii, f - 9.0));', 4294967289, chosen],
      ['return u32(g(ii, f - 9.0));', 0, author],
    ]);
  });

  it('a result that holds a written float is the author, whatever its arguments are', () => {
    hold('u32', [
      ['let j = g(3); j -= 8; return u32(j);', 0, 'function g(n: i32) { return 5.0; }'],
      ['let j = g(3); j -= 8; return u32(j);', MINUS_3, 'function g(n: i32) { return 5; }'],
      ['return u32(g(ii));', 0, 'function g(n: i32) { if (n < 0) { return -3.0; } return 5; }'],
      ['return u32(g(ii));', 0, 'function g(n: i32) { return n < 0 ? -3.0 : 5; }'],
    ]);
  });
});

describe('a constant and an assertion (issue 1510)', () => {
  it('a computed constant stays a constant expression', () => {
    hold('u32', [
      ['const m = Math.floor(5); switch (ii) { case i32(m): return 1; default: return 2; }', 2],
      ['const m = Math.floor(5); switch (ii + 8) { case i32(m): return 1; default: return 2; }', 1],
    ]);
  });

  it('a constant past the range of the conversion stays refused', () => {
    const source = program('u32', 'const m = Math.floor(5) - 8; return u32(m);');
    const [sentence] = bothHalves(source).compiler;
    expect(sentence).toStartWith('typeshade TS8003: u32(-3) is out of range');
    bothRefuse(source, 'TS8003', sentence!.slice('typeshade TS8003: '.length));
  });

  it('an assertion converts nothing, so the origin passes through it (Rule 5.1)', () => {
    hold('u32', [
      [`${K}let j = k as f32; return u32(j);`, MINUS_3],
      [`${K}let j = k satisfies f32; return u32(j);`, MINUS_3],
      ['let j = 5 as f32; j -= 8; return u32(j);', MINUS_3],
      ['let j = 5.0 as f32; j -= 8; return u32(j);', 0],
      ['let j = Math.fround(5); j -= 8; return u32(j);', 0],
    ]);
  });
});

describe('the refused neighbours of the issue keep their refusal (issue 1510)', () => {
  it('a copy beside a typed i32, and an object literal of no struct', () => {
    bothRefuse(
      program('u32', `${K}let j = k; return u32(j + ii);`),
      'TS8003',
      'Type mismatch: cannot + f32 and i32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).',
    );
    bothRefuse(
      program('u32', 'let o = { a: 5, b: 6 }; return u32(o.a);'),
      'TS8022',
      'Object literal { a, b } does not match a known struct.',
    );
  });

  it('a pattern over an object literal of no struct is the names written by hand (issue 3337)', () => {
    hold('u32', [
      ['let { a, b } = { a: 5, b: 6 }; a -= 8; return u32(a);', MINUS_3],
      ['let a = 5, b = 6; a -= 8; return u32(a);', MINUS_3],
    ]);
  });
});

describe('an f32 the author wrote keeps the saturating conversion (issue 1510)', () => {
  it('a written type, a written float and a conversion', () => {
    hold('u32', [
      ['let k: f32 = 5; k -= 8; let j = k; return u32(j);', 0],
      ['let k = 5.0; k -= 8; let j = k; return u32(j);', 0],
      [`${K}let j: f32 = k; let m = j; return u32(m);`, 0],
      [`${K}let j = f32(k); return u32(j);`, 0],
      [`${K}let v = vec2f(k, 1); let j = v.x; return u32(j);`, 0],
      ['let [a, b]: [f32, f32] = [5, 6]; a -= 8; return u32(a);', 0],
      ['let xs = array<f32, 2>(5, 6); xs[0] -= 8; let a = xs[0]; return u32(a);', 0],
      ['let [a, b] = [5.0, 6]; a -= 8; return u32(a);', 0],
      ['let j = Math.min(5.0, 1); j -= 8; return u32(j);', 0],
      ['let c = new C(); c.a -= 8; let { a } = c; return u32(a);', 0, 'class C { a: f32 = 5; }'],
      ['return u32(g());', 0, `function g(): f32 { ${K}return k; }`],
    ]);
  });

  it('a value that reads the author f32', () => {
    hold('u32', [
      [`${K}let j = k + f; return u32(j);`, 0],
      ['let j = f; j -= 8; return u32(j);', 0],
      ['let [a, b] = [f, 6]; a -= 8; return u32(a);', 0],
      ['let [a, b] = [f, 6]; b -= 8; return u32(b);', 0],
      [`${K}return u32(f > 1.0 ? k : f);`, 0],
    ]);
  });
});

describe('the emit and the editor (issue 1510)', () => {
  it('WGSL and GLSL emit the helper for a chosen copy, and none for an author f32', () => {
    const emits = (body: string): string[] =>
      LEVELS.flatMap((level) => {
        const m = optimizeAt(taken(program('u32', body)), level);
        return [emitModule(m), emitGlslModule(m, 'fragment')];
      });
    for (const text of emits(`${K}let j = k; return u32(j);`)) {
      expect(text).toContain('_opt_wrap_u32_f32_(');
    }
    for (const text of emits('let j = f; j -= 8; return u32(j);')) {
      expect(text).not.toContain('_opt_wrap');
    }
  });

  it('the hover of a copy and of a destructured name says f32', () => {
    const halves = bothTake(
      program('u32', `${K}let j = k; let [a, b] = [5, 6]; return u32(j) + u32(a);`),
    );
    expect(halves.hover('j = k')).toContain('f32');
    expect(halves.hover('a, b]')).toContain('f32');
  });
});
