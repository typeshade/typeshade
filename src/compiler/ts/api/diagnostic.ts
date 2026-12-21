import type { DiagnosticCategory, Diagnostic as ApiDiagnostic } from 'typescript/sync';
import type { SourceFile } from 'typescript/ast';

export interface DiagnosticMessageChain {
  readonly messageText: string;
  readonly category: DiagnosticCategory;
  readonly code: number;
  readonly next?: readonly DiagnosticMessageChain[] | undefined;
}

export interface DiagnosticRelatedInformation {
  readonly category: DiagnosticCategory;
  readonly code: number;
  readonly file: SourceFile | undefined;
  readonly start: number | undefined;
  readonly length: number | undefined;
  readonly messageText: string | DiagnosticMessageChain;
}

export interface Diagnostic extends DiagnosticRelatedInformation {
  readonly source?: string | undefined;
  readonly reportsUnnecessary?: boolean | undefined;
  readonly reportsDeprecated?: boolean | undefined;
  readonly relatedInformation?: readonly DiagnosticRelatedInformation[] | undefined;
}

function chainOf(diagnostic: ApiDiagnostic): DiagnosticMessageChain {
  return {
    messageText: diagnostic.text,
    category: diagnostic.category as DiagnosticCategory,
    code: diagnostic.code,
    next: diagnostic.messageChain?.map(chainOf),
  };
}

export function fromApiDiagnostic(
  diagnostic: ApiDiagnostic,
  file: SourceFile | undefined,
): Diagnostic {
  const chained = diagnostic.messageChain !== undefined && diagnostic.messageChain.length > 0;
  return {
    category: diagnostic.category as DiagnosticCategory,
    code: diagnostic.code,
    file,
    start: diagnostic.pos,
    length: diagnostic.end - diagnostic.pos,
    messageText: chained ? chainOf(diagnostic) : diagnostic.text,
    source: diagnostic.source,
    reportsUnnecessary: diagnostic.reportsUnnecessary,
    reportsDeprecated: diagnostic.reportsDeprecated,
    relatedInformation: diagnostic.relatedInformation?.map((related) =>
      fromApiDiagnostic(related, file),
    ),
  };
}

export function flattenDiagnosticMessageText(
  messageText: string | DiagnosticMessageChain | undefined,
  newLine: string,
  indent = 0,
): string {
  if (messageText === undefined) return '';
  if (typeof messageText === 'string') return messageText;
  const pad = indent === 0 ? '' : newLine + '  '.repeat(indent);
  const head = pad + messageText.messageText;
  const tail = (messageText.next ?? [])
    .map((next) => flattenDiagnosticMessageText(next, newLine, indent + 1))
    .join('');
  return head + tail;
}
