import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { failuresOf } from './consumer-gate/compare.js';
import { publishedConsumerErrors } from './consumer-gate/published.js';
import { measureWithTsc } from './consumer-gate/tsc-cli.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const flag = process.argv.indexOf('--tsc');
  const tsc = flag === -1 ? undefined : process.argv[flag + 1];
  if (tsc === undefined) {
    process.stderr.write('consumer gate: --tsc <path of a tsc binary> is required\n');
    process.exit(2);
  }
  const failures = [
    ...failuresOf(measureWithTsc(root, resolve(tsc))),
    ...publishedConsumerErrors(root, resolve(tsc)).map((line) => `published consumer: ${line}`),
  ];
  if (failures.length > 0) {
    process.stderr.write(`consumer gate: ${failures.length} failures\n${failures.join('\n')}\n`);
    process.exit(1);
  }
  process.stdout.write(`consumer gate: passed (${tsc})\n`);
}
