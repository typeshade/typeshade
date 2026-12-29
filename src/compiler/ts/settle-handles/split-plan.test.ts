// Verifies: Rule 8.8
import { describe, expect, it } from 'bun:test';
import { emitModuleAt } from '../../../core/backends/wgsl.js';
import { bothRefuse } from '../../../testing/both-halves.js';
import {
  agreesWithJavaScript,
  textureEntries,
  textureEntry,
} from '../../../testing/texture-programs.js';

const HOLDS =
  'An object or a list here holds a texture: a texture is a resource handle, which is not a ' +
  'value, and no object or list can hold one. Pass each texture as a parameter of its own.';
const CHOOSES =
  'function pk(v: f32): S { if (v > 50.) { return { t: tex2, k: 1. }; } return { t: tex, k: 2. }; }';
const AGAIN = 'function again(l: S): S { return { t: l.t, k: l.k }; }';

describe('a function that one entry gives an object with a chosen texture', () => {
  const chosen = 'out[1] = again(pk(out[0])).k;';
  const known = 'out[1] = rd(again({ t: tex3, k: 1. }).t, 0);';

  it.each([
    ['before an entry that gives it a known one', [chosen, known]],
    ['after an entry that gives it a known one', [known, chosen]],
  ])('is refused %s', (_name, entries) => {
    bothRefuse(textureEntries(entries, `${CHOOSES}\n${AGAIN}`), 'TS8099', HOLDS);
  });

  it('is refused where the call that chooses is an argument of a second call', () => {
    const maker = `class C { constructor(public t: RW, public k: f32) {} }
function f(s: C, v: f32): C { let r = v; for (let i: u32 = 0; i < 3; i++) { r = r * 0.5 + rd(s.t, 0); if (r > 50.) { return new C(tex3, r); } } return new C(tex2, v); }`;
    bothRefuse(
      textureEntry('out[0] = rd(f(new C(f(new C(tex, 1.), 2.).t, 3.), 4.).t, 0);', maker),
      'TS8099',
      HOLDS,
    );
  });
});

describe('a list of textures that a function takes', () => {
  const taken = (size: number): string => {
    const list = Array.from({ length: size }, (_, i) => (i === size - 1 ? 'tex2' : 'tex'));
    return textureEntry(
      `out[0] = low([${list.join(', ')}], 1.);`,
      `function low(l: array<RW, ${String(size)}>, v: f32): f32 { let r = v; for (let i: u32 = 0; i < 9; i++) { r = r * 0.5 + rd(l[${String(size - 1)}], 0); if (r > 50.) { return r; } } return r; }`,
    );
  };

  it('becomes a parameter for each of 16 textures', () => {
    const wgsl = emitModuleAt(agreesWithJavaScript(taken(16)), 'O0');
    const [, parameters] = /fn low\(([^)]*)\)/.exec(wgsl)!;
    expect(parameters!.match(/texture_storage_2d/g)).toHaveLength(16);
  });

  it('is refused where it has 17', () => {
    bothRefuse(taken(17), 'TS8099', HOLDS);
  });
});
