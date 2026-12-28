// Verifies: Rule 8.17 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse } from '../../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptModule } from '../../../../testing/typescript-value.js';

const HEAD = `"use typeshade";
type F = (a: f32) => f32;
function f(a: f32): f32 { return a; }
function h(a: f32): f32 { return a + 1.; }
`;
const M = 'static m(a: f32): f32 { return a; }';
const A = `class A { ${M} }\n`;
const ENTRY = '@fragment export function fs(): vec4 { return vec4(run(), 0., 0., 1.); }\n';

const program = (decls: string, expression: string, before = ''): string =>
  `${HEAD}${decls}
export function run(): f32 { ${before} if (${expression}) { return 1.; } return 0.; }
${ENTRY}`;

const holds = (decls: string, expression: string, want: boolean, before = ''): void => {
  takesAsTypeScript(program(decls, expression, before), 'run', [], want ? 1 : 0);
};

const F = '(p1: f32) => f32';
const unsupported = (why: string): string =>
  `Cannot === ${F}: ${why}. Comparing it is not supported yet (change 0221). Compare with a ` +
  `function declared at the top of the file.`;
const accessor = (name: string): string =>
  unsupported(
    `"${name}" reads a getter or a setter, and the compiler does not compare what one gives`,
  );
const early = (name: string): string =>
  `"${name}" is read before its declaration. Declare it above this line.`;

describe('a static accessor is not read past to another member', () => {
  const getter = `${A}class B extends A { static get m(): F { return h; } }`;
  const refused = (decls: string, expression: string, name: string, before = ''): void => {
    bothRefuse(program(decls, expression, before), 'TS8002', accessor(name));
  };
  it('a getter that hides an inherited method, read in each way', () => {
    refused(getter, 'B.m === A.m', 'B.m');
    refused(getter, 'B.m === h', 'B.m');
    refused(`${getter}\nclass C extends B {}`, 'C.m === A.m', 'C.m');
    refused(getter, 'x === A.m', 'B.m', 'const x = B.m;');
  });
  it('a getter that hides nothing gives its function', () => {
    const plain = 'class S { static get g(): F { return f; } }\nclass T extends S {}';
    holds(plain, 'S.g === f', true);
    holds(plain, 'S.g === h', false);
    holds(plain, 'T.g === S.g', true);
  });
  it('a getter that overrides a getter gives its own function', () => {
    const two = `class S { static get g(): F { return f; } }
class T extends S { static get g(): F { return h; } }
class U extends T {}`;
    holds(two, 'T.g === h', true);
    holds(two, 'T.g === S.g', false);
    holds(two, 'U.g === T.g', true);
  });
  it('a setter with no getter', () => {
    refused(`${A}class B extends A { static set m(v: F) {} }`, 'B.m === A.m', 'B.m');
  });
  it('this.m in an inherited static method', () => {
    refused(
      `class A { ${M} static t(): f32 { if (this.m === h) { return 1.; } return 0.; } }
class B extends A { static get m(): F { return h; } }`,
      'B.t() === 1.',
      'this.m',
    );
  });
});

describe('the nearest static declaration is the one that is compared', () => {
  const hides = `class A { static m: F = f; }\nclass B extends A { ${M} }`;
  it('a method that hides a field', () => {
    holds(hides, 'B.m === f', false);
    holds(hides, 'B.m === A.m', false);
    holds(`${hides}\nclass C extends B {}`, 'C.m === f', false);
  });
  it('this.m, where the method of the subclass hides the field', () => {
    holds(
      `class A { static m: F = f; static t(): f32 { if (this.m === f) { return 1.; } return 0.; } }
class B extends A { ${M} }`,
      'B.t() === 1.',
      false,
    );
  });
  it('an arrow function on a field that hides a field', () => {
    holds(
      'class A { static m: F = f; }\nclass B extends A { static m: F = (a) => a; }',
      'B.m === f',
      false,
    );
  });
  it('an export of a namespace merged with a subclass', () => {
    const merged = `${A}class B extends A {}\nnamespace B { export const m = h; }`;
    holds(merged, 'B.m === h', true);
    holds(merged, 'B.m === A.m', false);
    holds(`${merged}\nconst C = B.m === h;`, 'C', true);
  });
});

describe('a name of a namespace reads the member TypeScript reads', () => {
  const twice = 'namespace N { const q = f; }\nnamespace N { export const q = h; }';
  it('only an exported member answers N.q from outside', () => {
    holds(twice, 'N.q === f', false);
    holds(`${twice}\nconst C = N.q === f;`, 'C', false);
  });
  it('a namespace twenty levels deep takes no longer than its text', () => {
    const levels = Array.from({ length: 20 }, (_, i) => `N${String(i)}`);
    const inner = 'export function p(a: f32): f32 { return a; }';
    const nested = levels.reduceRight((body, n) => `export namespace ${n} { ${body} }`, inner);
    const start = performance.now();
    holds(nested, `${levels.join('.')}.p === f`, false);
    expect(performance.now() - start).toBeLessThan(5000);
  });
  it('a bare name reads the member of its own block', () => {
    holds(
      `namespace N { const q = f; export function u(): bool { return q === f; } }
namespace N { export const q = h; export function w(): bool { return q === h; } }`,
      'N.u() && N.w()',
      true,
    );
  });
});

describe('a read before the declaration is refused', () => {
  const refused = (decls: string, name: string, editorOnly: readonly number[] = []): void => {
    const source = program(decls, 'C');
    const want = `typeshade TS8022: ${early(name)}`;
    const halves = bothHalves(source);
    expect(halves.compiler).toEqual([want]);
    const others = halves.editor.filter((line) => line !== want);
    expect(halves.editor).toContain(want);
    expect(others.map((line) => Number(line.split(/[ :]/)[1]))).toEqual([...editorOnly]);
  };
  it('a constant, a member of a namespace, and a constant that reads one early', () => {
    refused('const C = g === f;\nconst g = f;', 'g');
    refused('const k = g;\nconst g = f;\nconst C = k === f;', 'g');
    refused(
      'const C = N.p === N.p;\nnamespace N { export function p(a: f32): f32 { return a; } }',
      'N.p',
    );
    refused('namespace N { export const c = q === f; const q = f; }\nconst C = N.c;', 'q');
  });
  it('a class, and a static field', () => {
    refused(`const C = A.m === A.m;\n${A}`, 'A', [2449]);
    refused('const C = A.g === f;\nclass A { static g: F = f; }', 'A');
    refused('class D { static b = D.g === f; static g: F = f; }\nconst C = D.b;', 'D.g', [2729]);
    refused('class D { static b = g === f; }\nconst g = f;\nconst C = D.b;', 'g');
  });
  it('is where JavaScript throws or reads no value yet', () => {
    const source = program('const C = g === f;\nconst g = f;', 'C');
    expect(() => typescriptModule(source)['run']!()).toThrow(ReferenceError);
  });
  it('a function declaration is hoisted', () => {
    holds('const C = g === g;\nfunction g(a: f32): f32 { return a; }', 'C', true);
    holds(
      'namespace N { export const c = p === p; export function p(a: f32): f32 { return a; } }',
      'N.c',
      true,
    );
  });
  it('a body reads a later constant', () => {
    holds('export function z(): bool { return g === f; }\nconst g = f;', 'z()', true);
  });
});

describe('a side that runs code beside a function, in a loop condition', () => {
  const mk =
    'function mk(k: f32): F | undefined { let r: F | undefined; if (k < 2.) { r = f; } return r; }';
  it('is taken on either side', () => {
    const loop = (condition: string): void => {
      const before = `let n = 0.; while (${condition}) { n += 1.; }`;
      holds(mk, 'n === 2.', true, before);
    };
    loop('mk(n) === f');
    loop('f === mk(n)');
    holds(
      mk,
      'n === 2.',
      true,
      'let n = 0.; for (let i = 0.; mk(i) !== h && i < 2.; i++) { n += 1.; }',
    );
  });
});
