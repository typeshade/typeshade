// Verifies: Rule 3.2.

import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { bothTake } from '../../testing/both-halves.js';
import type { ModuleDecl } from '../ir/nodes.js';
import {
  entryFieldNames,
  familyIndices,
  freshTemp,
  indexPast,
  namesInModule,
  namesVisibleIn,
  nextFamilyIndex,
  tempCounter,
} from './fresh-names.js';

const SOURCE = `"use typeshade";
const scale = 2.;
interface In { _cse0: location<0, f32>; }
interface Out { p: builtin<"position">; _cse0: location<0, f32>; extra: location<1, f32>; }
function helper(_gv0: f32): f32 { const kept = _gv0 * scale; return kept; }
@vertex export function v(i: builtin<"vertex_index">): Out { const w = helper(f32(i)); return { p: vec4(w, w, 0., 1.), _cse0: w, extra: w }; }
@fragment export function f(s: In, extra: location<1, f32>): vec4 { const local = s._cse0 + extra; return vec4(local, 0., 0., 1.); }
`;

function moduleOf(): ModuleDecl {
  return bothTake(SOURCE).result.module;
}

const funcOf = (m: ModuleDecl, name: string) => m.funcs.find((f) => f.name === name)!;

describe('namesInModule lists every name a module declares in any scope (Rule 3.2)', () => {
  it('holds the module scope, the parameters and locals of every function', () => {
    const names = namesInModule(moduleOf());
    expect([...names]).toEqual(
      expect.arrayContaining(['scale', 'helper', 'v', 'f', '_gv0', 'kept', 'w', 'local', 'extra']),
    );
  });

  it('holds what namesVisibleIn holds for each function', () => {
    const m = moduleOf();
    const all = namesInModule(m);
    for (const f of m.funcs)
      for (const name of namesVisibleIn(m, f)) expect(all.has(name)).toBe(true);
  });
});

describe('namesVisibleIn lists the names a compiler temporary must not take (Rule 3.2)', () => {
  it('lists the module scope, the parameters and the locals of a helper, and no entry field', () => {
    const m = moduleOf();
    const names = namesVisibleIn(m, funcOf(m, 'helper'));
    expect([...names]).toEqual(
      expect.arrayContaining(['scale', 'helper', 'v', 'f', '_gv0', 'kept']),
    );
    expect(names.has('_cse0')).toBe(false);
  });

  it('lists the parameters, the locals and the interface fields of each entry', () => {
    const m = moduleOf();
    const fragment = namesVisibleIn(m, funcOf(m, 'f'));
    expect([...fragment]).toEqual(expect.arrayContaining(['s', 'extra', 'local', '_cse0']));
    expect(entryFieldNames(m, funcOf(m, 'f'))).toEqual(['_cse0']);
    expect(entryFieldNames(m, funcOf(m, 'v'))).toEqual(['p', '_cse0', 'extra']);
    expect(entryFieldNames(m, funcOf(m, 'helper'))).toEqual([]);
  });
});

describe('freshTemp numbers a temporary from the seed and skips each taken name (Rule 3.2)', () => {
  it('starts at 0 when no name of the family exists', () => {
    const counter = tempCounter(['_cse'], new Set(['x', '_cse_a', '_cseX']), new Set(['_cse5']));
    expect(freshTemp('_cse', counter)).toBe('_cse0');
    expect(freshTemp('_cse', counter)).toBe('_cse1');
  });

  it('seeds past the family names of the seed set, and skips a taken name', () => {
    const counter = tempCounter(
      ['_lc', '_sc'],
      new Set(['_lc2', '_sc4']),
      new Set(['_lc5', '_sc6']),
    );
    expect(counter.n).toBe(5);
    expect(freshTemp('_lc', counter)).toBe('_lc6');
    expect(freshTemp('_sc', counter)).toBe('_sc7');
  });

  it('reads only the digits that follow the prefix', () => {
    expect(indexPast('_cse', new Set(['_cse3', '_cse12', '_cse7x', '_cse', 'a_cse9']))).toBe(13);
  });
});

describe('a program with no clashing name keeps the numbering of its temporaries (Rule 3.2)', () => {
  it('names the temporaries of a program whose authored names are nearby but distinct', () => {
    const source = `"use typeshade";
declare const st: storage<f32[]>;
const _cse5 = 0.25;
const _lc7 = 0.5;
interface O { p: builtin<"position">; }
@vertex export function v(i: builtin<"vertex_index">): O { return { p: vec4(f32(i), 0., 0., 1.) }; }
@fragment export function f(): vec4 { return vec4(_cse5 + st[2] * st[3], _lc7 + st[2] * st[3], 0., 1.); }
`;
    const { result } = bothTake(source);
    expect(compile(source).wgsl).toBe(result.wgsl);
    expect(result.wgsl).toContain('let _lc0 = ');
    expect(result.wgsl).not.toContain('_lc1');
  });
});

describe('familyIndices and nextFamilyIndex skip the used indices of a family (Rule 3.2)', () => {
  const UNROLL = /^_u(\d+)_/;

  it('reads the first group of digits of each name that matches the family', () => {
    const used = familyIndices(UNROLL, ['_u0_t', '_u12_x', '_u3', 'u4_t', '_ux_t', '_u00_t', 'a']);
    expect([...used].sort((a, b) => a - b)).toEqual([0, 12]);
  });

  it('returns each index once, skipping the used ones', () => {
    const counter = { n: 0, used: new Set([0, 1, 3]) };
    expect([nextFamilyIndex(counter), nextFamilyIndex(counter), nextFamilyIndex(counter)]).toEqual([
      2, 4, 5,
    ]);
  });

  it('counts from the seed when no index is used', () => {
    const counter = { n: 7 };
    expect([nextFamilyIndex(counter), nextFamilyIndex(counter)]).toEqual([7, 8]);
  });
});
