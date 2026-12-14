import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { failuresOf } from './consumer-gate/compare.js';
import { measure } from './consumer-gate/run.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const failures = failuresOf(measure(root));
  if (failures.length > 0) {
    process.stderr.write(`consumer gate: ${failures.length} failures\n${failures.join('\n')}\n`);
    process.exit(1);
  }
  process.stdout.write('consumer gate: passed\n');
}
