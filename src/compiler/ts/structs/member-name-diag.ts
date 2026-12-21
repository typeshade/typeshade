import type { Node, SourceFile } from 'typescript/ast';
import { structT } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { authorTypeText } from '../context.js';
import { diag } from './diagnostics.js';

export function memberNameDiag(
  sourceFile: SourceFile,
  member: Node,
  owner: string,
): TsCompilerDiagnostic {
  return diag(
    sourceFile,
    member,
    `Field names on "${authorTypeText(structT(owner))}" must be plain identifiers: a WGSL struct ` +
      `member has no other spelling, and a quoted or computed name would not reach the emitted ` +
      `layout.`,
  );
}
