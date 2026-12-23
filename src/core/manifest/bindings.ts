import type { ModuleDecl } from '../ir/nodes.js';
import { typeKey } from '../ir/types.js';
import type { BindGroup } from '../reflect.js';
import { packLayout, type PackBinding } from '../manifest-types.js';
import { layoutOf } from './layout.js';
import { dataTextureOf } from './data-texture.js';
import { typeOfInjected } from './injected-type.js';

const STAGES = ['vertex', 'fragment', 'compute'] as const;

export function packBindings(m: ModuleDecl, bindGroups: readonly BindGroup[]): PackBinding[] {
  const structs = new Map(m.structs.map((s) => [s.name, s]));
  const decls = new Map(m.bindings.map((b) => [b.name, b]));
  const out: PackBinding[] = [];
  for (const group of bindGroups)
    for (const e of group.entries) {
      const {
        group: g,
        binding,
        name,
        emitted,
        emittedGlsl,
        space,
        access,
        stages,
        owner: _owner,
        glslSpelling: _glsl,
        ...resource
      } = e;
      const decl = decls.get(name);
      const base = {
        name,
        emitted,
        ...(emittedGlsl !== undefined ? { emittedGlsl } : {}),
        space,
        group: g,
        binding,
        ...(access !== undefined ? { access } : {}),
        type: decl !== undefined ? typeKey(decl.type) : typeOfInjected(e),
        resource,
        stages: STAGES.filter((s) => stages.includes(s)),
      };
      if (decl === undefined) {
        out.push({ ...base, injected: true });
        continue;
      }
      const isBuffer = e.resourceKind === 'uniform-buffer' || e.resourceKind === 'storage-buffer';
      if (!isBuffer) {
        out.push(base);
        continue;
      }
      const rule = space === 'uniform' ? 'std140' : 'std430';
      const l = layoutOf(decl.type, rule, structs);
      const dataTexture = dataTextureOf(decl, structs);
      out.push({
        ...base,
        rule,
        ...('none' in l ? { noLayout: l.none } : { layout: packLayout(l) }),
        ...(dataTexture !== undefined ? { dataTexture } : {}),
      });
    }
  return out;
}
