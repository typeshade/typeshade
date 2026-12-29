// Verifies: Rule 8.8 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import {
  givesOnEachEngine,
  takesAsTypeScript,
  typescriptValue,
} from '../../../testing/typescript-value.js';

const VECTORS = { vec2f: (x: number, y: number): object => ({ x, y }) };

const program = (body: string): string => `"use typeshade";
interface P { a: f32; }
interface V { x: f32; y: f32; }
interface N { v: V; }
let cur: P = { a: 1. };
let gv: vec2f = vec2f(3., 4.);
function renew(): f32 { cur = { a: 80. }; return 1.; }
class G { k: f32 = 1.; get x(): f32 { return renew(); } }
class Sub extends G { z: f32 = 1.; }
class Holder { g: G = new G(); }
class Plain { x: f32 = 5.; }
type Alias = G;
function make() { return new G(); }
function ofAlias({ x }: Alias): f32 { return x; }
function ofBound<K extends G>({ x }: K): f32 { return x; }
class Hh { k: f32 = 1.; get kk() { return new Holder(); } }
interface Z0 { kk: f32; }
interface Z1 { g: f32; }
function mh() { return new Hh(); }
function ofFieldsOf<K extends Plain>(g: K): f32 { const { x } = g; return x; }
interface HasX { x: f32; }
function ofInterface<K extends HasX>(g: K): f32 { const { x } = g; return x; }
declare const tag: unique symbol;
type Both = G & { readonly [tag]: true; };
function ofBoth({ x }: Both): f32 { return x; }
function ofLiteral({ x }: { x: f32 }): f32 { return x; }
function ofGetter({ x }: G): f32 { return x; }
function ofFields({ x, y }: V): f32 { return x + y; }
function ofVector({ x, y }: vec2f): f32 { return x + y; }
export function t(i: f32): f32 { ${body} }
`;

describe('a getter that a destructuring runs and that replaces a named object', () => {
  it.each([
    'const { x } = new G();',
    'const g = new G(); const { x } = g;',
    'const { x } = new Sub();',
    'const { x } = i > 0. ? new G() : new G();',
    'const { g: { x } } = new Holder();',
    'const x = ofGetter(new Sub());',
    'const x = ofAlias(new G());',
    'const x = ofBound(new G());',
    'const x = ofInterface(new G());',
    'const x = ofBoth(new G() as Both);',
    'const x = ofFieldsOf(new G());',
    'const h = mh().kk; const { x } = h.g;',
    'const { x } = make();',
    'function inner() { return new G(); } const { x } = inner();',
    'const arrow = () => new G(); const { x } = arrow();',
    'const gs = [new G()]; const { x } = gs[0];',
    'const { g } = new Holder(); const { x } = g;',
    'const o = { get x(): f32 { return renew(); } }; const { x } = o;',
  ])('leaves the name its object: %s', (run) => {
    const source = program(`const q = cur; ${run} return q.a * 10. + x;`);
    expect(typescriptValue(source, 't', [1], VECTORS)).toBe(11);
    takesAsTypeScript(source, 't', [1], 11, [], VECTORS);
  });
});

describe('a destructuring of another type beside a getter of the same name', () => {
  it.each([
    ['const { x, y } = gv;', 97],
    ['const { x, y } = gv * 2.;', 104],
    ['const x = ofVector(gv); const y = 0.;', 97],
    ['const x = ofFields({ x: 3., y: 4. }); const y = 0.;', 97],
    ['const n: N = { v: { x: 3., y: 4. } }; const { v: { x, y } } = n;', 97],
    ['const { x } = new Plain(); const y = 2.;', 97],
    ['const x = ofLiteral({ x: 7. }); const y = 0.;', 97],
    ['const { x, y } = vec2f(3., 4.);', 97],
    ['const v = vec4f(3., 4., 5., 6.); const { x, y } = v.xy;', 97],
    ['const v: vec4<f32> = vec4<f32>(3., 4., 5., 6.); const { x, y } = v.xyz.xy;', 97],
  ] as const)('writes through the name as before: %s', (run, want) => {
    const source = program(`const q = cur; q.a = 9.; ${run} return q.a * 10. + x + y;`);
    givesOnEachEngine(bothTake(source), 't', [1], want);
  });
});

const reads = (body: string, types = ''): string => `"use typeshade";
interface P { a: f32; }
class G { x: f32 = 1.; }
${types}
let m: P = { a: 1. };
export function t(c: bool): f32 { const q = m; ${body} return q.a; }
`;

describe('a destructuring of a value that reads itself', () => {
  it.each([
    ['const { x } = x;', 'Unknown identifier "x".'],
    ['const { x: g } = g; const { x } = g;', 'Unknown identifier "g".'],
    ['let g = g; const { x } = g;', 'Unknown identifier "g".'],
    ['const a = b; const b = a; const { x } = a;', '"b" is read before its declaration.'],
    ['const { a } = b, b = a; const { x } = a;', '"b" is read before its declaration.'],
    ['const { a } = b; const { b } = a; const { x } = a;', '"b" is read before its declaration.'],
  ])('is TS8022 in both halves: %s', (body, sentence) => {
    const { compiler, editor } = bothHalves(reads(body));
    expect(compiler[0]).toStartWith(`typeshade TS8022: ${sentence}`);
    expect(editor).toContainEqual(expect.stringContaining(`typeshade TS8022: ${sentence}`));
  });

  it('is refused for a type alias of itself', () => {
    const types = 'type A = B;\ntype B = A;\nfunction of(g: A): A { return g; }';
    const { compiler, editor } = bothHalves(reads('const { x } = of(new G());', types));
    expect(compiler[0]).toStartWith(
      'typeshade TS8002: Type alias "A" is defined in terms of itself',
    );
    expect(editor[0]).toStartWith('typeshade TS8002: Type alias "A" is defined in terms of itself');
  });
});

describe('a destructuring at the end of a long chain', () => {
  const steps = Array.from({ length: 40 }, (_, i) => i);

  it('reads each declaration once', () => {
    const chain = steps.map((i) => `const g${i + 1} = c ? g${i} : g${i};`).join(' ');
    bothTake(reads(`const g0 = new G(); ${chain} const { x } = g40;`));
  });

  it('reads each type alias once', () => {
    const aliases = steps.map((i) => `type A${i} = A${i + 1} | A${i + 1};`).join('\n');
    bothTake(reads('const g: A0 = new G(); const { x } = g;', `${aliases}\ntype A40 = G;`));
  });
});
