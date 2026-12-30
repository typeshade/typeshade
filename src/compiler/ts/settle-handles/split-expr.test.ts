// Verifies: Rule 8.8
import { describe, expect, it } from 'bun:test';
import { emitModuleAt } from '../../../core/backends/wgsl.js';
import { CpuTexture } from '../../../core/cpu-texture.js';
import { compileModule } from '../../../core/oracle.js';
import { bothTake } from '../../../testing/both-halves.js';
import {
  agreesWithJavaScript,
  textureEntries,
  textureEntry,
} from '../../../testing/texture-programs.js';

const MAKERS = `function mk(v: f32): S { wr(tex, 1, rd(tex, 1) + v); return { t: tex, k: rd(tex, 1) }; }
function ml(v: f32): array<RW, 2> { wr(tex, 1, v); return [tex, tex2]; }
interface P { a: RW; b: RW; }
function mp(v: f32): P { wr(tex, 0, v); return { a: tex3, b: tex }; }
class C { constructor(public t: RW, public k: f32) {} }
class D { t: RW; constructor(t: RW) { this.t = t; wr(t, 0, 4.); } }
function low(p: P, v: f32): f32 { let r = v; for (let i: u32 = 0; i < 9; i++) { r = r * 0.5 + rd(p.b, 0); if (r > 50.) { return r; } } return r; }`;

describe('a call that has an effect runs once and in its place where a texture is read out of its result', () => {
  it.each([
    ['an argument', 'out[0] = rd(mk(2.).t, 0) + rd(tex, 1);'],
    ['an argument between two reads', 'out[0] = rd(tex, 1) * 10. + rd(mk(2.).t, 1) + rd(tex, 1);'],
    ['an argument of an argument', 'out[0] = rd(mk(rd(mk(1.).t, 1)).t, 1) + mk(1.).k;'],
    ['a stored texture', 'wr(mk(2.).t, 0, 5.); out[0] = rd(tex, 1);'],
    ['an element of a list', 'out[0] = rd(ml(2.)[1], 0) + rd(tex, 1);'],
    ['an argument of new', 'out[0] = rd(new C(tex2, wr(tex, 0, 4.)).t, 0) + rd(tex, 0);'],
    ['the constructor of new', 'out[0] = rd(new D(tex2).t, 0) + rd(tex2, 0);'],
    ['a const', 'const a = mk(2.).t; out[0] = rd(a, 0) + rd(tex, 1);'],
    ['a const that nothing reads', 'const a = mk(2.).t; out[0] = rd(tex, 1);'],
    ['a field of an object', 'const s: S = { t: mk(2.).t, k: 1. }; out[0] = rd(s.t, 1) + s.k;'],
    ['a condition of an if', 'if (rd(mk(2.).t, 1) > 3.) { out[0] = rd(tex, 1); }'],
    [
      'a condition of a while',
      'let n: u32 = 0; while (n < 6 && rd(mk(2.).t, 1) < 9.) { out[0] += rd(tex, 1); n++; }',
    ],
    [
      'an arm that runs and one that does not',
      'out[0] = out[1] > 5. ? rd(mk(2.).t, 1) : 3.; out[1] = out[1] < 5. ? rd(mk(2.).t, 1) : 3.;',
    ],
    [
      'the right side of an and',
      'if (out[0] > 5. && rd(mk(2.).t, 1) > 0.) { out[0] = 1.; } out[1] = rd(tex, 1);',
    ],
  ])('as %s', (_name, main) => {
    agreesWithJavaScript(textureEntry(main, MAKERS));
  });

  it('and what it logs is logged', () => {
    const { module } = bothTake(
      textureEntry(
        'const q = lg(2.).t; out[0] = rd(lg(3.).t, 0); if (out[0] > 5. && rd(lg(4.).t, 0) > 0.) { out[1] = 1.; }',
        'function lg(v: f32): S { console.log(v); return { t: tex, k: 1. }; }',
      ),
    ).result;
    const logged: unknown[] = [];
    const { fns, setBinding } = compileModule(module, {
      consoleSink: ({ args }) => logged.push(...args),
    });
    setBinding('out', [0, 0]);
    setBinding('tex', new CpuTexture(2, 1, 'r32float') as never);
    fns['main']!();
    expect(logged).toEqual([2, 3]);
  });
});

describe('a call whose result holds textures alone runs for its effect, with no result', () => {
  it.each([
    ['a const', 'const p = mp(5.); out[0] = rd(p.b, 0) + rd(p.a, 0);'],
    ['a const that nothing reads', 'const p = mp(5.); out[0] = rd(tex, 0);'],
    ['a part read at once', 'out[0] = rd(mp(5.).b, 0) + rd(mp(rd(tex, 0) + 1.).b, 0);'],
    ['an argument', 'out[0] = low(mp(5.), 1.) + rd(tex, 0);'],
    ['a statement', 'mp(2.); out[0] = rd(tex, 0); ml(3.); out[1] = rd(tex, 1);'],
  ])('as %s', (_name, main) => {
    const wgsl = emitModuleAt(agreesWithJavaScript(textureEntry(main, MAKERS)), 'O0');
    expect(wgsl).toMatch(/fn (mp|ml)\(v: f32\) \{/);
  });

  it('and a result with a number is dropped by a statement', () => {
    agreesWithJavaScript(textureEntry('mk(2.); out[0] = rd(tex, 1);', MAKERS));
  });

  it('in a function that gives back what the call gives back', () => {
    const again = `${MAKERS} function again(v: f32): P { out[1] += v; return mp(v + 1.); }`;
    const main = 'const p = again(2.); out[0] = rd(p.b, 0);';
    agreesWithJavaScript(textureEntries([main, 'again(3.); out[0] = rd(tex, 0);'], again));
  });
});
