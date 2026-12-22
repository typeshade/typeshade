export interface ParityPosition {
  readonly line: number;
  readonly character: number;
}

export interface ParityService {
  openDocument(uri: string, text: string): void;
  getDiagnostics(uri: string): unknown;
  getSemanticTokens(uri: string): unknown;
  getDocumentSymbols(uri: string): unknown;
  getCompiledOutput(uri: string, target: 'wgsl'): unknown;
  getHover(uri: string, position: ParityPosition): unknown;
  getDefinition(uri: string, position: ParityPosition): unknown;
  getReferences(
    uri: string,
    position: ParityPosition,
    options?: { includeDeclaration?: boolean },
  ): unknown;
  prepareRename(uri: string, position: ParityPosition): unknown;
  rename(uri: string, position: ParityPosition, newName: string): unknown;
  getSignatureHelp(uri: string, position: ParityPosition): unknown;
  getCompletions(uri: string, position: ParityPosition): unknown;
}

export interface ParityHost {
  readonly readDocument: (uri: string) => string | undefined;
}

export type ParityServiceFactory = (host: ParityHost) => ParityService;

export type SourceKind = 'example' | 'fixture';

export interface ParitySourceDocument {
  readonly uri: string;
  readonly text: string;
}

export interface ParitySource {
  readonly id: string;
  readonly kind: SourceKind;
  readonly documents: readonly ParitySourceDocument[];
  readonly readable: Readonly<Record<string, string>>;
  readonly fullIdentifiers: boolean;
}

export const POSITION_FEATURES = [
  'hover',
  'definition',
  'references',
  'referencesWithoutDeclaration',
  'prepareRename',
  'rename',
  'signatureHelp',
  'completions',
] as const;

export type PositionFeature = (typeof POSITION_FEATURES)[number];

export const INLINE_LIMIT = 24;

export type PositionAnswers = readonly unknown[];

export interface PositionEntry {
  readonly line: number;
  readonly character: number;
  readonly word: string;
  readonly classes: string;
  readonly same?: true;
  readonly answers?: PositionAnswers;
}

export interface DocumentCapture {
  readonly uri: string;
  readonly text: string;
  readonly diagnostics: unknown;
  readonly semanticTokens: unknown;
  readonly documentSymbols: unknown;
  readonly compiledWgsl: unknown;
  readonly positions: readonly PositionEntry[];
}

export interface SourceCapture {
  readonly id: string;
  readonly kind: SourceKind;
  readonly commit: string;
  readonly typescript: string;
  readonly fullIdentifiers: boolean;
  readonly readable: Readonly<Record<string, string>>;
  readonly documents: readonly DocumentCapture[];
}

export type ValueTable = Record<string, unknown>;

export interface ParityCorpus {
  readonly sources: readonly SourceCapture[];
  readonly valueTable: ValueTable;
}
