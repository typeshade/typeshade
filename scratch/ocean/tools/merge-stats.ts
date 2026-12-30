import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const raw = join(dirname(fileURLToPath(import.meta.url)), '..', 'results-realgpu', 'raw');
const tag = process.argv[2]!;
const ref = JSON.parse(readFileSync(join(raw, `${tag}-ref-stats.json`), 'utf8'));
const pre = JSON.parse(readFileSync(join(raw, `${tag}-pre-stats.json`), 'utf8'));
ref.stats.grid = pre.stats.grid;
ref.stats.preLimits = pre.stats.limits;
writeFileSync(join(raw, `${tag}-stats.json`), JSON.stringify(ref));
