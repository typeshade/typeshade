// Verifies: Rule 8.8 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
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
    'const { x } = make();',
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
  ] as const)('writes through the name as before: %s', (run, want) => {
    const source = program(`const q = cur; q.a = 9.; ${run} return q.a * 10. + x + y;`);
    givesOnEachEngine(bothTake(source), 't', [1], want);
  });
});
