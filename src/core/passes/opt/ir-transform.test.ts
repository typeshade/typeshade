import { describe, expect, it } from 'bun:test';
import { compile } from '../../../compiler/ts/compile.js';
import type { Expr } from '../../ir/index.js';
import { mapModuleExprs } from './ir-transform.js';

const SOURCE = `"use typeshade";
const K: vec2 = vec2(41., 41.);
let v: f32 = 42.;
export function f(x: f32): f32 { v = 43.; return x + K.x + v; }
`;

describe('mapModuleExprs', () => {
  const module = compile(SOURCE).module;
  const literals = (): number[] => {
    const seen: number[] = [];
    mapModuleExprs(module, (e) => {
      if (e.op === 'lit') seen.push(Number(e.value));
      return e;
    });
    return seen.sort();
  };

  it('visits the initializers of constants and variables, and the function bodies', () => {
    expect(literals()).toEqual([41, 41, 42, 43]);
  });

  it('keeps what the rewrite gives for each', () => {
    const next = (e: Expr): Expr =>
      e.op === 'lit' && typeof e.value === 'number' ? { ...e, value: e.value + 10 } : e;
    const out = mapModuleExprs(module, next);
    expect(out.consts[0]!.valueExpr).toMatchObject({ args: [{ value: 51 }, { value: 51 }] });
    expect(out.vars![0]!.init).toMatchObject({ op: 'lit', value: 52 });
    expect(module.vars![0]!.init).toMatchObject({ op: 'lit', value: 42 });
  });
});
