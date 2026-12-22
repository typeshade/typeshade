import type { QuestionToken, SourceFile } from 'typescript/ast';
import type { ShaderType } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { authorTypeText } from '../context.js';
import { optionalDeclaredType } from '../optional.js';

export function optionalFieldType(
  mapped: ShaderType | undefined,
  questionToken: QuestionToken | undefined,
  field: string,
  owner: string,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): ShaderType | undefined {
  return optionalDeclaredType(
    mapped,
    questionToken,
    `"${field}?" on "${owner}"`,
    sourceFile,
    diagnostics,
    authorTypeText,
  );
}
