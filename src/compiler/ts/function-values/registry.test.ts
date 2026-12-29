// Verifies: Rule 8.17 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import { fragmentProgram, takesAsTypeScript } from '../../../testing/typescript-value.js';
import { compile } from '../compile.js';
import { hostFace } from '../host-face.js';
import { compileModule } from '../../../core/oracle.js';
import { emitModule } from '../../../core/backends/wgsl.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { arrayT, f32T, structT, vec2fT, voidT } from '../../../core/ir/types.js';
import { collectionKeyT, keyTypeT, recordT } from '../key-types.js';
import { optionalT } from '../optional.js';
import { inTypeNameRun } from '../type-names/run-table.js';
import { unionT } from '../union/registry.js';
import { functionValueT, type FunctionSignature } from './registry.js';

const entry = (body: string) =>
  `@fragment export function fs(): vec4 { ${body} return vec4(a, 0., 0., 1.); }`;
const holding = `"use typeshade";
type F = (y: f32) => f32;
function mk(z: f32): F { return (y: f32) => y + z; }
${entry('const g = mk(2.); const a = g(2.);')}`;

describe('a compiled module that holds function values', () => {
  it.each([
    ['holds none', `"use typeshade";\n${entry('const a = 1.;')}`],
    [
      'holds others of the same type',
      holding
        .replace('z: f32', 'z: vec3')
        .replace('+ z', '+ z.y')
        .replace('mk(2.)', 'mk(vec3(1.))'),
    ],
  ])('keeps its struct after a compile of a program that %s', (_, next) => {
    const { result } = bothTake(holding);
    const text = emitModule(result.module);
    expect(compile(next).diagnostics).toEqual([]);
    expect(emitModule(result.module)).toBe(text);
    expect(compileModule(result.module).fns.fs!()).toEqual([4, 0, 0, 1]);
  });
});

const absent = `function nn(a: f32): f32 | null { return null; }
function un(a: f32): f32 | undefined { return undefined; }
`;
const taking = (absence: string): string =>
  fragmentProgram(
    `const g = mk(); return g(${absence});`,
    `function mk(): (a: f32 | ${absence}) => f32 { return (a) => a ?? 7.; }\n`,
  );
const nested = `type F = (a: f32) => f32;
type Get = () => f32;
function dbl(a: f32): f32 { return a * 2.; }
function one(): f32 { return 3.; }
`;

describe('function types that differ', () => {
  it.each([
    [
      'by the kind of an absent result',
      fragmentProgram(
        `const p: (a: f32) => f32 | null = nn;
  const q: (a: f32) => f32 | undefined = un;
  return (p(1.) === null ? 1. : 0.) + (q(1.) === undefined ? 10. : 0.);`,
        absent,
      ),
      11,
    ],
    [
      'by the absent results that fields hold',
      fragmentProgram(
        `const s: S = { p: nn, q: un };
  return (s.p(1.) === null ? 1. : 0.) + (s.q(1.) === undefined ? 10. : 0.);`,
        `${absent}interface S { p: (a: f32) => f32 | null; q: (a: f32) => f32 | undefined }\n`,
      ),
      11,
    ],
    [
      'by the kind of an absent parameter',
      fragmentProgram(
        `const g = mk(); const h = mk2();
  return (g(null) === null ? 1. : 0.) + (h(undefined) === undefined ? 10. : 0.);`,
        `function mk(): (a: f32 | null) => f32 | null { return (a) => a; }
function mk2(): (a: f32 | undefined) => f32 | undefined { return (a) => a; }
`,
      ),
      11,
    ],
    [
      'by the keys of a Record result',
      fragmentProgram(
        `const s: S = { g: ga, h: hb };
  return s.g().b * 100. + s.h().b;`,
        `function ga(): Record<'a' | 'b', f32> { return { a: 1., b: 2. }; }
function hb(): Record<'b' | 'c', f32> { return { b: 30., c: 4. }; }
interface S { g: () => Record<'a' | 'b', f32>; h: () => Record<'b' | 'c', f32> }
`,
      ),
      230,
    ],
    [
      'by the keys of a Record in an optional result',
      fragmentProgram(
        `const s: S = { g: ga, h: hb };
  const x = s.g(); const y = s.h();
  return (x?.b ?? 0.) * 100. + (y?.b ?? 0.);`,
        `function ga(): Record<'a' | 'b', f32> | undefined { return { a: 1., b: 2. }; }
function hb(): Record<'b' | 'c', f32> | undefined { return { b: 30., c: 4. }; }
interface S {
  g: () => Record<'a' | 'b', f32> | undefined;
  h: () => Record<'b' | 'c', f32> | undefined;
}
`,
      ),
      230,
    ],
    [
      'by the string keys of a parameter',
      fragmentProgram(
        `const s: S = { g: ga, h: hb };
  return s.g('a') + s.h('y') * 10.;`,
        `function ga(k: 'a' | 'b'): f32 { return k === 'a' ? 1. : 2.; }
function hb(k: 'x' | 'y'): f32 { return k === 'x' ? 3. : 4.; }
interface S { g: (k: 'a' | 'b') => f32; h: (k: 'x' | 'y') => f32 }
`,
      ),
      41,
    ],
    [
      'by the numbers of a parameter',
      fragmentProgram(
        `const g = mk(); const h = mk2();
  return g(2) + h(1) * 100.;`,
        `function mk(): (k: 0 | 1 | 2) => f32 {
  return (k) => { const r: Record<0 | 1 | 2, f32> = { 0: 7., 1: 8., 2: 9. }; return r[k]; };
}
function mk2(): (k: 0 | 1) => f32 {
  return (k) => { const r: Record<0 | 1, f32> = { 0: 3., 1: 4. }; return r[k]; };
}
`,
      ),
      409,
    ],
    [
      'by where a nested function type ends, with no parameter',
      fragmentProgram(
        `const m: () => F = () => dbl;
  const h: (g: Get) => f32 = (g) => g() + 1.;
  return m()(1.) + h(one) * 10.;`,
        nested,
      ),
      42,
    ],
    [
      'by where a nested function type ends, between parameters',
      fragmentProgram(
        `const m: (g: F) => f32 = (g) => g(1.);
  const h: (g: Get, a: f32) => f32 = (g, a) => g() + a;
  return m(dbl) + h(one, 4.) * 10.;`,
        nested,
      ),
      72,
    ],
  ])('%s are two types', (_, source, want) => {
    takesAsTypeScript(source, 'f', [], want);
  });

  it.each([
    ['null first', 'null', 'undefined'],
    ['undefined first', 'undefined', 'null'],
  ])('do not depend on an earlier compile: %s', (_, first, next) => {
    takesAsTypeScript(taking(first), 'f', [], 7);
    const { result } = takesAsTypeScript(taking(next), 'f', [], 7);
    expect(emitModule(result.module!)).not.toContain('_1_');
  });

  it.each([
    ['null first', 'null', 'undefined'],
    ['undefined first', 'undefined', 'null'],
  ])('do not depend on a helper of an earlier compile: %s', (_, first, next) => {
    const chosen = (absence: string, read: string): string =>
      fragmentProgram(
        `const q = one(1.) > 0. ? mk(1.) : none(1.);
  const p = ${read};
  return p(1.) === ${absence} ? 5. : 6.;`,
        `type H = (a: f32) => f32 | ${absence};
function one(k: f32): f32 { return k; }
function h(a: f32): f32 | ${absence} { return ${absence}; }
function mk(k: f32): H | undefined { return k > 0. ? h : undefined; }
function none(k: f32): H | null { return k > 5. ? h : null; }
`,
      );
    takesAsTypeScript(chosen(first, 'q ?? h'), 'f', [], 5);
    takesAsTypeScript(chosen(next, 'q ?? h'), 'f', [], 5);
    const halves = bothHalves(chosen(next, 'q!'));
    expect(halves.compiler.join()).toContain(`"q ?? (p1: f32) => f32 | ${next}()"`);
    expect(halves.editor.join()).toContain(`"q ?? (p1: f32) => f32 | ${next}()"`);
  });
});

describe('a function type read after its compile', () => {
  const lib = `"use typeshade";\nexport const K = 1.;`;
  const source = (result: string): string => `"use typeshade";
import { K } from './lib.shade.ts';
type G = (a: f32) => ${result};
export class Q { h: G | null = null; k(): f32 { return K; } }
`;
  const options = {
    fileName: '/p/m.shade.ts',
    readDocument: (path: string) => (path.endsWith('lib.shade.ts') ? lib : undefined),
  };

  it('keeps its text in a file with an import, and after another compile', () => {
    const first = hostFace(source('f32'), options);
    const second = hostFace(source('vec2'), options);
    expect([...first.diagnostics, ...second.diagnostics]).toEqual([]);
    expect(first.view).toContain('(p1: f32) => f32 | null, has no host value yet');
    expect(second.view).toContain('(p1: f32) => vec2 | null, has no host value yet');
    expect(
      bothTake(source('f32'), { fileName: options.fileName, compile: options }).editor,
    ).toEqual([]);
  });
});

const mapOf = (keys: readonly string[]): ShaderType =>
  collectionKeyT({ kind: 'collection', key: 'u32', value: f32T }, keyTypeT(keys));

const described = (
  signature: FunctionSignature,
  texts: ReadonlyMap<ShaderType, string>,
): string => {
  const text = (t: ShaderType): string => texts.get(t)!;
  return JSON.stringify([
    signature.params.map(text),
    text(signature.ret),
    signature.params.map((_, i) => signature.omittable?.[i] === true),
    signature.rest === undefined ? null : text(signature.rest),
  ]);
};

describe('the name of a function type', () => {
  it('is one name for one signature and no name for two', () => {
    inTypeNameRun(() => {
      const texts = new Map<ShaderType, string>();
      const atom = (type: ShaderType, text: string): ShaderType => {
        texts.set(type, text);
        return type;
      };
      const plain = [
        atom(f32T, 'f32'),
        atom(vec2fT, 'vec2'),
        atom(arrayT(f32T, 2), 'f32[2]'),
        atom(structT('A'), 'A'),
        atom(structT('B'), 'B'),
        atom(structT('A_B'), 'A_B'),
        atom(optionalT(f32T, 1), 'f32?u'),
        atom(optionalT(f32T, 2), 'f32?n'),
        atom(optionalT(f32T, 3), 'f32?un'),
        atom(keyTypeT(['a', 'b']), 'ab'),
        atom(keyTypeT(['a', 'b', 'c']), 'abc'),
        atom(recordT(keyTypeT(['a', 'b']), f32T), 'ab=>f32'),
        atom(recordT(keyTypeT(['x', 'y']), f32T), 'xy=>f32'),
        atom(unionT([keyTypeT(['a', 'b']), f32T]), 'ab|f32'),
        atom(unionT([keyTypeT(['x', 'y']), f32T]), 'xy|f32'),
        atom(mapOf(['a', 'b']), 'Map ab'),
        atom(mapOf(['x', 'y']), 'Map xy'),
      ];
      const inner: ShaderType[] = [];
      const signatures: FunctionSignature[] = [];
      const results = [...plain, atom(voidT, 'void')];
      for (const ret of results) {
        signatures.push({ params: [], ret });
        for (const a of plain) {
          signatures.push({ params: [a], ret }, { params: [a], ret, omittable: [true] });
          signatures.push({ params: [], ret, rest: a });
          for (const b of plain) signatures.push({ params: [a, b], ret });
        }
      }
      for (const signature of signatures.filter((s) => s.params.length < 2 && s.ret === f32T)) {
        inner.push(atom(functionValueT(signature), described(signature, texts)));
      }
      for (const f of inner) {
        signatures.push({ params: [], ret: f }, { params: [f], ret: f32T });
        for (const a of [f32T, inner[0]!]) {
          signatures.push({ params: [f, a], ret: f32T }, { params: [a], ret: f });
        }
      }

      const byName = new Map<string, string>();
      const byText = new Map<string, string>();
      for (const signature of signatures) {
        const { name } = functionValueT(signature) as { name: string };
        const text = described(signature, texts);
        expect(byName.get(name) ?? text).toBe(text);
        expect(byText.get(text) ?? name).toBe(name);
        byName.set(name, text);
        byText.set(text, name);
      }
      expect(byName.size).toBeGreaterThan(1000);
    });
  });
});
