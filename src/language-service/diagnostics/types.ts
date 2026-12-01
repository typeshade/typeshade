import type ts from 'typescript';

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
