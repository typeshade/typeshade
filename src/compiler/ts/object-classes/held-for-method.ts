// Implements: Rule 8.17, Rule 8.25 (docs/language-design.md; traced in reqs/).
import type { Node, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import { u32T, type ShaderType } from '../../../core/ir/types.js';
import { irNameOf, type LoweringScope } from '../context.js';
import { isValueType } from '../function-values/captured.js';
import { cellIndexName } from '../function-values/cells/index-names.js';
import { celledIn } from '../function-values/cells/registry.js';
import { LITERAL_METHOD, isIndexed } from '../function-values/cells/requests.js';
import { holdShared, isFixedSize, sharedBinding } from '../function-values/shared-capture.js';

export function heldForMethod(
  decl: Node,
  changed: boolean,
  structName: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
): { readonly value: Expr; readonly cell?: ShaderType } | undefined {
  const binding = sharedBinding(decl, scope);
  if (binding === undefined || !isFixedSize(binding.type)) return undefined;
  const owner = scope.owner()!.name;
  const irName = irNameOf(binding);
  const index: Expr = { op: 'varref', type: u32T, name: cellIndexName(irName) };
  if (celledIn(owner).get(irName)?.existing === true) return { value: index, cell: binding.type };
  if (isValueType(binding.type) && !changed && !isIndexed(sourceFile, owner, irName)) {
    return undefined;
  }
  const value: Expr = {
    op: binding.kind === 'param' ? 'param' : 'varref',
    type: binding.type,
    name: irName,
  };
  const held = holdShared(
    binding,
    value,
    decl,
    changed,
    { node: decl, shown: LITERAL_METHOD, structName },
    sourceFile,
    scope,
  );
  return {
    value: held.value,
    ...(held.slot.cell !== undefined ? { cell: held.slot.cell } : {}),
  };
}
