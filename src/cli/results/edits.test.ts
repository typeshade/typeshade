import { describe, expect, it } from 'bun:test';
import { compared, runCommand, savedResults, shader } from '../../testing/results-cli.js';

const said = (before: string, after: string, files: Record<string, string> = {}): string => {
  const ran = compared(shader(before), shader(after), [], files);
  expect(ran.stderr).toBe('');
  return ran.stdout;
};

const edited = (body: string, from: string, to: string, files?: Record<string, string>): string => {
  expect(body).toContain(from);
  return said(body, body.replace(from, to), files);
};

const same = (functions: number): string =>
  `${String(functions)} function${functions === 1 ? '' : 's'}, 64 runs each\n   ${String(functions)}  the same`;

const withInputs = (body: string, inputs: unknown) =>
  runCommand(['results', '--format', 'json', '--inputs', 'i.json', 'a.shade.ts'], {
    '/p/a.shade.ts': shader(body),
    '/p/i.json': JSON.stringify(inputs),
  });

const fromSaved = (before: string, inputs: unknown, after: string) => {
  const saved = withInputs(before, inputs);
  expect(saved.stderr).toBe('');
  return runCommand(['results', '--against', 'b.json', 'a.shade.ts'], {
    '/p/a.shade.ts': shader(after),
    '/p/b.json': saved.stdout,
  });
};

describe('a function that the compiled program does not hold', () => {
  it('is listed as not checked, with the reason', () => {
    const body = `function id<T>(x: T): T { return x; }
function apply(g: (x: f32) => f32, x: f32): f32 { return g(x); }
class Box<T> { v: T; get(): T { return this.v; } }
function f(x: f32): f32 { return x; }
`;
    const out = said(body, body);
    expect(out).toContain('4 functions, 64 runs each\n   1  the same\n   3  not checked');
    for (const name of ['id', 'apply', 'Box.get'])
      expect(out).toMatch(new RegExp(`${name} +nothing calls it, so its types are not known`));
  });

  it('refuses inputs given for it with that reason', () => {
    const ran = withInputs(`function id<T>(x: T): T { return x; }\n`, {
      args: { id: [[1]] },
    });
    expect(ran.status).toBe(2);
    expect(ran.stderr).toContain('"args": "id": nothing calls it, so its types are not known');
  });
});

const TEXTURES = `declare const a: texture_2d<f32>;
declare const b: texture_2d<f32>;
declare const s: sampler;
`;

describe('stand-ins for textures', () => {
  it('gives another texel for another read with equal arguments', () => {
    const body = `${TEXTURES}@fragment function fs(uv: location<0, vec2>): location<0, vec4> {
  return textureSampleBias(a, s, uv, 0.);
}
`;
    const out = edited(body, 'textureSampleBias', 'textureSampleLevel');
    expect(out).toContain('1  differs');
  });

  it('tells the compare variants apart', () => {
    const body = `declare const d: texture_depth_2d;
declare const c: sampler_comparison;
@fragment function fs(uv: location<0, vec2>): location<0, vec4> {
  return vec4(textureSampleCompare(d, c, uv, 0.5));
}
`;
    expect(edited(body, 'textureSampleCompare', 'textureSampleCompareLevel')).toContain(
      '1  differs',
    );
  });

  it('gives each texture its own size', () => {
    const body = `${TEXTURES}declare const c: texture_2d<f32>;
declare const d: texture_2d<f32>;
function f(): vec2u { return textureDimensions(a); }
`;
    for (const other of ['b', 'c', 'd'])
      expect(edited(body, 'textureDimensions(a)', `textureDimensions(${other})`)).toContain(
        '1  differs',
      );
  });
});

describe('the shape of a result', () => {
  const body = `class P { a: f32; b: f32; }
function f(x: f32): P { return { a: x, b: x * 2. }; }
`;

  it('compares the fields by name', () => {
    expect(edited(body, 'class P { a: f32; b: f32; }', 'class P { b: f32; a: f32; }')).toContain(
      same(1),
    );
    expect(edited(body, 'a: x, b: x * 2.', 'b: x, a: x * 2.')).toContain('1  differs');
  });

  it('does not depend on the name of the struct', () => {
    expect(said(body, body.replace(/\bP\b/g, 'Point'))).toContain(same(1));
  });

  it('does not depend on the order of the members of a union, and names the member', () => {
    const union = `class A { kind: "a"; r: f32; }
class B { kind: "b"; s: f32; }
function f(x: f32): A | B {
  if (x > 0.) { return { kind: "a", r: x }; }
  return { kind: "b", s: x };
}
function g(u: A | B): f32 { if (u.kind === "a") { return u.r; } return u.s * 2.; }
`;
    expect(
      said(union, union.replace('A | B {', 'B | A {').replace('u: A | B', 'u: B | A')),
    ).toContain(same(2));
    const out = edited(union, 'x > 0.', 'x > 1.');
    expect(out).toMatch(/before +A \{ kind: 0, r: [\d.]+ \}/);
    expect(out).toMatch(/after +B \{ kind: 0, s: [\d.]+ \}/);
  });

  it('tells apart two members of one shape', () => {
    const union = `class A { kind: "a"; r: f32; }
class B { kind: "b"; r: f32; }
function f(x: f32): A | B {
  if (x > 0.) { const a: A = { kind: "a", r: x }; return a; }
  const b: B = { kind: "b", r: x };
  return b;
}
`;
    expect(edited(union, 'x > 0.', 'x > 1.')).toContain('1  differs');
  });

  it('does not depend on the order of the subclasses of a hierarchy', () => {
    const base = 'abstract class P { a: f32; abstract n(): f32; }\n';
    const q = 'class Q extends P { b: f32; n(): f32 { return this.b; } }\n';
    const w = 'class W extends P { c: f32; n(): f32 { return this.c * 2.; } }\n';
    const use = `function use(p: P): f32 { return p.n() + p.a; }
function pick(x: f32): P { if (x > 0.) { return new Q(); } return new W(); }
`;
    expect(said(base + q + w + use, base + w + q + use)).toContain(same(6));
    expect(edited(base + q + w + use, 'x > 0.', 'x > 1.')).toContain('W {');
  });
});

describe('the number of runs that were compared', () => {
  const body = `function f(x: f32): f32 { return x * 2.; }\n`;

  it('is given when the saved results hold fewer runs', () => {
    const saved = JSON.parse(savedResults(shader(body)));
    saved.files[0].functions[0].runs.length = 1;
    const against = (runs: unknown) =>
      runCommand(['results', '--against', 'b.json', 'a.shade.ts'], {
        '/p/a.shade.ts': shader(body),
        '/p/b.json': JSON.stringify(runs),
      }).stdout;
    expect(against(saved)).toMatch(/fewer than 64 runs compared[^\n]*\n +a\.shade\.ts:2 +f +1 run/);
    saved.files[0].functions[0].runs = [];
    expect(against(saved)).toMatch(/1 {2}not checked[\s\S]*no run could be compared/);
  });

  it('refuses a saved value that is no number', () => {
    const saved = JSON.parse(savedResults(shader(body)));
    saved.files[0].functions[0].runs[0].r = ['junk'];
    const ran = runCommand(['results', '--against', 'b.json', 'a.shade.ts'], {
      '/p/a.shade.ts': shader(body),
      '/p/b.json': JSON.stringify(saved),
    });
    expect(ran.status).toBe(2);
  });
});

describe('module variables', () => {
  it('are no result of a function that only reads them', () => {
    const body = `let speed: f32 = 2.;
function f(x: f32): f32 { const u = speed; return x * 2.; }
`;
    expect(edited(body, ' const u = speed;', '')).toContain(same(1));
  });

  it('compare from the value that the run started with', () => {
    const body = `let k: f32 = 2.;\nfunction add(x: f32) { k += x; }\n`;
    expect(edited(body, '= 2.', '= 3.')).toContain('1  differs');
    const set = `let k: f32 = 2.;\nfunction set(x: f32) { k = x; }\n`;
    expect(edited(set, '= 2.', '= 3.')).toContain(same(1));
  });

  it('compare when only one side writes them', () => {
    const body = `let k: f32 = 0.;
function f(x: f32): f32 { k = x; return x * 2.; }
function g(): f32 { return k; }
`;
    expect(edited(body, 'k = x; ', '')).toMatch(/before +k [\d.-]+\n +after +k [\d.-]+/);
  });

  it('keep their written name beside a parameter of that name', () => {
    const body = `class A { static G = 2.; }
let G: f32 = 1.;
function w(x: f32) { G = x; }
function f(G: array<f32, 2>): f32 { G[0] = 1.; return A.G + G[1]; }
`;
    expect(edited(body, 'G = x', 'G = x * 2.')).toMatch(/before +G /);
    expect(edited(body, 'G[0] = 1.', 'G[0] = 2.')).toMatch(/before +parameter G\[0\] 1/);
  });

  it('keep their written name when a second file declares it too', () => {
    const files = {
      '/p/lib.shade.ts': shader(`let count: f32 = 2.;
export function bump(x: f32): f32 { count += x; return count; }
`),
    };
    const before = `import { bump } from './lib.shade';
function f(x: f32): f32 { return bump(x); }
`;
    const after = `${before}let count: f32 = 3.;
function h(): f32 { count += 1.; return count; }
`;
    expect(said(before, after, files)).toContain('2  the same\n   1  new');
  });
});

describe('a declaration of an imported file', () => {
  const main = `import { add, put } from './lib.shade';
function f(x: f32) { add(x); put(x); }
`;
  const lib = `export declare const o: storage<array<f32>, "read_write">;
let k: f32 = 2.;
export function add(x: f32) { k += x; }
export function put(x: f32) { o[0] = x; }
`;
  const against = (edit: string) => {
    const before = {
      '/p/a.shade.ts': shader(main),
      '/p/lib.shade.ts': shader(lib),
    };
    const saved = runCommand(['results', '--format', 'json', 'a.shade.ts'], before).stdout;
    return runCommand(['results', '--against', 'b.json', 'a.shade.ts'], {
      ...before,
      '/p/lib.shade.ts': shader(edit),
      '/p/b.json': saved,
    }).stdout;
  };

  it('is compared from its own initial value', () => {
    expect(against(lib.replace('= 2.', '= 3.'))).toContain('2  differs');
  });

  it('is shown by its name alone when one declaration has that name', () => {
    expect(against(lib.replace('o[0] = x', 'o[0] = x * 2.'))).toMatch(/before +o\[0\] /);
  });
});

describe('saved inputs that no longer fit', () => {
  const body = `class P { k: f32; old: f32; }
declare const p: uniform<P>;
function f(x: f32): f32 { return x * p.k; }
`;

  it('keep the fields that fit', () => {
    const after = body.replace(' old: f32;', '');
    const ran = fromSaved(body, { bindings: { p: { k: 3, old: 1 } } }, after);
    expect(ran.stdout).toContain(same(1));
  });

  it('do not run a function on trial values in their place', () => {
    const before = `function f(x: array<f32, 2>): f32 { return x[0]; }\n`;
    const saved = JSON.parse(withInputs(before, { args: { f: [[[1, 2]]] } }).stdout);
    saved.inputs.args.f = [[[1, 2, 3]]];
    const ran = runCommand(['results', '--against', 'b.json', 'a.shade.ts'], {
      '/p/a.shade.ts': shader(before),
      '/p/b.json': JSON.stringify(saved),
    });
    expect(ran.stdout).toContain('1  not compared, an input changed');
    expect(ran.stdout).toContain('the saved inputs do not fit');
  });
});

describe('several functions with one name', () => {
  const body = `function ap(g: (x: f32) => f32, x: f32): f32 { return g(x); }
function f(x: f32): f32 { return ap((y) => y * 2., x) + ap((y) => y * 3., x); }
`;

  it('pair by identical results, so another order is no difference', () => {
    const out = edited(body, 'y * 2., x) + ap((y) => y * 3.', 'y * 3., x) + ap((y) => y * 2.');
    expect(out).toContain(same(5));
  });

  it('are named as not compared when nothing tells them apart', () => {
    const out = edited(body, 'y * 2., x) + ap((y) => y * 3.', 'y * 4., x) + ap((y) => y * 5.');
    expect(out).toContain('several functions have this name');
  });

  it('pair an instance of a generic when another instance is added', () => {
    const generic = `function g<T>(v: T): T { return v; }
function f(x: f32): f32 { return g(x); }
`;
    const out = edited(generic, 'return g(x);', 'return g(x) + g(vec2(x)).x - x;');
    expect(out).not.toContain('gone');
    expect(out).toMatch(/1 {2}new/);
  });
});

describe('the names that the author wrote', () => {
  it('shows the object of a method as this', () => {
    const body = `class A { v: f32; m(x: f32): f32 { return this.v * x; } }\n`;
    expect(edited(body, 'this.v * x', 'this.v * x * 2.')).toMatch(/this +\{ v: /);
  });

  it('keeps a parameter that the author called self_', () => {
    const body = `function f(self_: f32): f32 { return self_ * 2.; }\n`;
    expect(edited(body, '2.', '3.')).toMatch(/\n +self_ +[\d.-]+/);
  });
});

describe('--inputs values that do not fit', () => {
  const entry = `@fragment function fs(t: location<0, f32>): location<0, vec4> { return vec4(t); }\n`;
  const compute = `@compute([4]) function m(i: builtin<"global_invocation_id">) {}\n`;
  const helper = `function h(x: i32, y: vec2u): i32 { return x + i32(y.x); }\n`;
  const atomic = `class S { n: atomic<u32>; }
declare const s: storage<S, "read_write">;
function f(): u32 { return atomicLoad(s.n); }
`;

  it('each give a problem and the exit status 2', () => {
    const cases: readonly (readonly [string, unknown, string])[] = [
      [entry, { invocations: { fs: [{ inputs: null }] } }, '"inputs" takes an object'],
      [entry, { invocations: { fs: [{ inputs: 5 }] } }, '"inputs" takes an object'],
      [helper, { args: { h: [[5e9, [1, 2]]] } }, 'outside the range of i32'],
      [helper, { args: { h: [[1, [1.5, 2]]] } }, 'expected an integer u32'],
      [compute, { invocations: { m: [{ global_invocation_id: [5e9, 0, 0] }] } }, 'range of u32'],
      [atomic, { bindings: { s: { n: -5 } } }, '"bindings".s.n'],
    ];
    for (const [body, inputs, problem] of cases) {
      const ran = withInputs(body, inputs);
      expect(ran.status).toBe(2);
      expect(ran.stderr).toContain(problem);
    }
  });

  it('take a number for an atomic', () => {
    const ran = withInputs(atomic, { bindings: { s: { n: 5 } } });
    expect(ran.stderr).toBe('');
    expect(JSON.parse(ran.stdout).files[0].functions[0].runs[0].r).toEqual([5]);
  });

  it('take a member of a union', () => {
    const body = `class A { kind: "a"; r: f32; }
class B { kind: "b"; s: f32; }
function f(u: A | B): f32 { if (u.kind === "a") { return u.r; } return u.s * 2.; }
`;
    const ran = withInputs(body, { args: { f: [[{ s: 4 }]] } });
    expect(JSON.parse(ran.stdout).files[0].functions[0].runs[0].r).toEqual([8]);
    expect(withInputs(body, { args: { f: [[{ z: 4 }]] } }).stderr).toContain('expected A | B');
  });
});

describe('small and failed differences', () => {
  it('shows 0 against -0 as the sign of 0', () => {
    const body = `function f(x: f32): f32 { return 0. - x; }\n`;
    expect(edited(body, '0. - x', '-x')).toContain('the sign of 0');
  });

  it('gives a difference when one side fails each run and the other is all NaN', () => {
    const fails = `function f(x: f32): f32 {
  let s = 0.;
  for (let i = 0; i < 200000; i++) { s += x; }
  return s;
}
`;
    const nan = `function f(x: f32): f32 { let z = 0.; return z / z; }\n`;
    expect(said(fails, nan)).toContain('1  differs');
  });

  it('does not compare a function that only writes a renamed binding', () => {
    const body = `declare const o: storage<array<f32>, "read_write">;
function m(x: f32) { o[0] = x; }
`;
    const out = said(body, body.replace(/\bo\b/g, 'out2'));
    expect(out).toContain('the type or the name of o changed');
  });
});

describe('a default that changed', () => {
  const body = `const K = 2.;
function g(x: f32, k: f32 = 2.): f32 { return x * k; }
function h(x: f32, k: f32 = K): f32 { return x * k; }
class A { v: f32; m(x: f32, k: f32 = 2.): f32 { return x * k * this.v; } }
`;

  it.each([
    ['k: f32 = 2.): f32 { return x * k; }', 'k: f32 = 3.): f32 { return x * k; }', 'g'],
    ['const K = 2.', 'const K = 3.', 'h'],
    [
      'k: f32 = 2.): f32 { return x * k * this.v',
      'k: f32 = 3.): f32 { return x * k * this.v',
      'A.m',
    ],
    ['k: f32 = K', 'k: f32', 'h'],
  ])('is not checked, after %s becomes %s', (from, to, name) => {
    const out = edited(body, from, to);
    expect(out).toContain('2  the same\n   1  not checked');
    expect(out).toMatch(
      new RegExp(
        `${name.replace('.', '\\.')} +the default of k changed, and a run gives every argument`,
      ),
    );
  });

  it.each([
    ['class B { static K = 2.; }', 'B.K'],
    ['namespace N { export const K = 2.; }', 'N.K'],
  ])('is not checked for a default that reads %s', (declaration, read) => {
    const source = `${declaration}\nfunction g(x: f32, k: f32 = ${read}): f32 { return x * k; }\n`;
    expect(edited(source, 'K = 2.', 'K = 3.')).toContain('the default of k changed');
  });

  it('takes a number by its value and leaves out comments', () => {
    expect(
      edited(
        body,
        'k: f32 = 2.): f32 { return x * k; }',
        'k: f32 = /* two */ 2.0): f32 { return x * k; }',
      ),
    ).toContain(same(3));
  });
});

describe('field initializers of a class that nothing uses', () => {
  it.each([
    ['class G<T> { v: T; k: f32 = 1.; }', 'G'],
    ['abstract class P { k: f32 = 1.; }', 'P'],
  ])('lists %s as not checked', (declaration, name) => {
    const body = `${declaration}\nfunction f(x: f32): f32 { return x; }\n`;
    const out = edited(body, '= 1.', '= 2.');
    expect(out).toContain('1  the same\n   1  not checked');
    expect(out).toContain(`new ${name}`);
  });

  it.each([
    'const g = new G<f32>(); return x + g.k;',
    'const g: G<f32> = { v: x, k: 2. }; return x + g.k;',
  ])('lists no class that %s uses as not checked', (use) => {
    const body = `class G<T> { v: T; k: f32 = 1.; }\nfunction f(x: f32): f32 { ${use} }\n`;
    expect(said(body, body)).not.toContain('not checked');
  });

  it('lists no base of a class that the program makes', () => {
    const body = `abstract class P { k: f32 = 1.; }
class Q extends P {}
function f(x: f32): f32 { const q = new Q(); return x + q.k; }
`;
    expect(said(body, body)).not.toContain('not checked');
  });
});

describe('an arrow function of a class field', () => {
  it('runs, and is not listed as not checked too', () => {
    const body = `class A { v: f32; f = (x: f32): f32 => x * this.v; static g = (x: f32): f32 => x * 2.; }\n`;
    expect(said(body, body)).toContain(same(2));
  });
});

describe('variables of the same name in two imported files', () => {
  const files = {
    '/p/lib1.shade.ts': shader(
      `let n: f32 = 0.;\nexport function one(): f32 { n += 1.; return n; }\n`,
    ),
    '/p/lib2.shade.ts': shader(
      `let n: f32 = 0.;\nexport function two(): f32 { n += 2.; return n; }\n`,
    ),
    '/p/a.shade.ts': shader(
      `import { one } from './lib1.shade';\nfunction f(): f32 { return one(); }\n`,
    ),
    '/p/c.shade.ts': shader(
      `import { two } from './lib2.shade';\nfunction h(): f32 { return two(); }\n`,
    ),
  };

  it.each([[['c.shade.ts']], [['c.shade.ts', 'a.shade.ts']]])(
    'are named by the program alone, for a comparison of %j',
    (given) => {
      const saved = runCommand(['results', '--format', 'json', 'a.shade.ts', 'c.shade.ts'], files);
      const ran = runCommand(['results', '--against', 'b.json', ...given], {
        ...files,
        '/p/b.json': saved.stdout,
      });
      expect(ran.stderr).toBe('');
      expect(ran.stdout).not.toContain('an input changed');
    },
  );
});

describe('a declaration that an edit adds, moves or removes', () => {
  it.each(['let k: f32 = 0.;\n', 'let k: f32 = 5.;\n'])(
    'gives a difference for a write to a new variable, after %s',
    (declaration) => {
      const body = `function f(x: f32): f32 { return x * 2.; }\n`;
      const out = said(body, `${declaration}function f(x: f32): f32 { k = x; return x * 2.; }\n`);
      expect(out).toContain('1  differs');
      expect(out).toContain('before  no variable k');
    },
  );

  it('compares a binding that moved to an imported file', () => {
    const lib = { '/p/lib.shade.ts': shader('export declare const post: uniform<f32>;\n') };
    const after = `import { post } from './lib.shade';\nfunction f(x: f32): f32 { return x * post; }\n`;
    const out = said(
      `declare const post: uniform<f32>;\nfunction f(x: f32): f32 { return x * post; }\n`,
      after,
      lib,
    );
    expect(out).toContain(same(1));
  });

  it.each(['declare const k: uniform<f32>;', 'let k: f32 = 1.;'])(
    'compares a function whose dead read of %s goes with the declaration',
    (declaration) => {
      const after = `function f(x: f32): f32 { return x * 2.; }\n`;
      const before = `${declaration}\nfunction f(x: f32): f32 { const dead = k; return x * 2.; }\n`;
      expect(said(before, after)).toContain(same(1));
    },
  );
});

describe('a result whose fields changed', () => {
  it('shows the old fields before', () => {
    const before = `class P { p: f32; }\nfunction f(x: f32): P { return { p: x }; }\n`;
    const out = said(before, `class P { r: f32; }\nfunction f(x: f32): P { return { r: x }; }\n`);
    expect(out).toMatch(/before +\{ p: \S+ \}\n +after +\{ r: \S+ \}/);
  });

  it('shows null for a value that was absent', () => {
    const body = `class A { r: f32 | null; }\nfunction f(a: A, x: f32) { a.r = null; }\n`;
    expect(edited(body, 'a.r = null', 'a.r = x')).toMatch(/before +a\.r null\n +after +a\.r \S+/);
  });
});

describe('a saved file that was changed by hand', () => {
  const body = shader(`function f(x: f32): f32 { return x; }\n`);
  interface Saved {
    inputs: unknown;
    files: { functions: { labels?: unknown; runs: { r: unknown[] }[] }[] }[];
  }
  const changed = (change: (saved: Saved) => void) => {
    const saved = JSON.parse(savedResults(body)) as Saved;
    change(saved);
    return runCommand(['results', '--against', 'b.json', 'a.shade.ts'], {
      '/p/a.shade.ts': body,
      '/p/b.json': JSON.stringify(saved),
    });
  };

  it.each<[string, (saved: Saved) => void]>([
    ['bindings that are no object', (s) => (s.inputs = { bindings: 5 })],
    ['args that are null', (s) => (s.inputs = { args: null })],
    ['an unknown key of the inputs', (s) => (s.inputs = { other: {} })],
    ['a run with a value too many', (s) => s.files[0]!.functions[0]!.runs[0]!.r.push(1)],
    ['a record without labels', (s) => delete s.files[0]!.functions[0]!.labels],
  ])('is refused for %s', (_, change) => {
    const ran = changed(change);
    expect(ran.status).toBe(2);
    expect(ran.stderr).toContain('lacks a value that the comparison needs');
  });

  it('is taken when nothing is wrong', () => {
    expect(changed(() => {}).status).toBe(0);
  });
});
