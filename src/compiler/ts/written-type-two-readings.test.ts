// Verifies: Rule 5.1
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../core/passes/opt/optimize.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const program = (decls: string, result: string, body: string): string =>
  `"use typeshade";\n${decls}\nexport function t(ii: i32, vi: u32): ${result} {\n  ${body}\n}\n`;

const valuesAt = (source: string): unknown[] => {
  const { result } = bothTake(source);
  return LEVELS.map((level) => {
    const cpu = compileModule(optimizeAt(result.module, level), {
      precision: 'f32',
    });
    return (cpu.fns['t'] as (...a: readonly unknown[]) => unknown)(0, 7);
  });
};

const at = (value: unknown): unknown[] => LEVELS.map(() => value);

const u32 = (x: number): number => x >>> 0;
const i32 = (x: number): number => x | 0;

const numbers = (name: string, type: string, reader: string, edit = `${type}(${name})`): string =>
  `"${name}" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "${type}" ` +
  `written for ${reader} does not say which value it means. Write "${edit}" for the ${type} value.`;

const unproven = (name: string, type: string, reader: string, edit = `${type}(${name})`): string =>
  `The compiler cannot prove that the u32 bits and the TypeScript value of "${name}" agree, so ` +
  `the "${type}" written for ${reader} does not say which value it means. Write "${edit}" for ` +
  `the ${type} value.`;

interface Position {
  readonly name: string;
  readonly decls?: string;
  readonly result?: string;
  readonly body: (value: string) => string;
  readonly reader: string;
}

const TREE = '3000000000 | 0';
const CONVERTED = `u32(${TREE})`;

const POSITIONS: readonly Position[] = [
  {
    name: 'an annotation',
    body: (v) => `const k: u32 = ${v}; return k;`,
    reader: '"k"',
  },
  {
    name: 'a let annotation',
    body: (v) => `let k: u32 = ${v}; return k;`,
    reader: '"k"',
  },
  {
    name: 'a written result',
    decls: 'function mk(): u32 { return __V__; }',
    body: () => 'return mk();',
    reader: 'the result of "mk"',
  },
  {
    name: 'a typed parameter',
    decls: 'function g(x: u32): u32 { return x; }',
    body: (v) => `return g(${v});`,
    reader: '"x" of "g"',
  },
  {
    name: 'a method parameter',
    decls: 'class M { m(x: u32): u32 { return x; } }',
    body: (v) => `const s = new M(); return s.m(${v});`,
    reader: '"x" of "m"',
  },
  {
    name: 'a constructor parameter property',
    decls: 'class S { constructor(public v: u32) {} }',
    body: (v) => `const s = new S(${v}); return s.v;`,
    reader: '"v" of "S"',
  },
  {
    name: 'an element store into written elements',
    body: (v) => `const xs = [u32(0), u32(0)]; xs[0] = ${v}; return xs[0];`,
    reader: 'the elements of "xs"',
  },
  {
    name: 'an element store into a declared array',
    body: (v) => `let xs: array<u32, 2> = [0, 0]; xs[1] = ${v}; return xs[1];`,
    reader: 'the elements of "xs"',
  },
  {
    name: 'an element of an array literal',
    decls: 'function g(a: array<u32, 2>): u32 { return a[0]; }',
    body: (v) => `return g([${v}, u32(0)]);`,
    reader: 'the elements of "a" of "g"',
  },
  {
    name: 'a field store',
    decls: 'class S { v: u32 = u32(0); }',
    body: (v) => `const s = new S(); s.v = ${v}; return s.v;`,
    reader: '"v" of "S"',
  },
  {
    name: 'a field typed by a conversion',
    decls: 'class S { v = u32(0); }',
    body: (v) => `const s = new S(); s.v = ${v}; return s.v;`,
    reader: '"v" of "S"',
  },
  {
    name: 'an object literal property',
    decls: 'interface S { v: u32 }',
    body: (v) => `const s: S = { v: ${v} }; return s.v;`,
    reader: '"v" of "S"',
  },
  {
    name: 'an assignment to a variable of a written type',
    body: (v) => `let r: u32 = u32(1); r = ${v}; return r;`,
    reader: '"r"',
  },
  {
    name: 'an assignment to a variable a conversion types',
    body: (v) => `let r = u32(1); r = ${v}; return r;`,
    reader: '"r"',
  },
];

const written = (p: Position, value: string): string =>
  program((p.decls ?? '').replace('__V__', value), p.result ?? 'u32', p.body(value));

describe('a u32 tree of two readings at a written u32 is refused (change 0202, #2471, #2472)', () => {
  for (const p of POSITIONS) {
    it(`refuses ${p.name}, takes the conversion and an agreeing value`, () => {
      bothRefuse(written(p, TREE), 'TS8003', numbers(TREE, 'u32', p.reader));
      expect(valuesAt(written(p, CONVERTED))).toEqual(at(u32(3000000000 | 0)));
      expect(valuesAt(written(p, '5 | 0'))).toEqual(at(5));
    });
  }

  it('refuses the value of a binding that carries the two readings', () => {
    const body = (e: string) => `const c = (3000000000|0); const d: u32 = ${e}; return d / 7;`;
    bothRefuse(program('', 'u32', body('c')), 'TS8003', numbers('c', 'u32', '"d"'));
    expect(valuesAt(program('', 'u32', body('u32(c)')))).toEqual(at(Math.trunc(3000000000 / 7)));
  });

  it('refuses the tree a function with no written result returns into an element', () => {
    const mk = 'function mk() { return 3000000000 | 0; }\n';
    const g = 'function g(a: array<u32, 2>): bool { return a[0] === u32(3000000000); }\n';
    const body = (e: string) => `let xs = [u32(0), u32(0)]; xs[0] = ${e}; return g(xs);`;
    bothRefuse(
      program(mk + g, 'bool', body('mk()')),
      'TS8003',
      numbers('mk()', 'u32', 'the elements of "xs"'),
    );
    expect(valuesAt(program(mk + g, 'bool', body('u32(mk())')))).toEqual(
      at(u32(3000000000 | 0) === u32(3000000000)),
    );
  });

  it('refuses a tree beside a typed u32 as unproven, at the store', () => {
    const tree = 'vi + (3000000000 | 0)';
    const body = (e: string) => `let r: u32 = ${e}; return r;`;
    bothRefuse(program('', 'u32', body(tree)), 'TS8003', unproven(tree, 'u32', '"r"'));
    expect(valuesAt(program('', 'u32', body(`u32(${tree})`)))).toEqual(
      at(u32(7 + (3000000000 | 0))),
    );
  });

  it('refuses the stored result of a compound assignment', () => {
    const body = (e: string) => `let r: u32 = vi; r += ${e}; return r;`;
    bothRefuse(
      program('', 'u32', body('(3000000000 | 0)')),
      'TS8003',
      unproven(TREE, 'u32', '"r"'),
    );
    expect(valuesAt(program('', 'u32', body(`u32(${TREE})`)))).toEqual(
      at(u32(7 + u32(3000000000 | 0))),
    );
  });

  it('takes a mask that makes the two readings agree', () => {
    expect(valuesAt(program('', 'u32', `const k: u32 = (${TREE}) & 0xFF; return k;`))).toEqual(
      at((3000000000 | 0) & 0xff),
    );
  });

  it('keeps the refusals that stood before', () => {
    bothRefuse(
      program('', 'i32', `let k: i32 = ${TREE}; return k;`),
      'TS8003',
      'The value has to fit: 3000000000 is outside i32, which holds -2147483648 to 2147483647 (§13). ' +
        'Write the i32 with the same bits, -1294967296.',
    );
    bothRefuse(
      program('', 'u32', 'let a = 1 << 30; let b: u32 = a + a; return b;'),
      'TS8003',
      'Type mismatch: cannot let/const b u32 and i32 — WGSL has no implicit integer conversion. ' +
        'Cast one side: u32(…) or i32(…), e.g. a + u32(b).',
    );
  });

  it('refuses a component of an integer vector constructor', () => {
    for (const [type, name] of [
      ['vec2u', 'vec2u'],
      ['vec2<u32>', 'vec2<u32>'],
    ] as const) {
      const body = (e: string) => `return ${type}(${e}, 1).x;`;
      bothRefuse(
        program('', 'u32', body(TREE)),
        'TS8003',
        numbers(TREE, 'u32', `a component of "${name}"`),
      );
      expect(valuesAt(program('', 'u32', body(CONVERTED)))).toEqual(at(u32(3000000000 | 0)));
    }
    expect(valuesAt(program('', 'u32', 'return vec2u(5 | 0, 1).x;'))).toEqual(at(5));
  });
});

const H = 'let h = 1 << 30; ';

describe('a signed i32 tree of two readings at a written i32 is refused (change 0202, #1380)', () => {
  const cases: readonly (readonly [string, string, string, string, string, number])[] = [
    ['an annotation', '', `${H}const b: i32 = __V__; return b;`, 'h + h', '"b"', i32(2 ** 31)],
    [
      'a sum with a typed operand',
      '',
      `${H}let r: i32 = __V__; return r;`,
      'h + h + ii',
      '"r"',
      i32(2 ** 31),
    ],
    [
      'a typed parameter',
      'function g(x: i32): i32 { return x; }',
      `${H}return g(__V__);`,
      'h + h',
      '"x" of "g"',
      i32(2 ** 31),
    ],
    ['a written result', '', `${H}return __V__;`, 'h + h', 'the result of "t"', i32(2 ** 31)],
    [
      'a vector component',
      '',
      `${H}return vec2i(ii, __V__).y;`,
      'h + h',
      'a component of "vec2i"',
      i32(2 ** 31),
    ],
    [
      'an argument of a typed function after a binding',
      'function div(a: i32, b: i32): i32 { return a / b; }',
      `${H}const b = h + h; return div(__V__, 3);`,
      'b',
      '"a" of "div"',
      Math.trunc(i32(2 ** 31) / 3),
    ],
  ];
  for (const [name, decls, body, tree, reader, value] of cases) {
    it(`refuses ${name}, and takes i32(…)`, () => {
      const source = (v: string) => program(decls, 'i32', body.replace('__V__', v));
      bothRefuse(source(tree), 'TS8003', unproven(tree, 'i32', reader));
      expect(valuesAt(source(`i32(${tree})`))).toEqual(at(value));
    });
  }

  it("names no edit for a '/=' whose quotient the i32 conversion would change (#2500)", () => {
    bothRefuse(
      program('', 'i32', `${H}let b = h + h; b /= 7; return b;`),
      'TS8003',
      'The compiler cannot prove that the u32 bits and the TypeScript value of "b" agree, so the ' +
        '"/=" does not say which value it means.',
    );
  });

  const M = 'const M = 1 << 31;';
  const K = 'const K1 = 1 << 30; const K2 = K1 * 2;';
  const constants: readonly (readonly [string, string, number])[] = [
    [M, '-M', -2147483648],
    [M, 'M * 2', 0],
    [K, 'K2', i32(2 ** 31)],
  ];
  for (const [decls, tree, value] of constants) {
    it(`refuses the constant form "${tree}" at a written result (#1275)`, () => {
      const source = (v: string) => program(decls, 'i32', `return ${v};`);
      bothRefuse(source(tree), 'TS8003', unproven(tree, 'i32', 'the result of "t"'));
      expect(valuesAt(source(`i32(${tree})`))).toEqual(at(value));
    });
  }

  it('says one diagnostic for a shift past i32', () => {
    bothRefuse(
      program('', 'i32', 'return ii + ((1<<30)*4);'),
      'TS8003',
      'The value has to fit: 4294967296 is outside i32, which holds -2147483648 to 2147483647 (§13).',
    );
  });
});

describe('a store into a component of an integer vector is a written position (change 0202)', () => {
  const U = 'const v = vec2u(u32(0), u32(0)); ';
  const stores: readonly (readonly [string, (value: string) => string, string])[] = [
    ['a field', (v) => `${U}v.x = ${v}; return v.x;`, 'v'],
    ['an index', (v) => `${U}v[0] = ${v}; return v.x;`, 'v'],
    ['an rgba name', (v) => `${U}v.r = ${v}; return v.x;`, 'v'],
    ['a destructured target', (v) => `${U}[v.x, v.y] = [${v}, u32(1)]; return v.x;`, 'v'],
    [
      'a component of a vector element',
      (v) => `const xs = [vec2u(u32(0))]; xs[0].x = ${v}; return u32(xs[0].x);`,
      'the elements of "xs"',
    ],
  ];
  for (const [name, body, vector] of stores) {
    it(`refuses ${name}, takes the conversion and an agreeing value`, () => {
      const source = (v: string) => program('', 'u32', body(v));
      const place = vector === 'v' ? 'a component of "v"' : `a component of ${vector}`;
      bothRefuse(source(TREE), 'TS8003', numbers(TREE, 'u32', place));
      expect(valuesAt(source(CONVERTED))).toEqual(at(u32(3000000000 | 0)));
      expect(valuesAt(source('5 | 0'))).toEqual(at(5));
    });
  }

  const compounds: readonly (readonly [string, (value: string) => string])[] = [
    ['a field', (v) => `${U}v.x += ${v}; return v.x;`],
    ['an index', (v) => `${U}v[0] += ${v}; return v.x;`],
    ['a swizzle', (v) => `const v = vec3u(u32(0)); v.xy += ${v}; return v.x;`],
  ];
  for (const [name, body] of compounds) {
    it(`refuses a compound assignment to ${name}`, () => {
      const source = (v: string) => program('', 'u32', body(v));
      bothRefuse(source(TREE), 'TS8003', unproven(TREE, 'u32', 'a component of "v"'));
      expect(valuesAt(source(CONVERTED))).toEqual(at(u32(3000000000 | 0)));
      expect(valuesAt(source('u32(5)'))).toEqual(at(5));
    });
  }

  it('refuses a scalar compounded into every component of a vector', () => {
    const source = (v: string) =>
      program('', 'u32', `let v = vec2u(u32(0), u32(0)); v += ${v}; return v.y;`);
    bothRefuse(source(TREE), 'TS8003', numbers(TREE, 'u32', 'a component of "v"'));
    expect(valuesAt(source(CONVERTED))).toEqual(at(u32(3000000000 | 0)));
    expect(valuesAt(source('1'))).toEqual(at(1));
  });

  for (const op of ['=', '+='] as const) {
    it(`refuses a signed i32 tree stored by "${op}" into a vec2i component`, () => {
      const source = (v: string) =>
        program('', 'i32', `${H}const v = vec2i(0, 0); v.y ${op} ${v}; return v.y;`);
      bothRefuse(source('h + h'), 'TS8003', unproven('h + h', 'i32', 'a component of "v"'));
      expect(valuesAt(source('i32(h + h)'))).toEqual(at(i32(2 ** 31)));
      expect(valuesAt(source('5 | 0'))).toEqual(at(5));
    });
  }

  it('takes agreeing and typed values stored into a component', () => {
    const body = `${U}v.x += 1; v.y += vi; v.x *= u32(2); v[1] |= 4; return v.x + v.y;`;
    expect(valuesAt(program('', 'u32', body))).toEqual(at(9));
  });
});

describe('a product past 2^53 at a written type names no edit (issue 2501)', () => {
  const D = 'let c = (3000000001|0);\n  let d = c * 3000000001;\n  ';
  const inexact = (reader: string): string =>
    `"d" is 1210366977 on its u32 bits and -3884901886294967300 in TypeScript, so the "u32" ` +
    `written for ${reader} does not say which value it means.`;

  it('refuses an annotation in both halves, with no edit', () => {
    bothRefuse(program('', 'u32', `${D}let e: u32 = d;\n  return e;`), 'TS8003', inexact('"e"'));
  });

  it('refuses a typed parameter in both halves, with no edit', () => {
    bothRefuse(
      program('function g(x: u32): u32 {\n  return x;\n}', 'u32', `${D}return g(d);`),
      'TS8003',
      inexact('"x" of "g"'),
    );
  });

  it('refuses u32(d) too, whose value differs from TypeScript (#2496)', () => {
    bothRefuse(
      program('', 'u32', `${D}let e: u32 = u32(d);\n  return e;`),
      'TS8003',
      '"d" is 1210366977 on its u32 bits and -3884901886294967300 in TypeScript, so the "u32()" ' +
        'does not say which value it means.',
    );
    expect(((3000000001 | 0) * 3000000001) >>> 0).toBe(1210366976);
  });
});

interface Hole {
  readonly name: string;
  readonly decls?: string;
  readonly result?: string;
  readonly body: (value: string) => string;
  readonly reader: string;
  readonly bindings?: () => Record<string, unknown>;
  readonly agreeing?: string;
}

const storageArray = (): Record<string, unknown> => ({ out: [0, 0] });
const atomics = (): Record<string, unknown> => ({ at: [0, 0] });
const ATOMIC_U32 = 'declare const at: storage<array<atomic<u32>, 2>, "read_write">;';
const GENERIC_CLASS = 'class B<T> { v: T; constructor(x: T) { this.v = x; } }';
const STRUCT_S = 'interface S { v: u32 }\nfunction g(s: S): u32 { return s.v; }';
const METHOD = 'class M { m(x: u32): u32 { return x; } }';

const valuesBound = (source: string, bindings?: () => Record<string, unknown>): unknown[] => {
  const { result } = bothTake(source);
  return LEVELS.map((level) => {
    const cpu = compileModule(optimizeAt(result.module, level), { precision: 'f32' });
    for (const [name, value] of Object.entries(bindings?.() ?? {})) {
      cpu.setBinding(name, value as never);
    }
    return (cpu.fns['t'] as (...a: readonly unknown[]) => unknown)(0, 7);
  });
};

const HOLES: readonly Hole[] = [
  {
    name: 'a workgroup variable declared with its type',
    decls: 'let tile: workgroup<array<u32, 2>>;',
    body: (v) => `tile[0] = ${v}; return tile[0];`,
    reader: 'the elements of "tile"',
  },
  {
    name: 'a storage binding declared with its type',
    decls: 'declare const out: storage<array<u32>, "read_write">;',
    body: (v) => `out[0] = ${v}; return out[0];`,
    reader: 'the elements of "out"',
    bindings: storageArray,
  },
  {
    name: 'a field of a storage struct',
    decls: 'interface B { v: u32 }\ndeclare const b: storage<B, "read_write">;',
    body: (v) => `b.v = ${v}; return u32(b.v);`,
    reader: '"v" of "B"',
    bindings: () => ({ b: { v: 0 } }),
  },
  {
    name: 'an element of a tuple annotation',
    body: (v) => `const x: [u32, u32] = [${v}, u32(1)]; return x[0];`,
    reader: 'the elements of "x"',
  },
  {
    name: 'an element of a tuple parameter',
    decls: 'function g(x: [u32, u32]): u32 { return x[0]; }',
    body: (v) => `return g([${v}, u32(1)]);`,
    reader: 'the elements of "x" of "g"',
  },
  {
    name: 'a tuple pattern with a written type',
    body: (v) => `const [a]: [u32] = [${v}]; return a;`,
    reader: '"a"',
    agreeing: '5',
  },
  {
    name: 'an object spread',
    decls: STRUCT_S,
    body: (v) => `const a = { v: ${v} }; const s: S = { ...a }; return g(s);`,
    reader: '"v" of "S"',
  },
  {
    name: 'a method on a call',
    decls: `${METHOD}\nfunction mk(): M { return new M(); }`,
    body: (v) => `return mk().m(${v});`,
    reader: '"x" of "m"',
  },
  {
    name: 'a method on a new receiver',
    decls: METHOD,
    body: (v) => `return new M().m(${v});`,
    reader: '"x" of "m"',
  },
  {
    name: 'a field of a generic class',
    decls: GENERIC_CLASS,
    body: (v) => `const b = new B<u32>(u32(0)); b.v = ${v}; return b.v;`,
    reader: '"v" of "B"',
  },
  {
    name: 'a field of an unannotated object literal',
    decls: STRUCT_S,
    body: (v) => `let a = { v: u32(0) }; a.v = ${v}; return g(a);`,
    reader: '"v" of "a"',
  },
  {
    name: 'a type assertion',
    body: (v) => `const x = (${v}) as u32; return x;`,
    reader: 'the type assertion',
    agreeing: 'u32(5)',
  },
  {
    name: 'atomicStore',
    decls: ATOMIC_U32,
    body: (v) => `atomicStore(at[0], ${v}); return atomicLoad(at[0]);`,
    reader: '"value" of "atomicStore"',
    bindings: atomics,
  },
  {
    name: 'atomicAdd over the call form',
    decls: 'const at = storage<array<atomic<u32>, 2>, "read_write">();',
    body: (v) => `atomicAdd(at[0], ${v}); return atomicLoad(at[0]);`,
    reader: '"value" of "atomicAdd"',
    bindings: atomics,
  },
  {
    name: 'a generic function called with a type argument',
    decls: 'function g<T>(x: T): T { return x; }',
    body: (v) => `return g<u32>(${v});`,
    reader: '"x" of "g"',
  },
];

describe('the positions an independent review found silent', () => {
  for (const hole of HOLES) {
    it(`refuses ${hole.name}, takes the conversion and an agreeing value`, () => {
      const source = (v: string) => program(hole.decls ?? '', hole.result ?? 'u32', hole.body(v));
      bothRefuse(source(TREE), 'TS8003', numbers(TREE, 'u32', hole.reader));
      expect(valuesBound(source(CONVERTED), hole.bindings)).toEqual(at(u32(3000000000 | 0)));
      expect(valuesBound(source(hole.agreeing ?? '5 | 0'), hole.bindings)).toEqual(at(5));
    });
  }

  it('refuses a compound assignment to a storage element', () => {
    const source = (v: string) =>
      program(
        'declare const out: storage<array<u32>, "read_write">;',
        'u32',
        `out[0] += ${v}; return out[0];`,
      );
    bothRefuse(source(TREE), 'TS8003', unproven(TREE, 'u32', 'the elements of "out"'));
    expect(valuesBound(source(CONVERTED), storageArray)).toEqual(at(u32(3000000000 | 0)));
  });

  it('takes the conversion that keeps the type assertion', () => {
    const source = program('', 'u32', `const x = u32(${TREE}) as u32; return x;`);
    expect(valuesAt(source)).toEqual(at(u32(3000000000 | 0)));
  });

  it('refuses a signed i32 tree at an atomic and at a generic argument', () => {
    const atomic = (v: string) =>
      program(
        'declare const at: storage<array<atomic<i32>, 2>, "read_write">;',
        'i32',
        `${H}atomicStore(at[0], ${v}); return atomicLoad(at[0]);`,
      );
    bothRefuse(atomic('h + h'), 'TS8003', unproven('h + h', 'i32', '"value" of "atomicStore"'));
    expect(valuesBound(atomic('i32(h + h)'), atomics)).toEqual(at(i32(2 ** 31)));
    const generic = (v: string) =>
      program('function g<T>(x: T): T { return x; }', 'i32', `${H}return g<i32>(${v});`);
    bothRefuse(generic('h + h'), 'TS8003', unproven('h + h', 'i32', '"x" of "g"'));
    expect(valuesAt(generic('i32(h + h)'))).toEqual(at(i32(2 ** 31)));
  });

  it('keeps a property that a later one overrides', () => {
    const source = program(
      STRUCT_S,
      'u32',
      `const a = { v: ${TREE} }; return g({ ...a, v: u32(4) });`,
    );
    expect(valuesAt(source)).toEqual(at(4));
  });
});

const SPREAD = 'interface S { v: u32 }';
const FN = 'function f(x: u32): u32 {\n  return x;\n}';
const STORE =
  'declare const out: storage<array<u32>, "read_write">;\nfunction f(x: u32): void {\n  out[0] = x;\n}';
const IFACE =
  'interface I { m(x: u32): u32 }\nclass C implements I {\n  m(x: u32): u32 {\n    return x;\n  }\n}';
const argumentOf = (name: string): string => `argument 1 of "${name}"`;

describe('an excluded spread member does not hide a later spread (change 0202)', () => {
  const source = (v: string) =>
    program(
      SPREAD,
      'u32',
      `const a = { v: ${v} }; const b: S = { ...a, v: u32(1) }; const c: S = { ...a }; return c.v + b.v;`,
    );

  it('refuses the second spread, takes the conversion and an agreeing value', () => {
    bothRefuse(source(TREE), 'TS8003', numbers(TREE, 'u32', '"v" of "S"'));
    expect(valuesAt(source(CONVERTED))).toEqual(at(u32(u32(3000000000 | 0) + 1)));
    expect(valuesAt(source('5 | 0'))).toEqual(at(6));
  });
});

describe('a call through a value or a method is a written position (change 0202)', () => {
  const calls: readonly (readonly [string, string, string, string])[] = [
    ['a const alias', FN, 'const g = f; return g(__V__);', '"x" of "g"'],
    ['an alias of an alias', FN, 'const g = f; const k = g; return k(__V__);', '"x" of "k"'],
    [
      'an arrow alias',
      '',
      'const f = (x: u32): u32 => x; const g = f; return g(__V__);',
      '"x" of "g"',
    ],
    ['an interface receiver', IFACE, 'const c: I = new C(); return c.m(__V__);', '"x" of "m"'],
    [
      'an interface parameter',
      `${IFACE}\nfunction k(i: I) {\n  return i.m(__V__);\n}`,
      'return k(new C());',
      '"x" of "m"',
    ],
    [
      'an object literal method',
      '',
      'const o = { m(x: u32): u32 { return x; } }; return o.m(__V__);',
      '"x" of "m"',
    ],
  ];
  for (const [name, decls, body, reader] of calls) {
    it(`refuses ${name}, takes the conversion and an agreeing value`, () => {
      const source = (v: string) =>
        program(decls.replace('__V__', v), 'u32', body.replace('__V__', v));
      bothRefuse(source(TREE), 'TS8003', numbers(TREE, 'u32', reader));
      expect(valuesAt(source(CONVERTED))).toEqual(at(u32(3000000000 | 0)));
      expect(valuesAt(source('5 | 0'))).toEqual(at(5));
    });
  }

  const stores: readonly (readonly [string, string, string, string?])[] = [
    ['a let alias', 'let g = f; g(__V__);', argumentOf('g')],
    ['an element of a list', 'const fs = [f]; fs[0](__V__);', argumentOf('fs[0]')],
    ['a selected alias', 'const g = ii > 0 ? f : f; g(__V__);', argumentOf('g')],
    ['a returned function', 'mk()(__V__);', argumentOf('mk()'), 'function mk() {\n  return f;\n}'],
    [
      'a namespace function',
      'N.g(__V__);',
      '"x" of "g"',
      'namespace N {\n  export function g(x: u32): void {\n    out[0] = x;\n  }\n}',
    ],
  ];
  for (const [name, call, reader, more = ''] of stores) {
    it(`refuses the stored argument of ${name}`, () => {
      const source = (v: string) =>
        program(`${STORE}\n${more}`, 'u32', `${call.replace('__V__', v)} return out[0];`);
      bothRefuse(source(TREE), 'TS8003', numbers(TREE, 'u32', reader));
      expect(valuesBound(source(CONVERTED), storageArray)).toEqual(at(u32(3000000000 | 0)));
      expect(valuesBound(source('5 | 0'), storageArray)).toEqual(at(5));
    });
  }

  it('refuses a signed i32 tree through an alias', () => {
    const source = (v: string) =>
      program(
        'function f(x: i32): i32 {\n  return x;\n}',
        'i32',
        `const g = f; ${H}return g(${v});`,
      );
    bothRefuse(source('h + h'), 'TS8003', unproven('h + h', 'i32', '"x" of "g"'));
    expect(valuesAt(source('i32(h + h)'))).toEqual(at(i32(2 ** 31)));
  });
});

describe('a refusal over a Math call names no edit (change 0202)', () => {
  const noEdit = (text: string, type: string, reader: string): string =>
    `The compiler cannot prove that the u32 bits and the TypeScript value of "${text}" agree, ` +
    `so the "${type}" written for ${reader} does not say which value it means.`;
  const max = 'Math.max(3000000000 | 0, 1)';
  const abs = 'Math.abs(3000000000 | 0)';
  const signed = 'Math.max(h + h, 0)';

  it('refuses Math.max and Math.abs over a u32 tree, and takes an agreeing value', () => {
    bothRefuse(
      program('', 'u32', `const x: u32 = ${max}; return x;`),
      'TS8003',
      noEdit(max, 'u32', '"x"'),
    );
    bothRefuse(
      program('', 'u32', `return ${abs};`),
      'TS8003',
      noEdit(abs, 'u32', 'the result of "t"'),
    );
    expect(valuesAt(program('', 'u32', 'return Math.max(vi, u32(1));'))).toEqual(at(7));
  });

  it('names the edit where the arguments of the Math call agree', () => {
    const agreeing = 'Math.max(5 | 0, 1)';
    const source = (v: string) => program('', 'i32', `const x: i32 = ${v}; return x;`);
    bothRefuse(
      source(agreeing),
      'TS8003',
      `${noEdit(agreeing, 'i32', '"x"')} Write "i32(${agreeing})" for the i32 value.`,
    );
    expect(valuesAt(source(`i32(${agreeing})`))).toEqual(at(5));
  });

  it('refuses Math.max over a signed i32 tree', () => {
    bothRefuse(
      program('', 'i32', `${H}return ${signed};`),
      'TS8003',
      noEdit(signed, 'i32', 'the result of "t"'),
    );
  });
});

describe('a conversion goes inside the assertions (change 0202)', () => {
  it('names the value under "as unknown as u32"', () => {
    const source = (v: string) => program('', 'u32', `return (${v}) as unknown as u32;`);
    bothRefuse(source(TREE), 'TS8003', numbers(TREE, 'u32', 'the type assertion'));
    expect(valuesAt(source(CONVERTED))).toEqual(at(u32(3000000000 | 0)));
  });
});

describe('each written position over one tree is reported (change 0202)', () => {
  it('reports both annotations of one constant, and the joint edit at it', () => {
    const source = (k: string) =>
      program('', 'u32', `const k = ${k}; const a: u32 = k; const b: u32 = k; return a + b;`);
    bothRefuse(source(TREE), 'TS8003', [numbers('k', 'u32', '"a"'), numbers('k', 'u32', '"b"')]);
    expect(valuesAt(source(CONVERTED))).toEqual(at(u32(u32(3000000000 | 0) * 2)));
    const atEach = program(
      '',
      'u32',
      `const k = ${TREE}; const a: u32 = u32(k); const b: u32 = u32(k); return a + b;`,
    );
    expect(valuesAt(atEach)).toEqual(at(u32(u32(3000000000 | 0) * 2)));
  });

  it('reports the annotation and the second tree of the result', () => {
    const source = (x: string, rest: string) =>
      program('', 'i32', `${H}const x: i32 = ${x}; return x + ${rest};`);
    bothRefuse(source('h + h', '(h + h)'), 'TS8003', [
      unproven('h + h', 'i32', '"x"'),
      unproven('x + (h + h)', 'i32', 'the result of "t"'),
    ]);
    const edited = program('', 'i32', `${H}const x: i32 = i32(h + h); return i32(x + (h + h));`);
    expect(valuesAt(edited)).toEqual(at(i32(i32(2 ** 31) + 2 ** 31)));
  });
});

describe('a construct refused for another reason gets one refusal (change 0202)', () => {
  it('says only that a mixed tuple is no list', () => {
    bothRefuse(
      program('', 'u32', `const p: [[u32, u32], u32] = [[${TREE}, u32(1)], u32(1)]; return p[1];`),
      'TS8002',
      '"[[u32, u32], u32]" holds a [u32, u32] and a u32. A list of one type is array<T, N>; a list ' +
        'of several is a struct, so declare one with a field per element and return that.',
    );
  });

  it('says only that a rest parameter is not supported', () => {
    bothRefuse(
      program('function g(...xs: u32[]): u32 {\n  return xs[0];\n}', 'u32', `return g(${TREE});`),
      'TS8020',
      'Rest parameter "xs" is not supported.',
    );
  });
});

describe('a written position names no quotient edit that changes the value (#2500, #2603)', () => {
  const sentence =
    '"c" is 3000000001 on its u32 bits and -1294967295 in TypeScript, so the "/" does not say ' +
    'which value it means.';
  const c = 'let c = (3000000001 | 0); ';

  it.each([
    ['a typed parameter', 'function g(p: u32): u32 { return p; }', 'return g(c / 3);'],
    ['a vector component', '', 'const v = vec2u(c / 3, 1); return v.x;'],
    ['an array element', '', 'const v = array<u32, 2>(c / 3, 1); return v[0];'],
    ['a component store', '', 'let v = vec2u(0, 1); v.x = c / 3; return v.x;'],
  ])('%s', (_, decls, body) => {
    bothRefuse(program(decls, 'u32', c + body), 'TS8003', sentence);
  });
});

const PAST = 'let a = 1 << 30; a = a + a; ';

describe('a written type over a bit operator beside a typed i32 (issue #2497, change 0202)', () => {
  it.each([
    ['an annotation over |', 'i32', 'let b: i32 = a | ii; return b;', -2147483648],
    [
      'an annotation over << by a typed amount',
      'i32',
      'let b: i32 = a << ii; return b;',
      -2147483648,
    ],
    ['a written result over ^', 'i32', 'return a ^ ii;', -2147483648],
    ['a typed parameter over &', 'i32', 'return g(a & ii);', 0],
    ['u32() over |', 'u32', 'return u32(a | ii);', 2147483648],
    ['| 0 over |', 'i32', 'return (a | ii) | 0;', -2147483648],
    ['^ over a function of the bits', 'i32', 'return firstTrailingBit(5 | 0) ^ ii;', 0],
    ['^ with the function on the right', 'i32', 'return ii ^ reverseBits(5 | 0);', -1610612736],
    [
      '| over a shift by a typed amount',
      'i32',
      'return ((3000000000 | 0) << ii) | ii;',
      -1294967296,
    ],
    [
      '| over a function of a typed shift',
      'i32',
      'return ii | reverseBits((5 | 0) >> ii);',
      -1610612736,
    ],
    ['^ over a mask', 'i32', 'const m = min(ii, 4294967295 & 255); return (3 ^ m) ^ ii;', 3],
    ['^ over << by a typed amount', 'i32', 'const k: i32 = ii ^ (a << ii); return k;', -2147483648],
    ['the edit of max', 'i32', 'return i32(max(a | ii, 1));', 1],
  ])('takes %s', (_, result, body, value) => {
    const source = program('function g(x: i32): i32 { return x; }', result, PAST + body);
    expect(valuesAt(source)).toEqual(at(value));
  });

  it.each([
    ['let b: i32 = (a | ii) + 1; return b;', '(a | ii) + 1', '"b"'],
    ['return max(a | ii, 1);', 'max(a | ii, 1)', 'the result of "t"'],
  ])('refuses %s with the conversion', (body, tree, reader) => {
    bothRefuse(program('', 'i32', PAST + body), 'TS8003', unproven(tree, 'i32', reader));
  });
});

describe('a written type over a default and an integer constant with no written type', () => {
  it('refuses a two-reading default that a written undefined takes, and takes its edit', () => {
    const source = (value: string): string =>
      program(`function g(x: u32 = ${value}): u32 { return x; }`, 'u32', 'return g(undefined);');
    bothRefuse(source(TREE), 'TS8003', numbers(TREE, 'u32', '"x" of "g"'));
    expect(valuesAt(source(CONVERTED))).toEqual(at(3000000000));
  });

  it('takes a constant and an enum member that a u32 holds', () => {
    const decls = 'const M = (1 << 7) - 1;\nenum E { B = 1 << 30 }';
    expect(valuesAt(program(decls, 'u32', 'const k: u32 = vi & M; return k;'))).toEqual(at(7));
    expect(valuesAt(program(decls, 'u32', 'const k: u32 = E.B; return k;'))).toEqual(
      at(1073741824),
    );
  });

  it('reads a constant static at a written type, and refuses the sum past i32', () => {
    const decls = 'class G { static V = 1 << 3; static H = 1 << 30; }';
    expect(valuesAt(program(decls, 'u32', 'const k: u32 = G.V; return k;'))).toEqual(at(8));
    bothRefuse(
      program(decls, 'i32', 'const k: i32 = G.H + G.H; return k;'),
      'TS8003',
      unproven('G.H + G.H', 'i32', '"k"'),
    );
  });

  it('names a function of a namespace in the refusal of its typed parameter', () => {
    const decls =
      'namespace N { export namespace P { export function g(x: u32): u32 { return x; } } }';
    bothRefuse(
      program(decls, 'u32', `return N.P.g(${TREE});`),
      'TS8003',
      numbers(TREE, 'u32', '"x" of "g"'),
    );
  });
});

describe('min over a value that no tree reaches, beside a typed i32', () => {
  const kernel = (body: string): string =>
    `"use typeshade";\nconst TILE: override<u32> = 2;\n` +
    'declare const at: storage<array<i32>>;\n' +
    'declare const xs: storage<array<f32>, "read_write">;\n' +
    'let tile: workgroup<array<f32, TILE>>;\n' +
    `@compute([1, 1, 1]) export function k(): void {\n  let i = at[0];\n  ${body}\n}\n`;

  it.each([
    'tile[i & 1] = 9.; xs[0] = tile[min(i, i32(TILE) - 1)];',
    'tile[i & 1] = 9.; xs[0] = xs[min(i, i32(TILE) - 1) + 1];',
    'tile[i & 1] = 9.; const m: i32 = min(i, i32(TILE)); xs[m] = 1.;',
  ])('takes %s, where another line holds a bit operator', (body) => {
    bothTake(kernel(body));
  });

  it('refuses it where a tree reaches the value', () => {
    bothRefuse(
      kernel('const h = 1 << 30; xs[0] = xs[min(h + h, i32(TILE) - 1)];'),
      'TS8003',
      'The compiler cannot prove that the u32 bits and the TypeScript value of "h + h" agree, so the "min" does not say which value it means. Write "i32(h + h)" for the i32 value.',
    );
  });
});
