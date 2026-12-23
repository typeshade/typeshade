import type { LinkedProgram } from './types.js';

export type Files = Readonly<Record<string, string>>;

export function observed(linked: LinkedProgram): unknown {
  const starts = [...linked.source.matchAll(/[A-Za-z_]\w*/g)];
  const maps = starts.map((match) => {
    const found = linked.map(match.index, match.index + match[0].length);
    return found && [found.file.name, found.start, found.end];
  });
  return {
    fatal: linked.fatal,
    diagnostics: linked.diagnostics,
    fileName: linked.fileName,
    source: linked.source,
    files: linked.files.map((f) => [f.name, f.kept]),
    exports: linked.exports,
    silenced: linked.silenced,
    readFiles: linked.readFiles,
    maps,
  };
}

const D = '"use typeshade";\n';
const shader = (main: string, others: Files): Files => ({
  '/w/main.shade.ts': D + main,
  ...Object.fromEntries(
    Object.entries(others).map(([name, text]) => [
      `/w/${name}`,
      name.endsWith('.shade.ts') ? D + text : text,
    ]),
  ),
});

export const PROGRAMS: Readonly<Record<string, Files>> = {
  namespaceCycle: shader(
    'import * as B from "./b.shade.ts";\nimport { bb } from "./b.shade.ts";\nexport function f(uv: vec2): f32 { return bb(uv.x); }\n',
    {
      'b.shade.ts':
        'import * as C from "./c.shade.ts";\nexport const one = 1.;\nexport function bb(a: f32): f32 { return C.cc(a) + C.two; }\nexport { C };\n',
      'c.shade.ts':
        'import * as B from "./b.shade.ts";\nexport const two = 2.;\nexport function cc(a: f32): f32 { return a + B.one; }\nexport { B };\n',
    },
  ),
  aliasInABlock: shader(
    'import * as L from "./b.shade.ts";\nexport function f(a: f32): f32 { { import x = L.k; } let x = a; return x; }\n',
    { 'b.shade.ts': 'export const k = 1.;\n' },
  ),
  aliasOverAParameter: shader(
    'import * as L from "./b.shade.ts";\nexport function f(x: f32): f32 { { export import x = L.nope; } return x; }\n',
    { 'b.shade.ts': 'export const k = 1.;\n' },
  ),
  importInABlock: shader(
    'import * as L from "./b.shade.ts";\nexport function f(a: f32): f32 { { import * as x from "./b.shade.ts"; } var x = a; return x + L.k; }\n',
    { 'b.shade.ts': 'export const k = 1.;\n' },
  ),
  exportInABlock: shader(
    'import * as L from "./b.shade.ts";\nexport function f(a: f32): f32 { { export { L as x }; } var x = a; return x + L.k; }\n',
    { 'b.shade.ts': 'export const k = 1.;\n' },
  ),
  augmentation: shader(
    'import { k } from "./c.shade.ts";\nimport { p } from "./b.shade.ts";\nexport function f(a: f32): f32 { return a + k; }\n',
    {
      'b.shade.ts':
        'import * as M from "./c.shade.ts";\ndeclare module "./c.shade.ts" { export default y; const z: typeof x.M; const q: typeof M; }\nexport function p(): f32 { return 1.; }\n',
      'c.shade.ts': 'export const k = 1.;\n',
    },
  ),
  twoDefaults: shader(
    'import { h } from "./c.shade.ts";\nfunction L(): f32 { return 2.; }\nexport function f(a: f32): f32 { return a + L() + h(); }\n',
    {
      'c.shade.ts':
        'namespace N { export default function M(q: f32): f32; export default function L(q: f32): f32 { return q; } export function g(q: f32): f32 { return q; } }\nexport function h(): f32 { return N.g(1.); }\n',
    },
  ),
  wideSpace: shader(
    'import { k } from "./b.shade.ts";\nexport function f(x: f32): f32 { { export\u200b{ k as x }; } return x + k; }\n',
    { 'b.shade.ts': 'export const k = 1.;\n' },
  ),
  heritage: shader(
    'import { g } from "./b.shade.ts";\nexport function f(a: f32): f32 { return g(a); }\n',
    {
      'b.shade.ts':
        'import * as L from "./c.shade.ts";\nexport function g(L: f32): f32 { class C extends L.K { } class D extends L.nope { } return L; }\n',
      'c.shade.ts': 'export class K { }\n',
    },
  ),
  clash: shader(
    'import { a } from "./b.shade.ts";\nfunction h(): f32 { return 1.; }\nexport function f(x: f32): f32 { const q = h(); return a(x) + q; }\n',
    {
      'b.shade.ts':
        'function h(): f32 { return 2.; }\nexport function a(x: f32): f32 { let q = h(); return x + q; }\n',
    },
  ),
  hidden: shader(
    'import { h } from "./b.shade.ts";\nexport function f(a: f32): f32 { const b_h = h(); { const h = a; return h + b_h; } }\nfunction g(): f32 { return 1.; }\n',
    { 'b.shade.ts': 'export function h(): f32 { const g = 2.; return g; }\n' },
  ),
  respelled: shader(
    'import { x as y } from "./b.shade.ts";\nimport { p } from "./c.shade.ts";\nexport function f(x: f32): f32 { const y2 = y(); return x + y2 + p(x); }\n',
    {
      'b.shade.ts': 'export function x(): f32 { return 1.; }\n',
      'c.shade.ts':
        'function x(y: f32): f32 { return y; }\nexport function p(y: f32): f32 { const o = { x, y }; const { x: z, y: w } = o; return x(w) + z(y); }\n',
    },
  ),
  defaults: shader(
    'import { n } from "./b.shade.ts";\nconst k = 3.;\nexport function f(a: f32 = k, b = (k: f32) => k + n): f32 { return a + b(n) + k; }\n',
    { 'b.shade.ts': 'export const n = 1.;\nconst k = n;\nexport const m = k;\n' },
  ),
  closures: shader(
    'import { s } from "./b.shade.ts";\nfunction t(): f32 { return 0.; }\nexport function f(s2: f32): f32 { const t = (u: f32) => { const v = u + s2; return (w: f32) => v + w + s(); }; return t(1.)(2.); }\n',
    {
      'b.shade.ts': 'function t(): f32 { return 4.; }\nexport function s(): f32 { return t(); }\n',
    },
  ),
  stageCall: shader(
    'import { v } from "./b.shade.ts";\nfunction uv(): f32 { return 0.; }\nexport const fs = fragment((i: vec2) => { const uv = i.x; const { y } = i; return vec4(uv, y, v(), 1.); });\n',
    {
      'b.shade.ts':
        'function uv(): f32 { return 1.; }\nexport function v(): f32 { return uv(); }\n',
    },
  ),
  classes: shader(
    'import { g, T } from "./b.shade.ts";\nclass C { g: f32 = 1.; m(g2: f32): f32 { return this.g + g2 + g(); } static s(g: T): f32 { return g.g; } }\nexport function f(c: C): f32 { return c.m(C.s(c)); }\n',
    { 'b.shade.ts': 'export interface T { g: f32 }\nexport function g(): f32 { return 1.; }\n' },
  ),
  namespaces: shader(
    'import * as L from "./b.shade.ts";\nimport { M } from "./c.shade.ts";\nimport { O as P } from "./c.shade.ts";\nnamespace N { export const one = 1.; export const two = one + L.one; }\nexport function f(a: L.S): f32 { return a.q + N.two + L.one + L.g() + M.one + P.g() + L.missing + L.one; }\nexport function h(): f32 { return L; }\n',
    {
      'b.shade.ts':
        'export const one = 1.;\nexport interface S { q: f32 }\nexport function g(): f32 { return one; }\n',
      'c.shade.ts':
        'export * as M from "./b.shade.ts";\nimport * as Q from "./b.shade.ts";\nexport { Q as O };\nnamespace N { export const one = 2.; }\nexport const z = N.one;\n',
    },
  ),
  stars: shader('export * from "./b.shade.ts";\n', {
    'b.shade.ts': 'export * from "./c.shade.ts";\nexport { c as d } from "./c.shade.ts";\n',
    'c.shade.ts': 'export function c(): f32 { const d = 1.; return d; }\n',
  }),
  types: shader(
    'import type { S } from "./b.shade.ts";\nimport { N, E } from "./b.shade.ts";\nexport function f(a: array<f32, N>, s: S): f32 { const b: array<f32, E.two> = a; const t: typeof s = s; return b[0] + t.q + E.one; }\n',
    {
      'b.shade.ts':
        'export const N = 4;\nexport enum E { one = 1, two = one + 1 }\nexport interface S { q: f32 }\n',
    },
  ),
  typeOfLocal: shader(
    'import { a } from "./b.shade.ts";\nexport function f(a2: f32): f32 { const q = a2; type Q = typeof q; const r: Q = q; return r + a(); }\n',
    { 'b.shade.ts': 'const q = 1.;\nexport function a(): f32 { return q; }\n' },
  ),
  statements: shader(
    'import { e, i } from "./b.shade.ts";\nexport function f(n: f32): f32 { let t = 0.; for (let i = 0; i < n; i++) { t += i; } try { throw n; } catch (e) { t += e; } const g = function e(n: f32): f32 { return e(n) + arguments.length; }; switch (n) { case 1: { const i = n; t += i; } } if (n > 0.) { var v = 1.; } else { t += v; } return t + e + i + g(n) + v; }\n',
    { 'b.shade.ts': 'export const e = 1.;\nexport const i = 2.;\nexport const t = 3.;\n' },
  ),
  topBlocks: shader(
    'import { a } from "./b.shade.ts";\n{ const a2 = a; var q = a2; }\nif (a > 0) { let z = a; z; }\nexport function f(): f32 { return q + a; }\n',
    { 'b.shade.ts': 'export const a = 1.;\nconst q = 2.;\nconst z = 3.;\n' },
  ),
  hoistedInTopBlock: shader(
    'import { g } from "./b.shade.ts";\nconst q = 1.;\nexport function f(): f32 { return q + g(); }\n',
    {
      'b.shade.ts':
        'function q(): f32 { return 1.; }\n{ var q = 2.; q; }\nexport function g(): f32 { return q(); }\n',
    },
  ),
  computedName: shader(
    'import { g } from "./b.shade.ts";\nconst k = 1.;\nexport function f(): f32 { return k + g(); }\n',
    {
      'b.shade.ts':
        'const k = 2.;\nexport function g(): f32 { class C { [k + 1.](k: f32) { return k; } } return 1.; }\n',
    },
  ),
  insideVariable: shader(
    'import { x } from "./b.shade.ts";\nconst x2 = 1.;\nexport const g = (p: f32) => { const x2 = p; for (const p2 of [p]) { x2 + p2; } return x2 + x; };\n',
    { 'b.shade.ts': 'export const x = 1.;\nconst x2 = 2.;\nexport const y = x2;\n' },
  ),
  plain: shader(
    'import { K, T } from "./k";\nimport * as P from "./k";\nimport { gone } from "./k";\nexport { K };\nexport function f(a: f32): f32 { const K2 = K; { const T = a; T; } return K2 + T.x + P.K + gone + K; }\n',
    { 'k.ts': 'export const K = 2;\nexport const T = { x: -1 };\n' },
  ),
  dead: shader(
    'import d, { a, nope } from "./b.shade.ts";\nimport { z } from "./missing.shade.ts";\nimport "./b.shade.ts";\nexport { nope, d };\nexport function f(a2: f32): f32 { return a() + nope + z + d + a2; }\n',
    {
      'b.shade.ts':
        'export function a(): f32 { return 1.; }\nexport { gone } from "./c.shade.ts";\n',
      'c.shade.ts': '',
    },
  ),
  entryExports: shader(
    'import { a } from "./b.shade.ts";\nexport { a as b };\nexport const { p, q: [r] } = a();\nexport default function d(): f32 { return 1.; }\nexport function f(x: f32): f32;\nexport function f(x: f32): f32 { return x; }\nfunction m(): f32 { return 1.; }\nexport { m as n, d as e };\n',
    {
      'b.shade.ts':
        'export function a(): f32 { return 1.; }\nfunction m(): f32 { return 2.; }\nexport const p = m();\n',
    },
  ),
};

const NAMES = ['a', 'b', 'x', 'N'] as const;

export function generated(seed: number): Files {
  let state = seed + 1;
  const below = (n: number): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state >>> 16) % n;
  };
  const pick = <T>(list: readonly T[]): T => list[below(list.length)]!;
  const name = (): string => pick(NAMES);

  const atom = (): string =>
    pick([
      name,
      name,
      name,
      () => `${name()}.${name()}`,
      () => `${name()}(${name()})`,
      () => '1.',
    ])();
  const expression = (depth: number): string => {
    if (depth > 1) return atom();
    return pick([
      atom,
      atom,
      () => `${expression(depth + 1)} + ${expression(depth + 1)}`,
      () => `((${name()}: f32) => ${expression(depth + 1)})(${atom()})`,
      () => `({ ${name()} }).${name()}`,
      () => `({ ${name()}: ${expression(depth + 1)} })`,
    ])();
  };
  const statement = (depth: number): string => {
    const nested = (): string => (depth > 1 ? `${name()};` : statement(depth + 1));
    return pick([
      () => `const ${name()} = ${expression(0)};`,
      () => `let ${name()}: array<f32, ${name()}> = ${atom()};`,
      () => `var ${name()} = ${atom()};`,
      () => `const { ${name()}: ${name()}, ${name()} = ${atom()} } = ${atom()};`,
      () => `${expression(0)};`,
      () => `${name()} = ${expression(0)};`,
      () => `{ ${nested()} ${nested()} }`,
      () => `if (${atom()}) { ${nested()} }`,
      () => `for (let ${name()} = 0; ${atom()}; ) { ${nested()} }`,
      () => `try { ${nested()} } catch (${name()}) { ${nested()} }`,
      () => `function ${name()}(${name()}: f32): f32 { ${nested()} return ${atom()}; }`,
      () => `const ${name()}: typeof ${name()} = ${atom()};`,
      () => `{ import ${name()} = ${name()}.${name()}; }`,
      () => `class ${name()} extends ${name()}.${name()} { }`,
    ])();
  };
  const body = (): string =>
    `${Array.from({ length: 1 + below(3) }, () => statement(0)).join(' ')} return ${expression(0)};`;
  const declaration = (): string => {
    const exported = pick(['export ', 'export ', '']);
    return (
      exported +
      pick([
        () => `function ${name()}(${name()}: f32, ${name()} = ${atom()}): f32 { ${body()} }`,
        () => `function ${name()}(${name()}: ${name()}): f32 { ${body()} }`,
        () => `const ${name()} = ${expression(0)};`,
        () => `const ${name()} = (${name()}: f32) => { ${body()} };`,
        () => `class ${name()} { ${name()}: f32 = ${atom()}; m(${name()}: f32) { ${body()} } }`,
        () => `namespace ${name()} { export const ${name()} = ${atom()}; }`,
        () => `interface ${name()} { ${name()}: ${name()} }`,
      ])()
    );
  };
  const imports = (from: readonly string[]): string =>
    from
      .map((file) =>
        pick([
          () => `import { ${name()} } from "./${file}";`,
          () => `import { ${name()}, ${name()} as ${name()} } from "./${file}";`,
          () => `import * as ${name()} from "./${file}";`,
          () => `export * as ${name()} from "./${file}";`,
          () => `export * from "./${file}";`,
          () => `import type { ${name()} } from "./${file}";`,
          () => `export { ${name()} as ${name()} } from "./${file}";`,
        ])(),
      )
      .join('\n');
  const module = (from: readonly string[]): string => {
    const own = Array.from({ length: 1 + below(3) }, declaration).join('\n');
    const list = pick(['', '', `\nexport { ${name()} as ${name()} };`, `\nexport { ${name()} };`]);
    return `${imports(from)}\n${own}${list}\n`;
  };
  if (seed % 3 === 0) {
    const [main, b, c] = ['main.shade.ts', 'b.shade.ts', 'c.shade.ts'] as const;
    const back = (from: readonly string[]): string => module(from.filter(() => below(3) > 0));
    return shader(module([b, c]), { [b]: back([c, main, b]), [c]: back([b, main]) });
  }
  const three = below(2) === 1;
  return shader(module(three ? ['b.shade.ts', 'c.shade.ts'] : ['b.shade.ts']), {
    'b.shade.ts': module(three ? ['c.shade.ts'] : []),
    'c.shade.ts': module([]),
  });
}
