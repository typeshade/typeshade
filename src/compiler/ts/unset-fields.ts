import type { SourceFile } from 'typescript/ast';
import type { ModuleDecl } from '../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { classFunctionOf } from './lower/class-methods/model.js';
import { constructionRules } from './unset-fields/construction-rules.js';
import { firstUnset, isUnset } from './unset-fields/shape.js';
import { UnsetWalk } from './unset-fields/walk.js';

export function refuseUnsetReads(
  m: ModuleDecl,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const built = m.funcs.filter((f) => {
    const site = classFunctionOf(f)?.constructs;
    return site !== undefined && site.level === 0 && site.chain.length > 1 && site.isBuilt;
  });
  if (built.length === 0 || diagnostics.some((d) => d.category === 'error')) return;
  const rules = constructionRules(m.structs ?? [], sourceFile, diagnostics);
  const walk = new UnsetWalk(new Map(m.funcs.map((f) => [f.name, f])), rules);
  for (const f of built) {
    const { value } = walk.settle(f);
    if (value === 'set' || isUnset(value)) continue;
    for (const part of value.parts.values()) {
      const held = isUnset(part) ? undefined : firstUnset(part);
      if (held !== undefined) rules.refuse(held.says, f.span);
    }
  }
}
