import type { TsCompilerDiagnostic } from '../compiler/ts/source-file.js';
import type { CheckDiagnostic } from '../language-service/check.js';
import { excerpt, linesOf } from './text.js';

export interface Problem {
  readonly severity: 'error' | 'warning' | 'information' | 'hint';
  readonly code: string;
  readonly source: 'typeshade' | 'typescript';
  readonly message: string;
  readonly line: number;
  readonly character: number;
  readonly length: number;
}

export function fromCheckDiagnostic(d: CheckDiagnostic): Problem {
  return {
    severity: d.severity === 'info' ? 'information' : d.severity,
    code: d.code,
    source: d.source,
    message: d.message,
    line: d.line - 1,
    character: d.column - 1,
    length: d.endLine === d.line ? d.endColumn - d.column : Number.MAX_SAFE_INTEGER,
  };
}

export function fromCompilerDiagnostic(d: TsCompilerDiagnostic): Problem {
  return {
    severity: d.category === 'message' ? 'information' : d.category,
    code: d.code ?? 'TS8000',
    source: 'typeshade',
    message: d.message,
    line: d.line - 1,
    character: d.character - 1,
    length: d.endLine === d.line ? d.endCharacter - d.character : Number.MAX_SAFE_INTEGER,
  };
}

export function countProblems(problems: readonly Problem[]): string {
  const errors = problems.filter((p) => p.severity === 'error').length;
  const warnings = problems.filter((p) => p.severity === 'warning').length;
  const others = problems.length - errors - warnings;
  const parts = [
    errors > 0 ? plural(errors, 'error') : '',
    warnings > 0 ? plural(warnings, 'warning') : '',
    others > 0 ? plural(others, 'note') : '',
  ].filter((part) => part !== '');
  return parts.length === 0 ? 'no problems' : parts.join(', ');
}

const PROBLEM_LIMIT = 40;

export function formatProblems(
  display: string,
  text: string,
  problems: readonly Problem[],
): string {
  const lines = linesOf(text);
  const out = [`${display}: ${countProblems(problems)}`];
  for (const p of problems.slice(0, PROBLEM_LIMIT)) {
    out.push(
      '',
      `${p.severity} ${p.code} [${p.source}] ${display}:${p.line + 1}:${p.character + 1}`,
      `  ${p.message.replace(/\n/g, '\n  ')}`,
      excerpt(lines, p.line, p.character, p.length),
    );
  }
  if (problems.length > PROBLEM_LIMIT) {
    out.push('', `...and ${problems.length - PROBLEM_LIMIT} more.`);
  }
  return out.join('\n');
}

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

export function fenced(language: string, text: string): string {
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
  const fence = '`'.repeat(longest + 1);
  return `${fence}${language}\n${text.replace(/\n$/, '')}\n${fence}`;
}
