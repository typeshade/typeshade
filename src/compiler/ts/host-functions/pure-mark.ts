// Implements: Rule 6.12

import type { FunctionDeclaration, SourceFile } from 'typescript/ast';
import { attributeNameOf, attributeCallArgumentsOf } from '../attribute.js';
import { writtenDecoratorsOf } from '../attribute-types.js';
import { checkAttributeName, STAGE_ATTRIBUTES } from '../builtin-check.js';
import { TS_CODES, type TsCode } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { pushDiag } from '../lower/push-diag.js';
import { writtenName } from '../written-context.js';

export const isMarkedPure = (node: FunctionDeclaration): boolean =>
  writtenDecoratorsOf(node).some((d) => attributeNameOf(d) === 'pure');

export function pureMark(
  node: FunctionDeclaration,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean | undefined {
  const name = writtenName(node.name!);
  const refuse = (
    at: Parameters<typeof pushDiag>[2],
    text: string,
    code: TsCode = TS_CODES.ATTRIBUTE_NAME,
  ): undefined => void pushDiag(diagnostics, sourceFile, at, text, code);
  let pure = false;
  for (const d of writtenDecoratorsOf(node)) {
    const attribute = attributeNameOf(d);
    if (attribute !== 'pure') {
      if (attribute !== undefined && [...STAGE_ATTRIBUTES, 'workgroup_size'].includes(attribute))
        return refuse(
          node.name!,
          `An entry needs a body, and "${name}" is supplied by the host, so it takes no stage ` +
            `attribute.`,
          TS_CODES.FUNCTION_SHAPE,
        );
      checkAttributeName(diagnostics, sourceFile, d, 'a function');
      return undefined;
    }
    if (attributeCallArgumentsOf(d) !== undefined)
      return refuse(d, `"@pure" takes no argument: write "@pure declare function ${name}(…)".`);
    if (pure) return refuse(d, `"@pure" is written twice on "${name}": keep one.`);
    pure = true;
  }
  return pure;
}
