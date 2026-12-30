import { earlierRecord } from '../../compiler/explain/compare.js';
import type { FileRecord } from '../../compiler/explain/report.js';
import { compareText, NOT_THE_TIME } from '../../compiler/explain/text-compare.js';
import type { EarlierReport } from './earlier-report.js';

function whyNoRecord({ name, withErrors }: EarlierReport, file: string): string {
  if (withErrors.has(file)) return `it had an error in ${name}`;
  return withErrors.size === 0
    ? `${name} does not hold it`
    : `${name} has no record of it, and it has errors of ${[...withErrors].join(', ')}`;
}

export function comparisonText(
  earlier: EarlierReport,
  records: readonly FileRecord[],
  filesNow: readonly string[],
  typeshade: string,
): string {
  const { name, files, withErrors } = earlier;
  const oneOnEachSide = files.length === 1 && filesNow.length === 1 && withErrors.size === 0;
  const compared = new Set<FileRecord>();
  const blocks: string[] = [];
  for (const file of filesNow) {
    const now = records.find((r) => r.file === file);
    const before = earlierRecord(files, file, oneOnEachSide);
    if (now === undefined)
      blocks.push(`${file}: not compared, it or a file that it imports has an error now\n\n`);
    else if (before === undefined)
      blocks.push(`${file}: not compared, ${whyNoRecord(earlier, file)}\n\n`);
    else {
      compared.add(before);
      blocks.push(compareText(before, now, name));
    }
  }
  const named = new Set(filesNow);
  const others = files.filter((f) => !compared.has(f) && !named.has(f.file)).map((f) => f.file);
  if (others.length > 0) blocks.push(`not compared, only in ${name}: ${others.join(', ')}\n\n`);
  if (compared.size > 0) {
    if (earlier.typeshade !== typeshade)
      blocks.push(
        `${name} is of typeshade ${earlier.typeshade}, and this is ${typeshade}: the compiler can be the cause of a change\n\n`,
      );
    blocks.push(`${NOT_THE_TIME}\n\n`);
  }
  return blocks.join('');
}
