import type { Expr, ModuleDecl, StructDecl } from '../ir/index.js';
import { structT } from '../ir/index.js';
import { bodyHasRaw } from '../passes/opt/expr-utils.js';
import { mapFreeRefs } from '../passes/free-refs.js';
import { UnsupportedFeatureError } from '../backend.js';
import type { TargetSpellings } from '../spelling-plan.js';
import { isBareBlockType } from '../spelling-uniform-blocks.js';

export function lowerBareUniforms(m: ModuleDecl, plan: TargetSpellings): ModuleDecl {
  const names = new Map(
    [...plan.uniformBlocks].map(([name, spelling]) => [plan.bindings.get(name) ?? name, spelling]),
  );
  const blocks = new Map<string, { block: string; member: string }>();
  const structs: StructDecl[] = [];
  const bindings = m.bindings.map((b) => {
    if (b.space !== 'uniform' || b.owner === 'host' || !isBareBlockType(b.type)) return b;
    const spelling = names.get(b.name);
    if (spelling === undefined) return b;
    blocks.set(b.name, spelling);
    structs.push({ name: spelling.block, fields: [{ name: spelling.member, type: b.type }] });
    return { ...b, type: structT(spelling.block) };
  });
  if (blocks.size === 0) return m;
  if (m.funcs.some((f) => bodyHasRaw(f.body)))
    throw new UnsupportedFeatureError(
      'glsl-es300: a bare uniform needs a block member, but raw statements cannot be rewritten',
    );

  const member = (e: Expr & { op: 'varref' }): Expr => {
    const block = blocks.get(e.name);
    if (block === undefined) return e;
    return {
      op: 'member',
      type: e.type,
      field: block.member,
      base: { ...e, type: structT(block.block) },
    };
  };
  return {
    ...m,
    structs: [...m.structs, ...structs],
    bindings,
    funcs: m.funcs.map((f) => mapFreeRefs(f, member)),
  };
}
