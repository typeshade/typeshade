// Verifies: Rule 7.9
import { describe, expect, it } from 'bun:test';
import { agreesWithJavaScript, textureEntry } from '../../../testing/texture-programs.js';
import { emitModuleAt } from '../../backends/wgsl.js';
import { eachStmtExpr } from '../../ir/visit.js';
import { optimizeAt } from '../opt/optimize.js';

const LOGS = `
interface P { a: RW; b: RW; }
interface N { x: f32; y: f32; }
function lv(v: f32): void { console.log(v); }
function lf(v: f32): f32 { console.log(v); return v; }
function mb(v: f32): P { console.log(v); return { a: tex2, b: tex }; }`;

const FORMS: readonly (readonly [string, string])[] = [
  ['a function that only logs, twice', 'lv(3.); lv(3.);'],
  ['a function whose texture nobody reads, twice', 'mb(3.); mb(3.);'],
  ['one value that logs, twice', 'out[0] = lf(3.) + lf(3.);'],
  ['one value that logs in two statements', 'out[0] = lf(3.) * 2.; out[1] = lf(3.) * 2.;'],
  ['a log of a local, twice', 'const v = rd(tex, 0); lv(v); lv(v); out[0] = lf(v) + lf(v);'],
  ['a log in a loop', 'for (let i = 0; i < 3; i++) { lv(3.); out[0] += lf(4.) * 2.; }'],
  ['a value that nobody reads', 'const v = lf(3.); let w = lf(4.); out[0] = 1.;'],
  ['a value times zero', 'out[0] = lf(3.) * 0.;'],
  ['one arm twice', 'out[0] = out[1] > 0. ? lf(3.) : lf(3.);'],
  ['fields in another order', 'let s: N = { y: lf(1.), x: lf(2.) }; out[0] = s.x + s.y * 10.;'],
  [
    'fields that are assigned',
    'let s: N = { x: 0., y: 0. }; s.y = lf(1.); s.x = lf(2.); out[0] = s.x;',
  ],
];

describe('a log is an effect: no level loses, merges or moves one', () => {
  it.each(FORMS)('%s', (_form, body) => {
    agreesWithJavaScript(textureEntry(body, LOGS));
  });
});

describe('no pass gives a name to a call that returns nothing', () => {
  it.each(FORMS)('%s', (_form, body) => {
    const module = agreesWithJavaScript(textureEntry(body, LOGS));
    for (const level of ['O0', 'O1', 'O2'] as const) {
      const bound: string[] = [];
      for (const f of optimizeAt(module, level).funcs)
        for (const s of f.body) {
          const visit = (st: typeof s): void => {
            const value = st.s === 'let' ? st.expr : st.s === 'var' ? st.init : undefined;
            if (value?.type.kind === 'void') bound.push(`${f.name}: ${st.s}`);
            eachStmtExpr(st, () => {}, visit);
          };
          visit(s);
        }
      expect([level, bound]).toEqual([level, []]);
      expect(emitModuleAt(module, level)).not.toMatch(/(?:let|var) \w+ = (?:lv|mb)\(/);
    }
  });
});
