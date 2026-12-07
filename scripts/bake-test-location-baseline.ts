import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  TEST_LOCATION_BASELINE_PATH,
  foundMisplaced,
  readTestLocationBaseline,
} from './test-location-policy.js';

const root = process.cwd();
const found = Object.keys(foundMisplaced(root)).sort();
const known = existsSync(join(root, TEST_LOCATION_BASELINE_PATH))
  ? readTestLocationBaseline(root)
  : found;

const added = found.filter((path) => !known.includes(path));
if (added.length > 0) {
  for (const path of added) console.error(`${path}: misplaced, and not in the baseline`);
  console.error('The baseline only goes down. Move the test beside its source.');
  process.exit(1);
}

writeFileSync(join(root, TEST_LOCATION_BASELINE_PATH), `${JSON.stringify(found, null, 2)}\n`);
console.log(`${TEST_LOCATION_BASELINE_PATH}: ${found.length} files.`);
