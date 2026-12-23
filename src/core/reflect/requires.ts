import type { ModuleDecl } from '../ir/index.js';
import { typeKey } from '../ir/index.js';
import { isExternFn } from '../ir/host-functions.js';
import { authoredOf, hostSpelling } from '../host-spelling.js';
import { hostUses, isolateHostSymbols } from '../passes/host-symbols.js';
import type { ExternRequirement } from './entry-types.js';

export function hostRequirements(m: ModuleDecl): readonly ExternRequirement[] {
  const isolated = isolateHostSymbols(m);
  const used = hostUses(isolated.funcs);
  return (isolated.externs ?? [])
    .filter((x) => used.has(x.name))
    .map((x): ExternRequirement => {
      const name = authoredOf(x.name);
      const spelled = {
        wgsl: hostSpelling(x, 'wgsl'),
        glsl: hostSpelling(x, 'glsl'),
      };
      return isExternFn(x)
        ? {
            kind: 'function',
            name,
            ...spelled,
            params: x.params.map((p) => ({
              name: p.name,
              type: typeKey(p.type),
            })),
            result: typeKey(x.ret),
          }
        : {
            kind: 'global',
            name,
            ...spelled,
            type: typeKey(x.type),
            ...(x.stage ? { stage: x.stage } : {}),
          };
    });
}
