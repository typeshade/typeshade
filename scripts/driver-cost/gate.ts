import { compare, type Row } from './compare.js';
import { emitCorpus } from './emit-corpus.js';
import { corpusSlots, entriesOf } from './entries.js';
import { publish, ROW_HEAD, rowTable, table, unmeasuredTable, cell } from './report.js';
import { measureSlots } from './run.js';
import { prepareRadv } from './tools.js';
import { DEFAULT_VARIANT, type Corpus, type Entry, type Unmeasured } from './types.js';
import type { Args } from './args.js';

const MEASURED_SHARE = 0.95;
const HEADING = '## Driver cost (Mesa RADV, navi21)';

const unmeasuredOf = (corpus: Corpus, entries: readonly Entry[]): Unmeasured[] => [
  ...corpus.unmeasured,
  ...entries.flatMap((e) => (e.error === undefined ? [] : [{ id: e.id, reason: e.error }])),
];

function single(entries: readonly Entry[]): string {
  return table(
    ['entry', ...ROW_HEAD.slice(2)],
    entries.flatMap(({ id, stats }) =>
      stats === undefined
        ? []
        : [[cell(id), ...[stats.instructions, stats.sgprs, stats.vgprs].map(String)]],
    ),
  );
}

const counts = (rows: readonly Row[]): string =>
  [...new Set(rows.map((r) => r.status))]
    .map((s) => `${s}: ${String(rows.filter((r) => r.status === s).length)}`)
    .join(', ');

export async function gate(args: Args, root: string, scratch: string): Promise<number> {
  const radv = prepareRadv(scratch);
  const [head, base] = await Promise.all([
    emitCorpus(root, scratch, 'head'),
    args.base === undefined ? undefined : emitCorpus(args.base, scratch, 'base'),
  ]);
  const headSlots = corpusSlots(head, DEFAULT_VARIANT);
  const baseSlots = base === undefined ? [] : corpusSlots(base, DEFAULT_VARIANT);
  const outcomes = await measureSlots(radv, scratch, [...headSlots, ...baseSlots]);
  const entries = entriesOf(headSlots, outcomes);
  const unmeasured = unmeasuredOf(head, entries);
  const measured = entries.filter((e) => e.stats !== undefined).length;
  if (measured < entries.length * MEASURED_SHARE)
    throw new Error(
      `only ${String(measured)} of ${String(entries.length)} entries were measured; the first reason: ${unmeasured.at(-1)!.reason}`,
    );
  const summary = `${radv.device}: ${String(measured)} entries measured, ${String(unmeasured.length)} not measured.`;
  if (base === undefined) {
    publish(args, [HEADING, summary, single(entries), unmeasuredTable(unmeasured)].join('\n\n'), {
      device: radv.device,
      entries,
      unmeasured,
    });
    return 0;
  }
  const rows = compare(
    { entries: entriesOf(baseSlots, outcomes), unmeasured: base.unmeasured },
    { entries, unmeasured: head.unmeasured },
  );
  const moved = rows.filter((r) => r.status !== 'same');
  const regressions = rows.filter((r) => r.status === 'regression');
  const broken = rows.filter((r) => r.status === 'broken');
  publish(
    args,
    [
      HEADING,
      `${summary} ${counts(rows)}.`,
      regressions.length === 0
        ? 'No entry grew by more than 5% and 16 instructions.'
        : `**${String(regressions.length)} entries grew by more than 5% and 16 instructions.**`,
      ...(broken.length === 0
        ? []
        : [`**${String(broken.length)} entries compile on the base and not on this checkout.**`]),
      'An unrolled loop has more instructions and can still run faster: a grown entry is a question for the reviewer.',
      moved.length === 0 ? 'No entry differs from the base.' : rowTable(moved),
      unmeasuredTable(unmeasured),
      `<details><summary>Not measured on the base</summary>\n\n${unmeasuredTable(base.unmeasured)}\n\n</details>`,
      `<details><summary>Every entry</summary>\n\n${rowTable(rows)}\n\n</details>`,
    ].join('\n\n'),
    { device: radv.device, rows, unmeasured, baseUnmeasured: base.unmeasured },
  );
  return regressions.length + broken.length === 0 ? 0 : 1;
}
