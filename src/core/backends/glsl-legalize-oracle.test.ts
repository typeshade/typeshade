import { describe, it, expect } from 'bun:test';
import { compileModule } from 'typeshade';
import { vec4fT, f32T } from 'typeshade/core/ir';
import { fn, module as dslModule, ioStruct, location } from 'typeshade/core/ir';
import { hoistDiscardingCtorArgs, transitivelyDiscardingFns } from './glsl-legalize.js';
import { discardingHelper } from '../testing/glsl-legalize-fixtures.js';

describe('glsl-legalize — CPU oracle differential across the hoist', () => {
  const OutO = ioStruct('OutO', { color: location(0, vec4fT) });
  const helperO = discardingHelper('helper_o');
  const mkO = fn('mk_o', { v: f32T }, OutO.type, ({ v }) => OutO.construct({ color: helperO(v) }));
  const modO = dslModule({ uses: [OutO], funcs: [helperO, mkO] });
  const hoisted = hoistDiscardingCtorArgs(modO);

  it('actually rewrites the fixture (so the differential below is not vacuous)', () => {
    expect([...transitivelyDiscardingFns(modO)].sort()).toEqual(['helper_o', 'mk_o']);
    expect(modO.funcs.find((f) => f.name === 'mk_o')!.body).toHaveLength(1);
    expect(hoisted.funcs.find((f) => f.name === 'mk_o')!.body).toHaveLength(2);
  });

  it('produces identical values on BOTH sides of the discard threshold', () => {
    const before = compileModule(modO);
    const after = compileModule(hoisted);
    expect(after.fns.mk_o(2)).toEqual({ color: [2, 2, 2, 1] });
    expect(after.fns.mk_o(2)).toEqual(before.fns.mk_o(2));
    expect((before.fns.mk_o(-1) as Record<string, unknown>).color).toBeUndefined();
    expect(after.fns.mk_o(-1)).toEqual(before.fns.mk_o(-1));
  });
});
