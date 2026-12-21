import { createHash } from 'node:crypto';
import { packSemanticTokens, splitItems } from './pack.js';
import { samplePositions, type SampledPosition } from './sampling.js';
import {
  POSITION_FEATURES,
  INLINE_LIMIT,
  type DocumentCapture,
  type ParityPosition,
  type ParityService,
  type ParitySource,
  type PositionAnswers,
  type PositionFeature,
  type PositionEntry,
  type ValueTable,
  type SourceCapture,
} from './types.js';

export const RENAME_TO = 'parityRenamed';

export interface CaptureStamp {
  readonly commit: string;
  readonly typescript: string;
}

export function attempt(run: () => unknown): unknown {
  try {
    const value = run();
    return value === undefined ? { undefined: true } : value;
  } catch (error) {
    return { thrown: error instanceof Error ? error.message : String(error) };
  }
}

export function stringify(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    typeof v === 'object' && v !== null && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );
}

function intern(value: unknown, table: ValueTable, prefix = 'v'): string {
  const key = prefix + createHash('sha1').update(stringify(value)).digest('hex').slice(0, 10);
  table[key] = value;
  return key;
}

export function answersAt(
  service: ParityService,
  uri: string,
  position: ParityPosition,
  table: ValueTable,
): PositionAnswers {
  const ask: Record<PositionFeature, () => unknown> = {
    hover: () => service.getHover(uri, position),
    definition: () => service.getDefinition(uri, position),
    references: () => service.getReferences(uri, position, { includeDeclaration: true }),
    referencesWithoutDeclaration: () =>
      service.getReferences(uri, position, { includeDeclaration: false }),
    prepareRename: () => service.prepareRename(uri, position),
    rename: () => service.rename(uri, position, RENAME_TO),
    signatureHelp: () => service.getSignatureHelp(uri, position),
    completions: () => service.getCompletions(uri, position),
  };
  return POSITION_FEATURES.map((feature) => {
    const split = splitItems(attempt(ask[feature]), (item) => intern(item, table, 'i'));
    return stringify(split).length <= INLINE_LIMIT ? split : intern(split, table);
  });
}

function entryOf(sampled: SampledPosition) {
  return { ...sampled, classes: sampled.classes.join(',') };
}

function captureDocument(
  service: ParityService,
  uri: string,
  text: string,
  fullIdentifiers: boolean,
  sets: ValueTable,
): DocumentCapture {
  const diagnostics = attempt(() => service.getDiagnostics(uri));
  const semanticTokens = packSemanticTokens(attempt(() => service.getSemanticTokens(uri)));
  const documentSymbols = attempt(() => service.getDocumentSymbols(uri));
  const compiledWgsl = attempt(() => service.getCompiledOutput(uri, 'wgsl'));
  const positions: PositionEntry[] = [];
  let previous: { word: string; serial: string } | undefined;
  for (const sampled of samplePositions(text, fullIdentifiers)) {
    const answers = answersAt(service, uri, sampled, sets);
    const serial = stringify(answers);
    const same =
      previous !== undefined && previous.word === sampled.word && previous.serial === serial;
    previous = { word: sampled.word, serial };
    positions.push(same ? { ...entryOf(sampled), same: true } : { ...entryOf(sampled), answers });
  }
  return {
    uri,
    text,
    diagnostics,
    semanticTokens,
    documentSymbols,
    compiledWgsl,
    positions,
  };
}

export function captureSource(
  service: ParityService,
  source: ParitySource,
  stamp: CaptureStamp,
  sets: ValueTable,
  fullIdentifiers: boolean,
): SourceCapture {
  for (const document of source.documents) service.openDocument(document.uri, document.text);
  return {
    id: source.id,
    kind: source.kind,
    ...stamp,
    fullIdentifiers,
    readable: source.readable,
    documents: source.documents.map((d) =>
      captureDocument(service, d.uri, d.text, fullIdentifiers, sets),
    ),
  };
}
