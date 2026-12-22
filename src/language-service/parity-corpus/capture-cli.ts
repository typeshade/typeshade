import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CORPUS_CAP_BYTES,
  allSources,
  captureCorpus,
  inProcessRunner,
  sizeOf,
  typescriptVersionOf,
} from './capture.js';
import { isolatedRunner } from './isolated-runner.js';
import { writeCorpus } from './write.js';

function option(name: string): string | undefined {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? undefined : process.argv[at + 1];
}

const root = resolve(option('root') ?? '.');
const commit = option('commit');
if (commit === undefined) {
  throw new Error(
    'usage: capture-cli.ts --root <tree> --commit <sha> [--out <dir>] [--cap-bytes <n>]',
  );
}
const stamp = { commit, typescript: typescriptVersionOf(root) };
const sources = await allSources(root);
const sourceId = option('source');

if (sourceId !== undefined) {
  const source = sources.find((s) => s.id === sourceId);
  if (source === undefined) throw new Error(`no source ${sourceId}`);
  const result = await (await inProcessRunner(root, stamp))(source, option('full') === '1');
  writeFileSync(resolve(option('result') ?? 'result.json'), JSON.stringify(result));
} else {
  const out = resolve(option('out') ?? dirname(fileURLToPath(import.meta.url)));
  const run = process.argv.includes('--in-process')
    ? await inProcessRunner(root, stamp)
    : isolatedRunner(root, stamp);
  const corpus = await captureCorpus(
    sources,
    run,
    (message) => console.error(message),
    Number(option('cap-bytes') ?? CORPUS_CAP_BYTES),
  );
  writeCorpus(out, corpus);
  console.log(
    `${corpus.sources.length} sources, ${sizeOf(corpus)} bytes, ${Object.keys(corpus.valueTable).length} values`,
  );
}
