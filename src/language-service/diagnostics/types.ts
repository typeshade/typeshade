import type { ts } from '../../compiler/ts/api/index.js';

export interface DiagnosticFilterRule {
  readonly code: number;
  readonly reason: string;
  readonly when: (context: DiagnosticFilterContext, diagnostic: ts.Diagnostic) => boolean;
}

export type DiagnosticSpan = Pick<ts.Diagnostic, 'start' | 'length'>;

export interface DiagnosticFilterContext {
  readonly sourceFile: ts.SourceFile;
  readonly checker: ts.TypeChecker | undefined;
}
