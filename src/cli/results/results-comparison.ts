import { earlierRecord } from '../../compiler/pairing.js';
import { compareFile } from '../../compiler/results/compare.js';
import { comparisonText } from '../../compiler/results/compare-text.js';
import type { Computed } from '../../compiler/results/file-results.js';
import { NOT_PROOF } from '../../compiler/results/layout.js';
import type { SavedResults } from './saved-results.js';

function whyNoRecord({ name, withErrors }: SavedResults, file: string): string {
  if (withErrors.has(file)) return `it had an error in ${name}`;
  return withErrors.size === 0
    ? `${name} does not hold it`
    : `${name} has no record of it, and it has errors of ${[...withErrors].join(', ')}`;
}

export function resultsComparisonText(
  saved: SavedResults,
  computed: readonly Computed[],
  filesNow: readonly string[],
  typeshade: string,
): string {
  const { name, files, withErrors } = saved;
  const oneOnEachSide = files.length === 1 && filesNow.length === 1 && withErrors.size === 0;
  const used = new Set<string>();
  const blocks: string[] = [];
  for (const file of filesNow) {
    const now = computed.find((c) => c.record.file === file);
    const before = earlierRecord(files, file, oneOnEachSide);
    if (now === undefined)
      blocks.push(`${file}: not compared, it or a file that it imports has an error now\n\n`);
    else if (before === undefined)
      blocks.push(`${file}: not compared, ${whyNoRecord(saved, file)}\n\n`);
    else {
      used.add(before.file);
      const against = before.file === file ? name : `${before.file} of ${name}`;
      blocks.push(comparisonText(file, against, compareFile(before, now), now));
    }
  }
  const named = new Set(filesNow);
  const others = files.map((f) => f.file).filter((f) => !used.has(f) && !named.has(f));
  if (others.length > 0) blocks.push(`not compared, only in ${name}: ${others.join(', ')}\n\n`);
  if (used.size > 0) {
    if (saved.typeshade !== typeshade)
      blocks.push(
        `${name} is of typeshade ${saved.typeshade}, and this is ${typeshade}: the compiler can be the cause of a change\n\n`,
      );
    blocks.push(`${NOT_PROOF}\n\n`);
  }
  return blocks.join('');
}
