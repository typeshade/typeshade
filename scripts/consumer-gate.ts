import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { failuresOf } from './consumer-gate/compare.js';
import { measure } from './consumer-gate/run.js';
import { measureWithTsc } from './consumer-gate/tsc-cli.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const flag = process.argv.indexOf('--tsc');
  const tsc = flag === -1 ? undefined : process.argv[flag + 1];
  if (flag !== -1 && tsc === undefined) {
    process.stderr.write('consumer gate: --tsc needs the path of a tsc binary\n');
    process.exit(2);
  }
  const failures = failuresOf(
    tsc === undefined ? measure(root) : measureWithTsc(root, resolve(tsc)),
  );
  if (failures.length > 0) {
    process.stderr.write(`consumer gate: ${failures.length} failures\n${failures.join('\n')}\n`);
    process.exit(1);
  }
  process.stdout.write(`consumer gate: passed${tsc === undefined ? '' : ` (${tsc})`}\n`);
}
