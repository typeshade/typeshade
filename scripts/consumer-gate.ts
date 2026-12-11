import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { baselineOf, failuresOf, totalOf, type Baseline } from './consumer-gate/compare.js';
import { measure } from './consumer-gate/run.js';

export const CONSUMER_BASELINE_PATH = 'scripts/consumer-gate-baseline.json';

export function readConsumerBaseline(root: string): Baseline {
  return JSON.parse(readFileSync(join(root, CONSUMER_BASELINE_PATH), 'utf8')) as Baseline;
}

export function isPinnedTypeScript(root: string): boolean {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
    devDependencies: { typescript: string };
  };
  return ts.version === pkg.devDependencies.typescript;
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const measured = measure(root);
  if (process.argv.includes('--bake')) {
    const baseline = baselineOf(measured);
    writeFileSync(join(root, CONSUMER_BASELINE_PATH), `${JSON.stringify(baseline, null, 2)}\n`);
    process.stdout.write(`consumer gate: baked ${totalOf(baseline)} entries\n`);
  } else {
    const failures = failuresOf(measured, readConsumerBaseline(root), isPinnedTypeScript(root));
    if (failures.length > 0) {
      process.stderr.write(`consumer gate: ${failures.length} failures\n${failures.join('\n')}\n`);
      process.exit(1);
    }
    process.stdout.write('consumer gate: passed\n');
  }
}
