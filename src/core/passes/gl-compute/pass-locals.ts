// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import type { Expr, ModuleDecl } from '../../ir/nodes.js';
import { u32T, vec3uT } from '../../ir/types.js';
import { plannedNames, spellingsOf } from '../../spelling-plan.js';
import { namesAtModuleScope, ownNames } from '../fresh-names.js';
import { GlComputeError } from './constants.js';
import { ctl } from './control-block.js';
import { bin, lit, ref } from './expr.js';

export function passLocals(m: ModuleDecl, size: readonly [number, number, number]) {
  const own = ownNames([...namesAtModuleScope(m), ...plannedNames(spellingsOf(m).glsl)]);
  const vertex = own('vi');
  const out = own('o');
  const idx = ref(own('idx'), u32T);
  const local = ref(own('local'), u32T);
  const lidx = ref(own('lidx'), u32T);
  const wl = ref(own('wl'), u32T);
  const wid = ref(own('wid'), vec3uT);
  const lid = ref(own('lid'), vec3uT);
  const nwg = (k: number): Expr => ctl('nwg', k);
  const v3 = (a: Expr, b: Expr, c: Expr): Expr => ({
    op: 'construct',
    type: vec3uT,
    args: [a, b, c],
  });
  const widValue = v3(
    bin('%', wl, nwg(0)),
    bin('%', bin('/', wl, nwg(0)), nwg(1)),
    bin('/', wl, bin('*', nwg(0), nwg(1))),
  );
  const lidValue = v3(
    bin('%', lidx, lit(size[0])),
    bin('%', bin('/', lidx, lit(size[0])), lit(size[1])),
    bin('/', lidx, lit(size[0] * size[1])),
  );
  const builtin = (name: string | undefined): Expr => {
    switch (name) {
      case 'local_invocation_index':
        return lidx;
      case 'local_invocation_id':
        return lid;
      case 'workgroup_id':
        return wid;
      case 'num_workgroups':
        return v3(nwg(0), nwg(1), nwg(2));
      case 'subgroup_invocation_id':
        return lit(0);
      case 'subgroup_size':
        return lit(1);
      case 'subgroup_id':
        return lidx;
      case 'num_subgroups':
        return lit(size[0] * size[1] * size[2]);
      case 'global_invocation_id':
        return {
          op: 'binop',
          type: vec3uT,
          bop: '+',
          a: {
            op: 'binop',
            type: vec3uT,
            bop: '*',
            a: wid,
            b: v3(lit(size[0]), lit(size[1]), lit(size[2])),
          },
          b: lid,
        };
      default:
        throw new GlComputeError(`a compute entry parameter with no builtin (${name ?? 'none'})`);
    }
  };
  return { own, vertex, out, idx, local, lidx, wl, wid, lid, widValue, lidValue, builtin };
}
