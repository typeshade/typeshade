import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../oracle.js';
import type { ModuleDecl } from '../ir/index.js';
import { inlineSmall } from './inline-small.js';

const ENTRY = `
@fragment export function fs(p: builtin<"position">): location<0, vec4> { return vec4(f32(p.x)); }`;

const wrap = (pick: string): string => `"use typeshade";
${pick}
export function probe(i: i32): f32 { let s = 0.; s += pick(i); return s; }${ENTRY}`;

const SHAPES: Record<string, { pick: string; inlined: boolean }> = {
  'nested if in else, trailing return': {
    pick: `function pick(i: i32): f32 { if (i == 0) { return 10.; } else { if (i == 1) { return 20.; } } return 30.; }`,
    inlined: true,
  },
  'nested if in then, trailing return': {
    pick: `function pick(i: i32): f32 { if (i < 2) { if (i == 1) { return 20.; } } else { return 10.; } return 30.; }`,
    inlined: true,
  },
  'three levels': {
    pick: `function pick(i: i32): f32 { if (i > 0) { if (i > 1) { if (i > 2) { return 40.; } } } return 30.; }`,
    inlined: false,
  },
  'else if chain falling at the end': {
    pick: `function pick(i: i32): f32 { if (i == 0) { return 10.; } else if (i == 1) { return 20.; } else if (i == 2) { let t = 5.; if (i > 5) { return t; } } return 30.; }`,
    inlined: false,
  },
  'fall through then statements': {
    pick: `function pick(i: i32): f32 { let a = 1.; if (i == 0) { return 10.; } else { if (i == 1) { return 20.; } a += 1.; } a += 2.; return a * 10.; }`,
    inlined: true,
  },
  'branch that always returns beside one that falls': {
    pick: `function pick(i: i32): f32 { if (i == 0) { return 10.; } else { if (i == 1) { return 20.; } else { return 25.; } } }`,
    inlined: true,
  },
  'loop between the if and the return': {
    pick: `function pick(i: i32): f32 { let a = 0.; if (i == 0) { return 10.; } else { if (i == 1) { return 20.; } } for (let k = 0; k < 3; k++) { a += 10.; } return a; }`,
    inlined: false,
  },
  'sequential ifs with returns': {
    pick: `function pick(i: i32): f32 { if (i == 0) { return 10.; } if (i == 1) { return 20.; } return 30.; }`,
    inlined: true,
  },
  'two falling branches': {
    pick: `function pick(i: i32): f32 { let a = 0.; if (i == 0) { a = 1.; } else { if (i == 1) { return 20.; } } if (i == 2) { return 25.; } return 30. + a; }`,
    inlined: false,
  },
  'nested block statement before the tail': {
    pick: `function pick(i: i32): f32 { if (i == 0) { return 10.; } else { if (i == 1) { return 20.; } else { let q = 3.; if (i == 2) { return q; } } } return 30.; }`,
    inlined: true,
  },
  'inner declaration shadowing an outer one': {
    pick: `function pick(i: i32): f32 { let q = 1.; if (i > 0) { let q = 5.; if (i == 1) return q; } else return 7.; return q; }`,
    inlined: true,
  },
};

const callsPick = (m: ModuleDecl): boolean =>
  JSON.stringify(m.funcs.find((f) => f.name === 'probe')?.body).includes('"pick"');

const run = (m: ModuleDecl, i: number): number =>
  (compileModule(m).fns.probe as (i: number) => number)(i);

describe('inlineSmall keeps the oracle result of a helper with returns at several depths', () => {
  for (const [name, { pick, inlined }] of Object.entries(SHAPES)) {
    it(name, () => {
      const m = bothTake(wrap(pick)).result.module;
      const out = inlineSmall(m);
      expect(callsPick(out)).toBe(!inlined);
      for (const i of [-1, 0, 1, 2, 3, 4, 7]) expect(run(out, i)).toBe(run(m, i));
    });
  }

  it('emits GLSL and WGSL that keep the nested return', () => {
    const source = `"use typeshade";
${SHAPES['nested if in else, trailing return']!.pick}
function use(i: i32): f32 { let s = 0.; s += pick(i); return s; }
@fragment export function fs(p: builtin<"position">): location<0, vec4> { return vec4(use(i32(p.x))); }`;
    const r = bothTake(source).result;
    expect(r.glsl?.fragment).toContain('mix(mix(30.0, 20.0, (_i1a0 == 1)), 10.0, (_i1a0 == 0))');
    expect(r.wgsl).toContain('select(select(30.0, 20.0, (_i1a0 == 1)), 10.0, (_i1a0 == 0))');
  });
});
