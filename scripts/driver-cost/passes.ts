import { emitCorpus } from './emit-corpus.js';
import { corpusSlots, entriesOf, type Slot } from './entries.js';
import { summarizePass, type Change } from './pass-summary.js';
import { cell, publish, table, unmeasuredTable } from './report.js';
import { measureSlots } from './run.js';
import { prepareRadv } from './tools.js';
import { DEFAULT_VARIANT, NO_FINAL_PASS } from './types.js';
import type { Args } from './args.js';

const EVERY = 'all passes';

const text = (slot: Slot): string => slot.job?.wgsl ?? slot.error ?? '';

function changedEntries(slots: readonly Slot[], others: readonly Slot[]): Set<string> {
  const other = new Map(others.map((s) => [s.id, text(s)]));
  return new Set(slots.filter((s) => other.get(s.id) !== text(s)).map((s) => s.id));
}

const changes = (list: readonly Change[]): string =>
  list.map((c) => `${cell(c.id)} ${c.delta > 0 ? '+' : ''}${String(c.delta)}`).join('<br>');

export async function passes(args: Args, root: string, scratch: string): Promise<number> {
  const radv = prepareRadv(scratch);
  const corpus = await emitCorpus(root, scratch, 'passes', true);
  const slots = new Map(
    [DEFAULT_VARIANT, ...corpus.passes].map((v) => [v, corpusSlots(corpus, v)]),
  );
  const drift = changedEntries(slots.get(DEFAULT_VARIANT)!, slots.get(EVERY)!);
  if (drift.size > 0)
    throw new Error(
      `the emit with every pass differs from the default emit: ${[...drift].join(', ')}`,
    );
  const outcomes = await measureSlots(radv, scratch, [...slots.values()].flat());
  const entries = new Map([...slots].map(([v, s]) => [v, entriesOf(s, outcomes)]));
  const full = entries.get(DEFAULT_VARIANT)!;
  const rows = corpus.passes
    .filter((v) => v !== EVERY && v !== NO_FINAL_PASS)
    .map((variant) => ({
      pass: variant.replace('without ', ''),
      ...summarizePass(
        full,
        entries.get(variant)!,
        changedEntries(slots.get(DEFAULT_VARIANT)!, slots.get(variant)!),
      ),
    }));
  const unoptimized = new Map(entries.get(NO_FINAL_PASS)!.map((e) => [e.id, e]));
  let noFinalPass = 0;
  let allPasses = 0;
  let both = 0;
  for (const e of full) {
    const other = unoptimized.get(e.id);
    if (e.stats === undefined || other?.stats === undefined) continue;
    both++;
    allPasses += e.stats.instructions;
    noFinalPass += other.stats.instructions;
  }
  const failures = [...entries].flatMap(([variant, list]) =>
    variant === DEFAULT_VARIANT || variant === EVERY
      ? []
      : list.flatMap((e) =>
          e.error !== undefined && full.find((f) => f.id === e.id)?.stats !== undefined
            ? [{ id: `${variant}: ${e.id}`, reason: e.error }]
            : [],
        ),
  );
  const unmeasured = [
    ...corpus.unmeasured,
    ...full.flatMap((e) => (e.error === undefined ? [] : [{ id: e.id, reason: e.error }])),
  ];
  const measured = full.filter((e) => e.stats !== undefined).length;
  publish(
    args,
    [
      '## Driver cost of each optimizer pass (Mesa RADV, navi21)',
      `${radv.device}: ${String(measured)} entries measured, ${String(unmeasured.length)} not measured.`,
      `Without any final pass ${String(noFinalPass)} instructions, with all of them ${String(allPasses)}, over ${String(both)} entries measured at both.`,
      'A pass is removed from the final fixpoint only. The earlier lowerings still run some of the same passes, and two passes can cover for each other, so a 0 does not prove that a pass is useless.',
      'Each delta is the instructions with the pass minus the instructions without it: a negative number is a saving. An unrolled loop has more instructions and can still run faster.',
      table(
        [
          'pass',
          'entries of a changed module',
          'lowers',
          'raises',
          'net',
          'largest wins',
          'largest losses',
          'fail without it',
        ],
        rows.map((r) => [
          r.pass,
          ...[r.changed, r.lowers, r.raises, r.net].map(String),
          changes(r.wins),
          changes(r.losses),
          String(r.failed.length),
        ]),
      ),
      failures.length === 0
        ? 'Each variant compiles each measured entry.'
        : `Entries that compile with every pass and not in a variant:\n\n${unmeasuredTable(failures)}`,
      unmeasuredTable(unmeasured),
    ].join('\n\n'),
    { device: radv.device, noFinalPass, allPasses, passes: rows, failures, unmeasured },
  );
  return 0;
}
