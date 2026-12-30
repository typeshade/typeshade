// Verifies: Rule 7.5
import { describe, expect, it } from 'bun:test';
import { stageOf } from '../../../core/ir/index.js';
import type { ModuleDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr } from '../../../core/ir/visit.js';
import { bothTake } from '../../../testing/both-halves.js';
import {
  agreesWithJavaScript,
  textureEntry,
  textureKernel,
} from '../../../testing/texture-programs.js';

function countedLoops(m: ModuleDecl): boolean[] {
  const found: boolean[] = [];
  const visit = (s: Stmt): void => {
    if (s.s === 'for') found.push(s.counted !== undefined);
    eachStmtExpr(s, () => {}, visit);
  };
  for (const f of m.funcs) if (f.kernel === true || stageOf(f) !== undefined) f.body.forEach(visit);
  return found;
}

const SAMPLED = 'texture_2d<f32>';
const WRITTEN = 'texture_storage_2d<"r32float", "write">';

const sized = (type: string, bound: string, value: string): string => `"use typeshade";
function wide(t: ${type}): u32 { return textureDimensions(t).x; }
function wider(t: ${type}): u32 { return wide(t) + 1; }
function use(t: ${type}, i: u32): f32 { ${
  type === SAMPLED
    ? 'return textureLoad(t, vec2u(i, 0), 0).x;'
    : 'textureStore(t, vec2u(i % 4, i / 4), vec4(1.)); return 1.;'
} }
export function f(out: array<f32>, t: ${type}): void {
  for (let i: u32 = 0; i < ${bound}; i++) { out[i] = ${value}; }
}`;

describe('a loop over the size of a memory that a function in it takes', () => {
  it.each([SAMPLED, WRITTEN])('is counted and runs on the GPU for %s', (type) => {
    for (const bound of ['textureDimensions(t).x', 'wide(t)', 'wider(t)'])
      for (const value of ['use(t, i)', 'f32(wide(t))']) {
        const { module } = bothTake(sized(type, bound, value)).result;
        expect([bound, value, countedLoops(module)]).toEqual([bound, value, [true]]);
      }
  });

  it('is counted and runs on the GPU for a Map', () => {
    const { module } = bothTake(`"use typeshade";
export function f(out: array<f32>, m: Map<u32, f32>, xs: array<f32>): void {
  const size = (): u32 => m.size;
  for (let i: u32 = 0; i < size(); i++) {
    const at = (k: u32): f32 => (m.has(k) ? m.get(k)! : xs[k]);
    out[i] = at(i) + f32(size());
  }
}`).result;
    expect(countedLoops(module)).toEqual([true]);
  });
});

describe('a loop whose bound reads a texel that the loop stores', () => {
  const HELPERS = `function most(t: RW): u32 { return u32(rd(t, 0)); }
function more(t: RW): u32 { return most(t); }
function sum(t: RW, u: RW): u32 { return most(u) * 0 + most(t); }`;

  it.each([
    ['the load itself', 'u32(rd(a, 0))', 'wr(a, 0, 1.);'],
    [
      'a load and a store by the same builtins',
      'u32(textureLoad(a, vec2u(0, 0)).x)',
      'textureStore(a, vec2u(0, 0), vec4(1.));',
    ],
    ['a function that calls one that loads', 'more(a)', 'wr(a, 0, 1.);'],
    ['another parameter, which may be the same texture', 'most(b)', 'wr(a, 0, 1.);'],
  ])('reads it before each trip, through %s', (_name, bound, store) => {
    const body = `let c = 0.; for (let i: u32 = 0; i < ${bound} && i < 9; i++) { c += 1.; ${store} } out[0] = c;`;
    const plain = `let c = 0.; for (let i: u32 = 0; i < ${bound}; i++) { c += 1.; ${store} } out[0] = c;`;
    for (const text of [body, plain]) agreesWithJavaScript(textureKernel(text, HELPERS));
    const { module } = bothTake(textureKernel(plain, HELPERS), {
      allowedWarnings: ['TS8070'],
    }).result;
    expect(countedLoops(module)).toEqual([false]);
  });

  it('reads it before each trip where a function measures it after it reads another', () => {
    const source = textureEntry(
      'let c = 0.; for (let i: u32 = 0; i < sum(tex, tex2); i++) { c += 1.; wr(tex, 0, 1.); } out[0] = c;',
      HELPERS,
    );
    agreesWithJavaScript(source);
    expect(countedLoops(bothTake(source).result.module)).toEqual([false]);
  });
});

describe('a loop whose bound asks for the size of a texture that the loop chooses again', () => {
  const HELPERS = `function dim(t: RW): u32 { return textureDimensions(t).x; }
function pick(t: RW, u: RW, k: u32): RW { if (k > 1) { return t; } return u; }`;

  it.each([
    ['a local that takes another texture', 'let q = b;', 'textureDimensions(q).x', 'q = a;'],
    ['the same, through a function', 'let q = b;', 'dim(q)', 'q = a;'],
    [
      'the same, in a closure',
      'let q = b; const next = (): void => { q = a; };',
      'dim(q)',
      'next();',
    ],
    ['the argument that chooses', 'let k = n;', 'textureDimensions(pick(a, b, k)).x', 'k = 0;'],
    ['the same, through a function', 'let k = n;', 'dim(pick(a, b, k))', 'k = 0;'],
    [
      'the same, in a closure',
      'let k = n; const next = (): void => { k = 0; };',
      'dim(pick(a, b, k))',
      'next();',
    ],
    ['an index', 'let k = 1; const ts = [a, b];', 'dim(ts[k])', 'k = 0;'],
    ['a field', 'let s: S = { t: b, k: 1. };', 'dim(s.t)', 's.t = a;'],
    ['an object', 'let s: S = { t: b, k: 1. };', 'dim(s.t)', 's = { t: a, k: 1. };'],
  ])('is open: %s', (_name, before, bound, change) => {
    const source = textureKernel(
      `${before} let c = 0.; for (let i: u32 = 0; i < ${bound}; i++) { c += 1.; ${change} } out[0] = c;`,
      HELPERS,
    );
    const { module } = bothTake(source, { allowedWarnings: ['TS8070'] }).result;
    expect(countedLoops(module)).toEqual([false]);
  });
});
