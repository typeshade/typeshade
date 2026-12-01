import type { ShaderType, ModuleDecl, BindingDecl, Expr } from '../../ir/index.js';
import { UnsupportedFeatureError } from '../../backend.js';
import { mapExpr, mapStmt } from '../../passes/opt/ir-transform.js';

export function lowerHostLooseBlocks(m: ModuleDecl): ModuleDecl {
  const loose = m.bindings.filter(
    (b) => b.type.kind === 'struct' && b.owner === 'host' && b.glsl === 'loose',
  );
  if (loose.length === 0) return m;

  const structsMap = new Map(m.structs.map((s) => [s.name, s]));
  const flat = new Map<string, Map<string, ShaderType>>();
  const flatBindings: BindingDecl[] = [];
  const claimed = new Map<string, string>();

  for (const b of loose) {
    const decl = structsMap.get((b.type as { name: string }).name);
    if (!decl)
      throw new UnsupportedFeatureError(
        `glsl-es300: hostBlock '${b.name}' declares struct '${(b.type as { name: string }).name}', which the module does not carry — pass it in \`structs\``,
      );
    const fields = new Map<string, ShaderType>();
    for (const f of decl.fields) {
      const prior = claimed.get(f.name);
      if (prior !== undefined)
        throw new UnsupportedFeatureError(
          `glsl-es300: loose hostBlock member '${f.name}' is declared by both '${prior}' and '${b.name}' — flattened members share the default block, so their names must be unique`,
        );
      claimed.set(f.name, b.name);
      fields.set(f.name, f.type);
      flatBindings.push({
        group: b.group,
        binding: b.binding,
        name: f.name,
        space: 'uniform',
        type: f.type,
        owner: 'host',
        ...(b.precision ? { precision: b.precision } : {}),
      });
    }
    flat.set(b.name, fields);
  }

  const looseNames = new Set(loose.map((b) => b.name));
  const rewrite = (e: Expr): Expr =>
    mapExpr(e, (x) => {
      if (x.op !== 'member') return x;
      const base = x.base;
      if (base.op !== 'varref' || !looseNames.has(base.name)) return x;
      const t = flat.get(base.name)!.get(x.field);
      if (t === undefined)
        throw new UnsupportedFeatureError(
          `glsl-es300: loose hostBlock '${base.name}' has no member '${x.field}'`,
        );
      return { op: 'varref', type: t, name: x.field };
    });

  return {
    ...m,
    structs: m.structs.filter(
      (s) => !loose.some((b) => (b.type as { name: string }).name === s.name),
    ),
    bindings: [...m.bindings.filter((b) => !looseNames.has(b.name)), ...flatBindings],
    funcs: m.funcs.map((f) => ({ ...f, body: f.body.map((s) => mapStmt(s, rewrite)) })),
  };
}
