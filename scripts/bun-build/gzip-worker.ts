// The size half of `scripts/bun-build/client.ts`. It reads a JSON array of texts on stdin and
// writes the JSON array of their gzip sizes at level 9. Run it with `bun`, never under Node:
// Bun and Node deflate the same text to different sizes, and the budgets are Bun's.
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const texts = JSON.parse(readFileSync(0, 'utf8')) as string[];
process.stdout.write(JSON.stringify(texts.map((text) => gzipSync(text, { level: 9 }).length)));
