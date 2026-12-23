import { describe, expect, it } from 'bun:test';
import {
  dpdx,
  externFn,
  f32,
  f32T,
  fn,
  If,
  Let,
  location,
  type ModuleDecl,
  module,
  Return,
} from '../../ir/index.js';
import { hostUniform } from '../../sot.js';
import { uniformityViolations } from '../uniformity.js';

const knob = hostUniform('knob', f32T, { group: 0, binding: 0 });

function branchOnHost(name: string, fromInput: boolean): ModuleDecl {
  const host = externFn(name, { x: f32T }, f32T);
  const edge = fn('edge', { a: f32T }, f32T, ({ a }) => host(a));
  const fs = fn(
    'fs',
    { q: location(0, f32T) },
    f32T,
    ({ q }) => {
      const e = Let('e', edge(fromInput ? q : knob.node));
      If(e.gt(0), () => Return(dpdx(q)));
      return f32(0);
    },
    { stage: 'fragment', retAttr: '@location(0)' },
  );
  return module({ externs: [host.decl], uses: [knob], funcs: [fs] });
}

describe('a helper that calls a host function with the name of a builtin', () => {
  for (const name of ['fwidth', 'dpdx', 'workgroupUniformLoad', 'hostF']) {
    it(`reads the result of ${name} as no more certain than its argument`, () => {
      expect(uniformityViolations(branchOnHost(name, false))).toEqual([]);
      expect(uniformityViolations(branchOnHost(name, true)).map((v) => v.callee)).toEqual(['dpdx']);
    });
  }
});
