import type { Node } from 'typescript/ast';
import { isSourceFile } from 'typescript/ast/is';
import { writtenDecoratorsOf } from '../attribute-types.js';
import { stageCallOfFunction } from '../stage-call.js';
import type { DeclaredFunction } from '../lower/declared-function.js';

export function needsBody(node: DeclaredFunction, name: string): string {
  const missing = `Function "${name}" needs a body.`;
  if (writtenDecoratorsOf(node).length > 0 || stageCallOfFunction(node) !== undefined)
    return missing;
  const parent: Node = node.parent;
  const where = isSourceFile(parent) ? '' : ' at the top of the file';
  return (
    `${missing} If the host's shader text supplies it, write ` +
    `"declare function ${name}(…)"${where}.`
  );
}
