import { packSemanticTokens, resolveAnswer } from './pack.js';
import { answersAt, attempt, stringify } from './capture-source.js';
import {
  POSITION_FEATURES,
  type ValueTable,
  type ParityServiceFactory,
  type PositionAnswers,
  type SourceCapture,
} from './types.js';

export interface ParityDifference {
  readonly source: string;
  readonly uri: string;
  readonly feature: string;
  readonly at?: string | undefined;
  readonly old: unknown;
  readonly now: unknown;
}

export function serviceForSource(factory: ParityServiceFactory, captured: SourceCapture) {
  const opened = new Map(captured.documents.map((d) => [d.uri, d.text]));
  const service = factory({
    readDocument: (uri) => opened.get(uri) ?? captured.readable[uri],
  });
  for (const document of captured.documents) service.openDocument(document.uri, document.text);
  return service;
}

const WHOLE_FILE = [
  ['diagnostics', 'getDiagnostics'],
  ['semanticTokens', 'getSemanticTokens'],
  ['documentSymbols', 'getDocumentSymbols'],
] as const;

export const WHOLE_FILE_FEATURES = [
  'diagnostics',
  'semanticTokens',
  'documentSymbols',
  'compiledWgsl',
] as const;

export const ALL_FEATURES: readonly string[] = [...WHOLE_FILE_FEATURES, ...POSITION_FEATURES];

export function compareSource(
  factory: ParityServiceFactory,
  captured: SourceCapture,
  oldTable: ValueTable,
  features: readonly string[] = ALL_FEATURES,
): ParityDifference[] {
  const service = serviceForSource(factory, captured);
  const differences: ParityDifference[] = [];
  const differ = (uri: string, feature: string, old: unknown, now: unknown, at?: string): void => {
    if (stringify(old) !== stringify(now)) {
      differences.push({ source: captured.id, uri, feature, at, old, now });
    }
  };
  for (const document of captured.documents) {
    for (const [field, method] of WHOLE_FILE) {
      const now = attempt(() => service[method](document.uri));
      differ(
        document.uri,
        field,
        document[field],
        field === 'semanticTokens' ? packSemanticTokens(now) : now,
      );
    }
    differ(
      document.uri,
      'compiledWgsl',
      document.compiledWgsl,
      attempt(() => service.getCompiledOutput(document.uri, 'wgsl')),
    );
    let last: PositionAnswers | undefined;
    for (const entry of document.positions) {
      last = entry.answers ?? last;
      if (last === undefined) continue;
      const table: ValueTable = {};
      const now = answersAt(service, document.uri, entry, table);
      const at = `${entry.line}:${entry.character} ${entry.word}`;
      POSITION_FEATURES.forEach((feature, index) => {
        differ(
          document.uri,
          feature,
          resolveAnswer(last?.[index], oldTable),
          resolveAnswer(now[index], table),
          at,
        );
      });
    }
  }
  return differences.filter((d) => features.includes(d.feature));
}
