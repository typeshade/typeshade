import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { packJson } from './write.js';
import { captureSource, type CaptureStamp } from './capture-source.js';
import { mapLimited } from './map-limited.js';
import { diskReader, exampleSources, fixtureSources } from './sources.js';
import type {
  ValueTable,
  ParityCorpus,
  ParityServiceFactory,
  ParitySource,
  SourceCapture,
} from './types.js';

export const CORPUS_CAP_BYTES = 4 * 1024 * 1024;

export async function serviceFactoryOf(root: string): Promise<ParityServiceFactory> {
  const entry = join(root, 'src', 'language-service', 'index.ts');
  const module = (await import(pathToFileURL(entry).href)) as {
    createTypeshadeLanguageService: (host: object) => never;
  };
  return (host) => module.createTypeshadeLanguageService(host);
}

export function typescriptVersionOf(root: string): string {
  const manifest = JSON.parse(
    readFileSync(join(root, 'node_modules', 'typescript', 'package.json'), 'utf8'),
  ) as { version: string };
  return manifest.version;
}

export function captureOne(
  factory: ParityServiceFactory,
  source: ParitySource,
  reader: (uri: string) => string | undefined,
  stamp: CaptureStamp,
  sets: ValueTable,
  fullIdentifiers: boolean,
): SourceCapture {
  const opened = new Map(source.documents.map((d) => [d.uri, d.text]));
  const readable: Record<string, string> = {};
  const service = factory({
    readDocument: (uri) => {
      const own = opened.get(uri);
      if (own !== undefined) return own;
      const text = reader(uri);
      if (text !== undefined) readable[uri] = text;
      return text;
    },
  });
  return captureSource(service, { ...source, readable }, stamp, sets, fullIdentifiers);
}

export function sizeOf(corpus: ParityCorpus): number {
  const sources = corpus.sources.reduce((sum, s) => sum + packJson(s).length, 0);
  return sources + packJson(corpus.valueTable).length;
}

export interface Captured {
  readonly capture: SourceCapture;
  readonly sets: ValueTable;
}

export type SourceRunner = (source: ParitySource, full: boolean) => Promise<Captured>;

export async function inProcessRunner(root: string, stamp: CaptureStamp): Promise<SourceRunner> {
  const factory = await serviceFactoryOf(root);
  const reader = diskReader(root);
  return async (source, full) => {
    const sets: ValueTable = {};
    return { capture: captureOne(factory, source, reader, stamp, sets, full), sets };
  };
}

export async function allSources(root: string): Promise<ParitySource[]> {
  return [...exampleSources(root), ...(await fixtureSources(root))];
}

function merged(captured: readonly Captured[]): ParityCorpus {
  const valueTable: ValueTable = {};
  for (const c of captured) Object.assign(valueTable, c.sets);
  return { sources: captured.map((c) => c.capture), valueTable };
}

export async function captureCorpus(
  sources: readonly ParitySource[],
  run: SourceRunner,
  progress: (message: string) => void = () => {},
  capBytes: number = CORPUS_CAP_BYTES,
): Promise<ParityCorpus> {
  const runLogged = async (source: ParitySource, full: boolean): Promise<Captured> => {
    const result = await run(source, full);
    progress(`${source.id} full=${full} ${JSON.stringify(result.capture).length} bytes`);
    return result;
  };
  const captured = await mapLimited(sources, (source) => runLogged(source, source.fullIdentifiers));
  for (;;) {
    const corpus = merged(captured);
    if (sizeOf(corpus) <= capBytes) return corpus;
    const index = captured
      .map((c, i) => ({ c, i }))
      .filter(({ c }) => c.capture.kind === 'example' && c.capture.fullIdentifiers)
      .sort(
        (a, b) => JSON.stringify(b.c.capture).length - JSON.stringify(a.c.capture).length,
      )[0]?.i;
    if (index === undefined) {
      throw new Error(
        `the corpus is over the cap (${sizeOf(corpus)} bytes) with no example left to demote`,
      );
    }
    captured[index] = await runLogged(sources[index]!, false);
  }
}
