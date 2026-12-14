// Mean opacity of the foam from a debug-35 float frame (`stills ... terms=35`), REPORT.md section 25.
// usage: node tools/foamage.mjs <tag> [...]
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const res = join(dirname(fileURLToPath(import.meta.url)), '..', 'results-realgpu', 'raw');
for (const tag of process.argv.slice(2)) {
  const raw = readFileSync(join(res, `term-${tag}-35.f32`));
  const px = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
  // Foam pixels: water whose simulated amount is above FOAM_TRACE. Old: age 1; fresh: age 0.
  const bins = { all: [0, 0, 0], old: [0, 0, 0], fresh: [0, 0, 0] };
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] !== 7 || !(px[i + 2] > 0.055)) continue;
    const names = ['all'];
    if (px[i + 1] > 0.99) names.push('old');
    if (px[i + 1] < 0.01) names.push('fresh');
    for (const n of names) {
      bins[n][0] += px[i];
      bins[n][1] += px[i] > 0.5 ? 1 : 0;
      bins[n][2]++;
    }
  }
  const line = Object.entries(bins).map(([n, [sum, over, count]]) => `${n}: ${count} px, opacity ${(sum / count).toFixed(3)}, above 0.5 ${((100 * over) / count).toFixed(1)}%`);
  console.log(`${tag} | ${line.join(' | ')}`);
}
