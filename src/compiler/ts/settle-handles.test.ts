// Verifies: Rule 8.8
import { describe, expect, it } from 'bun:test';
import { emitModuleAt } from '../../core/backends/wgsl.js';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { agreesWithJavaScript, textureEntry } from '../../testing/texture-programs.js';

const PICK = 'function pk(z: RW, v: f32): RW { return z; }';

describe('an entry whose textures are all known holds no texture value at any level', () => {
  it.each([
    [
      'an object given to a function',
      'out[0] = ld({ t: tex, k: 6. });',
      'function ld(s: S): f32 { return rd(s.t, 0) * s.k; }',
    ],
    [
      'an object that a function returns',
      'const s = mk(tex2); out[0] = rd(s.t, 0) * s.k;',
      'function mk(t: RW): S { return { t, k: 4. }; }',
    ],
    [
      'a list given to a function',
      'out[0] = ld([tex, tex2]);',
      'function ld(l: array<RW, 2>): f32 { return rd(l[0], 0) * 10. + rd(l[1], 0); }',
    ],
    [
      'a list that a function returns',
      'out[0] = rd(mk()[1], 0);',
      'function mk(): array<RW, 2> { return [tex, tex2]; }',
    ],
    [
      'an element by the counter of a loop',
      'const l = [tex, tex2]; for (let i: u32 = 0; i < 2; i++) { out[0] += rd(l[i], 0); }',
      '',
    ],
    [
      'an element that a loop stores into',
      'const l = [tex, tex2]; for (let i: u32 = 0; i < 2; i++) { wr(l[i], 0, 4.); out[0] += rd(l[i], 0); }',
      '',
    ],
    [
      'an argument with an effect',
      'out[0] = rd(tex, 0) * 10. + rd(pk(tex, wr(tex, 0, 2.)), 0);',
      PICK,
    ],
    [
      'a function with two returns of one texture',
      'out[0] = rd(pick(tex), 0);',
      'function pick(a: RW): RW { if (out[1] > 3.) { return a; } return a; }',
    ],
    [
      'a name that the header of a loop gives its own texture',
      'let p = tex; let i: u32 = 0; for (; i < 3; p = tex) { out[0] += rd(p, i % 2); i++; }',
      '',
    ],
    [
      'a name that the header of a loop declares',
      'let i: u32 = 0; for (let p = tex; i < u32(out[1]); i++) { out[0] += rd(p, i % 2); }',
      '',
    ],
    [
      'a name that the header of a loop declares and gives its own texture',
      'let i: u32 = 0; for (let p = tex; i < 3; p = tex) { out[0] += rd(p, i % 2); i++; }',
      '',
    ],
    [
      'an object that the header of a loop declares',
      'let i: u32 = 0; for (let s: S = { t: tex, k: 2. }; i < 3; i++) { out[0] += rd(s.t, i % 2) * s.k; }',
      '',
    ],
    [
      'a list in a function that is called twice',
      'out[0] = sum(2.) + sum(out[1]);',
      `function sum(k: f32): f32 {
  const l = [tex, tex2];
  let r = 0.;
  for (let i: u32 = 0; i < 2; i++) { r += rd(l[i], 0) * k; if (r > 90.) { return k; } }
  for (let j: u32 = 0; j < u32(k); j++) { r = r * 0.5 + rd(l[1], j % 2); if (r > 80.) { return r; } }
  return r;
}`,
    ],
    [
      'a chosen name that nothing reads',
      'let t = tex; if (out[1] > 0.) { t = tex2; } out[0] = 1.;',
      '',
    ],
    [
      'an object of a class',
      'const h = new H(tex); wr(h.t, 0, 5.); out[0] = h.get() + rd(tex, 1);',
      'class H { constructor(public t: RW) {} get(): f32 { return rd(this.t, 0); } }',
    ],
    [
      'a call that never runs',
      'if (false) { q(1.); } out[0] = 1.;',
      'function q(v: f32): void { let t = tex; if (v > 0.) { t = tex2; } wr(t, 0, v); }',
    ],
  ])('%s', (_name, main, before) => {
    agreesWithJavaScript(textureEntry(main, before));
  });

  it('and a function that calls one with an object that nothing needs is written without it', () => {
    const source = textureEntry(
      'out[0] = f2(2.); out[1] = f2(out[0]);',
      `function f1(q: RW, w: f32): f32 { const s: S = { t: q, k: w }; const v = s.k + rd(tex2, 0); return w; }
function f2(w: f32): f32 { let r = w; for (let i: u32 = 0; i < 9; i++) { r = r * w + 1.; if (r > 90.) { return r; } } const v = f1(tex, 3.); wr(tex3, 1, r); return r; }`,
    );
    const module = agreesWithJavaScript(source);
    for (const level of ['O0', 'O2'] as const)
      expect(emitModuleAt(module, level)).not.toMatch(/S\(|f1\(/);
  });

  it('and the functions of a kernel function that chooses a texture are left out of the text', () => {
    const { module } = bothTake(
      `${textureEntry('out[0] = 1.;')}
export function f(o: array<f32>): void { let q = tex; const sw = (): void => { q = tex2; }; sw(); o[0] = rd(q, 0); }`,
      { allowedWarnings: ['TS8070'] },
    ).result;
    for (const level of ['O0', 'O2'] as const)
      expect(emitModuleAt(module, level)).not.toMatch(/ptr<function|fn sw/);
  });

  it('and a function that no entry runs is left out of the text with its object', () => {
    const { module } = bothTake(
      textureEntry(
        'out[0] = 1.;',
        'function ld(s: S): f32 { return rd(s.t, 0) * s.k; } function up(): f32 { return ld({ t: tex, k: 1. }); } function top(): f32 { return up(); }',
      ),
    ).result;
    for (const level of ['O0', 'O2'] as const)
      expect(emitModuleAt(module, level)).not.toMatch(/fn (?:ld|up|top)|struct S/);
  });
});

const NOT_A_VALUE = ': a texture is a resource handle, which is not a value, and ';
const NO_VARIABLE = `${NOT_A_VALUE}no variable can hold one. Read each texture where it is used, and select between the results.`;
const NO_HOLDER = `${NOT_A_VALUE}no object or list can hold one. Pass each texture as a parameter of its own.`;
const NO_RESULT = `${NOT_A_VALUE}only a function that does nothing else can return one. Return nothing, and name the texture where it is used.`;

describe('an entry that must hold a texture is refused', () => {
  it.each([
    [
      'a function that stores and returns a texture',
      'out[0] = rd(pk(), 0);',
      'function pk(): RW { wr(tex, 0, 6.); return tex; }',
      `"pk" returns a texture${NO_RESULT}`,
    ],
    [
      'a function that returns one texture or another',
      'out[0] = rd(pk(out[1]), 0);',
      'function pk(v: f32): RW { if (v > 0.) { return tex; } return tex2; }',
      `"pk" returns one texture or another${NO_VARIABLE}`,
    ],
    [
      'a name of one texture and then another',
      'let t = tex; const x = rd(t, 0); t = tex2; out[0] = x + rd(t, 0);',
      '',
      `"t" names one texture and then another${NO_VARIABLE}`,
    ],
    [
      'a function that returns an element that only the run knows',
      'out[0] = rd(pk(u32(out[1])), 0);',
      'function pk(i: u32): RW { const l = [tex, tex2]; return l[i]; }',
      `"pk" returns one texture or another${NO_VARIABLE}`,
    ],
    [
      'a function of functions that return one texture or another',
      'out[0] = rd(pk(out[1]), 0);',
      'function id(z: RW): RW { return z; } function pk(v: f32): RW { if (v > 2.) { return id(id(tex)); } return id(id(tex2)); }',
      `"pk" returns one texture or another${NO_VARIABLE}`,
    ],
    [
      'an object of a class whose method stores',
      'const h = new H(tex); h.put(5.); out[0] = rd(tex, 0);',
      'class H { constructor(public t: RW) {} put(v: f32): void { textureStore(this.t, vec2u(0, 0), vec4(v)); } }',
      `"h" holds a texture${NO_HOLDER}`,
    ],
    [
      'an element that only the run knows',
      'const l = [tex, tex2]; out[0] = rd(l[u32(out[1])], 0);',
      '',
      `"l" holds a texture${NO_HOLDER}`,
    ],
    [
      'an object given to a function that stores',
      'st({ t: tex, k: 1. }); out[0] = 1.;',
      'function st(s: S): void { for (let i: u32 = 0; i < 9; i++) { if (out[i] > 2.) { return; } wr(s.t, i, s.k); } }',
      `An object or a list here holds a texture${NO_HOLDER}`,
    ],
    [
      'an inner function that gives a captured name',
      'let t = tex; const f = (): void => { t = tex2; }; f(); out[0] = rd(t, 0);',
      '',
      `"t" names one texture or another${NO_VARIABLE}`,
    ],
  ])('%s', (_name, main, before, sentence) => {
    bothRefuse(textureEntry(main, before), 'TS8099', sentence);
  });
});
