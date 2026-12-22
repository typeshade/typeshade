import type { SourceFile } from 'typescript/ast';
import type { Checker, Diagnostic } from 'typescript/sync';
import type { TypeshadeTextSpan } from '../types.js';

export interface DiagnosticFilterRule {
  readonly code: number;
  readonly reason: string;
  readonly when: (context: DiagnosticFilterContext, diagnostic: Diagnostic) => boolean;
}

export type DiagnosticSpan = TypeshadeTextSpan;

export interface DiagnosticFilterContext {
  readonly sourceFile: SourceFile;
  readonly checker: Checker | undefined;
}
