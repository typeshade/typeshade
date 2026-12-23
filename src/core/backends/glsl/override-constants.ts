// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).

import type { Expr, ModuleDecl, OverrideDecl } from '../../ir/index.js';
import { bodyHasRaw } from '../../passes/opt/expr-utils.js';
import { mapExpr, mapModuleExprs } from '../../passes/opt/ir-transform.js';
import { freshSpelling } from '../../passes/variable-names.js';
import { glslCannotSpell } from '../../reserved-words.js';
import { collisionSet, inheritSpellings } from '../../spelling-plan.js';
import { glslType } from './spelling.js';

export interface OverrideConstants {
  readonly module: ModuleDecl;
  readonly constantOf: ReadonlyMap<string, string>;
}

export function readOverridesAsConstants(m: ModuleDecl): OverrideConstants {
  const constantOf = new Map<string, string>();
  if (!m.overrides?.length || m.funcs.some((f) => bodyHasRaw(f.body)))
    return { module: m, constantOf };
  const taken = collisionSet(m, 'glsl');
  for (const { name } of m.overrides) {
    const constant = freshSpelling(`ov_${name}`, (c) => taken.has(c), glslCannotSpell);
    taken.add(constant);
    constantOf.set(name, constant);
  }
  const read = (e: Expr): Expr =>
    e.op === 'overrideref' ? { ...e, name: constantOf.get(e.name) ?? e.name } : e;
  const module: ModuleDecl = {
    ...mapModuleExprs(m, read),
    consts: m.consts.map((c) =>
      c.valueExpr === undefined ? c : { ...c, valueExpr: mapExpr(c.valueExpr, read) },
    ),
    ...(m.vars && {
      vars: m.vars.map((v) => (v.init === undefined ? v : { ...v, init: mapExpr(v.init, read) })),
    }),
  };
  return { module: inheritSpellings(module, m), constantOf };
}

export function overrideLines(
  o: OverrideDecl,
  define: string,
  constantOf: ReadonlyMap<string, string>,
): string {
  const constant = constantOf.get(o.name);
  if (constant === undefined) return define;
  const precision = o.type.kind === 'scalar' && o.type.scalar === 'bool' ? '' : 'highp ';
  return `${define}\nconst ${precision}${glslType(o.type)} ${constant} = ${o.name};\n#undef ${o.name}`;
}
