// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import type { Expr, StructDecl } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import { maskWhere } from './classes.js';
import { readingOf } from './read.js';
import { tagIn } from './key-test.js';
import { unionMembers, unionTagCount } from './registry.js';

export function unionInstanceOf(
  value: Expr,
  tested: StructDecl | undefined,
  scope: LoweringScope,
): Expr | undefined {
  const members = unionMembers(value.type);
  if (members === undefined || tested === undefined) return undefined;
  const reading = readingOf(value.type, scope);
  const mask = maskWhere(
    reading.members,
    (m) =>
      m.kind === 'struct' && (m.name === tested.name || reading.extendsStruct(m.name, tested.name)),
  );
  return tagIn(value, mask, unionTagCount(value.type));
}
