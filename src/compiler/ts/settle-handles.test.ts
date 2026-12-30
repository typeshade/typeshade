// Verifies: Rule 8.8
import { describe, expect, it } from 'bun:test';
import { emitGlslModule } from '../../core/backends/glsl.js';
import { emitModuleAt } from '../../core/backends/wgsl.js';
import { compileModule } from '../../core/oracle.js';
import { reflect } from '../../core/reflect.js';
import { scopedNamesOf } from '../../core/ir/scoped-names.js';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import {
  agreesWithJavaScript,
  RW,
  textureEntries,
  textureEntry,
} from '../../testing/texture-programs.js';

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
      'an object of a class whose method stores',
      'const h = new H(tex); h.put(5.); out[0] = rd(tex, 0);',
      'class H { constructor(public t: RW) {} put(v: f32): void { textureStore(this.t, vec2u(0, 0), vec4(v)); } }',
    ],
    [
      'an object given to a function that stores',
      'st({ t: tex, k: 1. }); out[0] = 1.;',
      'function st(s: S): void { for (let i: u32 = 0; i < 9; i++) { if (out[i % 2] > 2.) { return; } wr(s.t, i % 2, s.k + f32(i)); } }',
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
      expect(emitModuleAt(module, level)).not.toMatch(/\bS\(|\bS \{/);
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
      'an element that only the run knows',
      'const l = [tex, tex2]; out[0] = rd(l[u32(out[1])], 0);',
      '',
      `"l" holds a texture${NO_HOLDER}`,
    ],
    [
      'an object that a function changes',
      'const s: S = { t: tex, k: 1. }; st(s); out[0] = rd(s.t, 0);',
      'function st(s: S): void { s.t = tex2; }',
      `"s" holds a texture${NO_HOLDER}`,
    ],
    [
      'an object that a branch changes, beside one that is known',
      'const o: S = { t: tex, k: 1. }; const p: S = { t: tex, k: 1. }; if (out[1] > 1.) { p.t = tex2; } out[0] = rd(p.t, 0) + ld(o);',
      'function ld(s: S): f32 { return rd(s.t, 0) * s.k; }',
      `"p" holds a texture${NO_HOLDER}`,
    ],
    [
      'an object that a branch changes, where a function has one that is known',
      'const p: S = { t: tex, k: 1. }; if (out[1] > 1.) { p.t = tex2; } out[0] = rd(p.t, 0) + ld(3.);',
      'function ld(x: f32): f32 { const s: S = { t: tex, k: x }; return rd(s.t, 0) * s.k; }',
      `"p" holds a texture${NO_HOLDER}`,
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

const LOOP = `let r = x; for (let i: u32 = 0; i < 9; i++) { r = r * 0.5 + x; if (r > 90.) { return r; } }
  for (let i: u32 = 0; i < 5; i++) { r = r * 0.25 + 1.; if (r > 80.) { return r; } }`;
const LIST = 'function ll(l: array<RW, 2>): f32 { return rd(l[0], 0) * 10. + rd(l[1], 0); }\n';

describe('entries that share functions, where one holds a texture in an object', () => {
  it.each([
    [
      'and give one of them different constants',
      [
        'out[0] = choose(2., true) + choose(3., true) + ll([tex, tex2]);',
        'out[0] = choose(2., false) + choose(3., false) + ll([tex2, tex]);',
      ],
      `function choose(x: f32, on: bool): f32 { ${LOOP} if (on) { return r + 100.; } return r - 100.; }`,
    ],
    [
      'and give constants to different parameters',
      [
        'out[0] = choose(2., true, out[1] > 0.) + choose(3., true, out[1] > 0.) + ll([tex, tex2]);',
        'out[0] = choose(2., out[1] > 0., true) + choose(3., out[1] > 0., true) + ll([tex, tex2]);',
      ],
      `function choose(x: f32, a: bool, b: bool): f32 { ${LOOP} if (a) { r += 100.; } if (b) { r -= 7.; } return r; }`,
    ],
    [
      'and read a variable between two stores of it',
      ['out[0] = g(2.) + g(3.);', 'out[1] = g(4.) - g(7.);'],
      `let v: f32 = 1.;
function choose(x: f32, on: bool): f32 { ${LOOP} if (on) { return r + v; } return r - v; }
function g(x: f32): f32 { const a = choose(1., true); v = 5. + x; const b = choose(1., true); ${LOOP} return a * 100. + b + r + ll([tex, tex2]); }`,
    ],
    [
      'and one has the name that the compiler would make',
      [
        'out[0] = choose(2., true) + choose(3., true) + ll([tex, tex2]);',
        'out[0] = _spec0_choose(2.) + choose_1(3.) + ll([tex2, tex]);',
      ],
      `function choose(x: f32, on: bool): f32 { ${LOOP} if (on) { return r + 100.; } return r - 100.; }
function _spec0_choose(x: f32): f32 { ${LOOP} return r * 7.; }
function ll_1(x: f32): f32 { return x * 3.; }
function choose_1(x: f32): f32 { return ll_1(x) + 1.; }`,
    ],
    [
      'and read some fields of a result',
      [
        'const p = part(2.); const q = part(3.); out[0] = p.a + q.a + ll([tex, tex2]);',
        'const p = part(2.); const q = part(3.); out[0] = p.b + q.b + ll([tex, tex2]);',
      ],
      `interface R { a: f32; b: f32; c: f32; }
function part(x: f32): R { ${LOOP.replaceAll('return r;', 'return { a: 0., b: 1., c: 2. };')} const d = r * r; if (d > 100.) { return { a: 3., b: 4., c: 5. }; } return { a: r + 1., b: d, c: x }; }`,
    ],
  ])('%s', (_name, entries, before) => {
    agreesWithJavaScript(textureEntries(entries, `${before}\n${LIST}`));
  });

  it('and a kernel function that calls one of them keeps its values', () => {
    const module = agreesWithJavaScript(
      `${textureEntries(
        ['out[0] = g(2., true) + g(3., true);', 'out[0] = g(2., false) + g(3., false);'],
        `${LIST}function g(x: f32, on: bool): f32 { ${LOOP} if (on) { return r * 2.; } return r - 1. + ll([tex, tex2]); }`,
      )}
export function f(o: array<f32>, xs: array<f32>): void { for (let i: u32 = 0; i < 3; i++) { o[i] = g(xs[i], true); } }`,
    );
    const { fns } = compileModule(module);
    const o = [0, 0, 0];
    fns['f']!(o as never, [2, 3, 4] as never);
    expect(o.every((v) => v > 2)).toBe(true);
  });

  it('writes each one once in GLSL, with the struct of a smaller result', () => {
    const { module } = bothTake(`"use typeshade";
declare const tex: texture_2d<f32>;
declare const tex2: texture_2d<f32>;
interface R { a: f32; b: f32; }
function ll(l: array<texture_2d<f32>, 2>): f32 { return textureLoad(l[0], vec2i(0, 0), 0).x - textureLoad(l[1], vec2i(0, 0), 0).x; }
function part(x: f32, on: bool): R { ${LOOP.replaceAll('return r;', 'return { a: 0., b: 1. };')} if (on) { return { a: r, b: 2. }; } return { a: x, b: 3. }; }
@fragment export function fs(p: builtin<"position">): location<0, vec4> { const q = part(p.x, true); const r = part(p.y, true); return vec4(q.a + r.a + ll([tex, tex2])); }`).result;
    const glsl = emitGlslModule(module, 'fragment');
    const made = [...glsl.matchAll(/^struct (\w+)|^\w+ (\w+)\(/gm)].map((m) => m[1] ?? m[2]!);
    expect(new Set(made).size).toBe(made.length);
    for (const used of glsl.matchAll(/\b(_spec\w+)\(/g)) expect(made).toContain(used[1]!);
    expect(glsl).not.toMatch(/sampler2D\[|sampler2D \w+ =/);
  });

  it('declares each function once, by a name that no other function has', () => {
    const { module } = bothTake(
      textureEntries(
        ['out[0] = ld({ t: tex, k: 2. });', 'out[0] = ld({ t: tex2, k: 3. }) + ld_1(1.);'],
        `function ld(s: S): f32 { ${LOOP.replaceAll('x', 's.k')} return r + rd(s.t, 0); }
function ld_1(x: f32): f32 { return x * 2.; }`,
      ),
    ).result;
    const names = module.funcs.map((f) => f.name);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('a function that takes a texture in an object or a list', () => {
  const STAYS = `let r = w; for (let i: u32 = 0; i < 9; i++) { r = r * 0.5 + rd(s.t, i % 2); if (r > 90.) { return r; } } return r * s.k;`;

  it.each([
    [
      'is called twice with two objects',
      'out[0] = ld({ t: tex, k: 6. }, 1.) + ld({ t: tex2, k: 1. }, 2.);',
      `function ld(s: S, w: f32): f32 { ${STAYS} }`,
    ],
    [
      'is called once, and leaves a loop early',
      'let o: S = { t: tex, k: 6. }; o.k = 2.; out[0] = ld(o, 1.);',
      `function ld(s: S, w: f32): f32 { ${STAYS} }`,
    ],
    [
      'takes two lists that share a texture',
      'out[0] = ld([tex, tex2], 1.) + ld([tex2, tex3], 2.);',
      `function ld(l: array<RW, 2>, w: f32): f32 { let r = w; for (let i: u32 = 0; i < 9; i++) { r = r * 0.5 + rd(l[0], i % 2) - rd(l[1], 0); if (r > 90.) { return r; } } return r; }`,
    ],
    [
      'gives it to another function, whole and in part',
      'const o: S = { t: tex, k: 6. }; out[0] = up(o, 1.) - up({ t: tex2, k: out[1] }, 2.);',
      `function ld(s: S, w: f32): f32 { ${STAYS} }
function up(s: S, w: f32): f32 { return ld(s, w) * 100. + ld({ t: s.t, k: 3. }, s.k) + rd(s.t, 1); }`,
    ],
    [
      'changes a number of the object',
      'const o: S = { t: tex, k: 6. }; twice(o); twice(o); out[0] = ld(o, 1.); out[1] = o.k;',
      `function twice(s: S): void { s.k = s.k * 2. + rd(s.t, 0); }
function ld(s: S, w: f32): f32 { ${STAYS} }`,
    ],
    [
      'takes objects that a function makes',
      'out[0] = ld(mk(tex, 6.), 1.) + ld(mk(tex2, out[1]), 2.); const m = mk(tex3, 1.); out[1] = rd(m.t, 0) * m.k;',
      `function mk(z: RW, v: f32): S { wr(tex, 1, v); return { t: z, k: v + 1. }; }
function ld(s: S, w: f32): f32 { ${STAYS} }`,
    ],
    [
      'takes a list of objects',
      'const o: S = { t: tex, k: 6. }; out[0] = ld([o, { t: tex2, k: 1. }], 1.) + ld([o, o], 2.);',
      `function ld(l: array<S, 2>, w: f32): f32 { let r = w; for (let i: u32 = 0; i < 9; i++) { r = r * 0.5 + rd(l[0].t, i % 2) * l[i % 2].k; if (r > 90.) { return r; } } return r + rd(l[1].t, 0); }`,
    ],
    [
      'is the method of an object of a class',
      'const m = new M(tex, 2.); m.inc(3.); out[0] = m.go(1.) + new M(tex2, 1.).go(2.);',
      `class M { constructor(public t: RW, public k: f32) {} inc(v: f32): void { this.k += v; } go(w: f32): f32 { ${STAYS.replaceAll('s.', 'this.')} } }`,
    ],
    [
      'and its header declares a list',
      'let i: u32 = 0; for (let l: array<RW, 2> = [tex, tex2]; i < 3; i++) { out[0] += rd(l[0], i % 2) * 2. + rd(l[1], 0); }',
      '',
    ],
  ])('%s', (_name, main, before) => {
    const module = agreesWithJavaScript(textureEntry(main, before));
    expect(emitModuleAt(module, 'O0')).not.toContain('_spec');
  });

  it('keeps its name, and the name of its parameter', () => {
    const { module } = bothTake(
      textureEntry(
        'out[0] = ld({ t: tex, k: 6. }, 1.);',
        `function ld(s: S, w: f32): f32 { ${STAYS} }`,
      ),
    ).result;
    const ld = module.funcs.find((f) => f.name === 'ld')!;
    expect(ld.params.map((p) => p.name)).toEqual(['s_t', 's', 'w']);
    expect(scopedNamesOf(ld)?.map((n) => [n.source, n.ir ?? n.source])).toContainEqual(['s', 's']);
  });

  it('keeps its object for a kernel function that calls it too', () => {
    const { module } = bothTake(
      `${textureEntry('out[0] = ld({ t: tex, k: 6. }, 1.);', `function ld(s: S, w: f32): f32 { ${STAYS} }`)}
export function f(o: array<f32>, t: ${RW}): void { o[0] = ld({ t, k: 2. }, 1.); }`,
      { allowedWarnings: ['TS8070'] },
    ).result;
    const [own, ofEntries] = module.funcs.filter((f) => f.name.startsWith('ld'));
    expect([own!.name, own!.params.map((p) => p.name)]).toEqual(['ld', ['s', 'w']]);
    expect(ofEntries!.params.map((p) => p.name)).toEqual(['s_t', 's', 'w']);
  });

  it.each([
    ['an object', 'rdS({ t: tex, k: 2. }, uv) + rdS({ t: tex2, k: 3. }, uv)'],
    ['an object with a name', 'rdS(o, uv)'],
    ['an object of a class', 'new M(tex).go(uv)'],
  ])('samples the texture of %s in a fragment entry, in WGSL and in GLSL', (_name, colour) => {
    const { module } = bothTake(`"use typeshade";
declare const tex: texture_2d<f32>; declare const tex2: texture_2d<f32>; declare const smp: sampler;
interface S { t: texture_2d<f32>; k: f32; }
class M { constructor(public t: texture_2d<f32>) {} go(p: vec2f): vec4f { return textureSample(this.t, smp, p); } }
function rdS(o: S, p: vec2f): vec4f { return textureSample(o.t, smp, p) * o.k; }
@fragment export function fs(uv: location<0, vec2f>): location<0, vec4f> { const o: S = { t: tex, k: 2. }; return ${colour}; }`).result;
    for (const level of ['O0', 'O2'] as const)
      expect(emitModuleAt(module, level)).not.toMatch(/^\s+t: texture/m);
    expect(emitGlslModule(module, 'fragment')).not.toMatch(/^\s+sampler2D t;/m);
  });
});

describe('an object whose texture only the passes can tell', () => {
  const NEVER = 'if (1. > 2.) { o.t = tex2; }';

  it.each([
    [
      'is changed by a function',
      `const o: S = { t: tex, k: 6. }; ${NEVER} more(o); more(o); out[0] = o.k + rd(o.t, 0);`,
      'function more(o: S): void { o.k += 2.; }',
    ],
    [
      'belongs to a function that changes the object of its caller',
      'const o: S = { t: tex, k: 6. }; more(o); more(o); out[0] = o.k + rd(o.t, 0);',
      `function more(o: S): void { o.k += 2.; ${NEVER} }`,
    ],
    [
      'goes through two functions, and the second changes it',
      'const o: S = { t: tex, k: 6. }; pass(o); pass(o); out[0] = o.k + rd(o.t, 0);',
      `function more(o: S): void { o.k += 2.; ${NEVER} }
function pass(o: S): void { more(o); o.k *= 3.; }`,
    ],
    [
      'goes to a function that another object needs whole',
      `const o: S = { t: tex, k: 6. }; ${NEVER} more(o); const q: S = { t: tex2, k: 1. }; pass(q); pass(q); out[0] = o.k * 100. + q.k + rd(q.t, 0) * rd(o.t, 0);`,
      `function more(o: S): void { o.k += 2.; }
function pass(o: S): void { more(o); o.k *= 3.; }`,
    ],
    [
      'is stored at an index with an effect',
      'const l: array<RW, 2> = [tex, tex]; l[u32(wr(tex2, 0, 1.))] = tex; out[0] = rd(l[0], 0) + rd(tex2, 0) * 10.;',
      '',
    ],
    [
      'is returned beside an effect',
      'const o = mk(tex); out[0] = rd(o.t, 0) * o.k + rd(tex2, 0) * 10.;',
      `${PICK} function mk(z: RW): S { return { t: pk(z, wr(tex2, 0, 5.)), k: 2. }; }`,
    ],
    [
      'is in a list of objects that a function makes',
      'const l = [mk(tex, 6.), mk(tex2, 2.)]; for (let i: u32 = 0; i < 2; i++) { out[0] = out[0] * 10. + rd(l[i].t, 0) * l[i].k; }',
      'function mk(z: RW, v: f32): S { return { t: z, k: v + 1. }; }',
    ],
    [
      'goes through a function that the passes take away, whose parameter has the name of a texture',
      'out[0] = g(3.) + g(4.);',
      `function g(tex: f32): f32 { return ld(mk()) * tex; }
function mk(): S { return { t: tex, k: 2. }; }
function ld(s: S): f32 { return rd(s.t, 0) * s.k; }`,
    ],
    [
      'is read in a loop near the limit of the passes',
      'out[0] = sum([tex, tex2], out[1] + 1.);',
      `function sum(l: array<RW, 2>, x: f32): f32 { let c = 0.; for (let i: u32 = 0; i < 2; i++) { const a = x * 2.; const b = a * a + a; const d = b * b + a; const e = d * d + b; c += rd(l[i], 0) * (e + d * b + a * a * a) + rd(l[i], 1) * (a * b * d * e); } return c * 0.0001; }`,
    ],
  ])('%s', (_name, main, before) => {
    agreesWithJavaScript(textureEntry(main, before));
  });

  const EACH = 'const l = [tex, tex2]; for (let i: u32 = 0; i < 2; i++)';

  it('leaves the body of a function that reaches no object, also for a kernel function', () => {
    const { module } = bothTake(
      textureEntry(
        `${EACH} { out[0] += rd(l[i], 0) + own(out[1]) + own(out[0]); }`,
        `function own(x: f32): f32 { const y = x * 3.; ${LOOP} return r; }
export function kernel(o: array<f32>): void { o[0] = own(o[1]); }`,
      ),
    ).result;
    expect(module.funcs.filter((f) => f.name.startsWith('own')).map((f) => f.body.length)).toEqual([
      5,
    ]);
  });

  it('is found by an index that two entries give', () => {
    agreesWithJavaScript(
      textureEntries(
        ['out[0] = f(0);', 'out[0] = f(1);'],
        'function f(i: i32): f32 { const l = [tex, tex2]; return rd(l[i], 0); }',
      ),
    );
  });

  it('leaves the name of a function that no entry runs to that function', () => {
    const module = agreesWithJavaScript(
      textureEntry(
        `${EACH} { out[0] += choose(true, rd(l[i], 0)) + choose(true, 1.); }`,
        `function choose(c: bool, v: f32): f32 { let r = v; for (let i: u32 = 0; i < 9; i++) { if (r > 90.) { return r; } r = c ? r * 2. + 1. : r * 3. - 1.; } return r; }
export function _spec0_choose(o: array<f32>): void { o[0] = 7.; }`,
      ),
    );
    const names = module.funcs.map((f) => f.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('adds one struct for the numbers of its type, and reflect() lists none that is not used', () => {
    const structsOf = (main: string, before: string): string[][] => {
      const { module } = bothTake(textureEntry(main, before)).result;
      const listed = reflect(module).structs.map((s) => s.name);
      return [module.structs.map((s) => s.name), listed];
    };
    const LOAD = 'for (let i: u32 = 0; i < 9; i++) { if (rd(o.t, 0) > 90.) { return o.k; } }';
    expect(
      structsOf(
        `const o: S = { t: tex, k: 6. }; ${NEVER} more(o); more(o); out[0] = o.k + ld({ t: tex2, k: out[1] }) + ld({ t: tex2, k: out[0] });`,
        `function more(o: S): void { for (let i: u32 = 0; i < 9; i++) { if (o.k > 90.) { return; } o.k += out[i % 2]; } }
function ld(o: S): f32 { ${LOAD} return o.k * 2.; }`,
      ),
    ).toEqual([['S', 'S_1'], ['S']]);
    expect(
      structsOf(
        `const o: S = { t: tex, k: 6. }; ${NEVER} out[0] = ld(o);`,
        'function ld(o: S): f32 { return rd(o.t, 0) * o.k; }',
      ),
    ).toEqual([['S'], ['S']]);
  });
});
