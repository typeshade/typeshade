import type { Difference } from './difference.js';
import type { Differing, FileComparison, Worst } from './compare.js';
import type { Computed } from './file-results.js';
import { RUNS, type FunctionRecord } from './record.js';
import { renderLabels, renderValue, showNumber, type Leaves } from './show-value.js';
import { plainName } from './linked-names.js';
import { ABSENT, leavesOf, type LeafValue } from '../../core/results/leaves.js';
import {
  columns,
  countLine,
  namesLine,
  notReachedBlock,
  placedBlock,
  placeOf,
  plural,
  comparedBlock,
} from './layout.js';

export function showDifference(d: Difference): string {
  if (!('amount' in d)) return d.kind === 'sign' ? 'the sign of 0' : 'another value';
  const v = d.amount;
  if (d.kind === 'zero') return `${String(Number(v.toPrecision(2)))} from 0`;
  if (v >= 10) return `${String(Math.round(v))}%`;
  if (v >= 1) return `${String(Number(v.toFixed(1)))}%`;
  return `${v.toFixed(Math.min(100, -Math.floor(Math.log10(v))))}%`;
}

function detail({ record, worst }: Differing, computed: Computed): string {
  const inputs = computed.inputsOf(record, worst.run);
  const width = Math.max(8, ...inputs.map((i) => i.name.length + 2));
  const lines = inputs.map((i) => {
    const leaves = new Map(
      leavesOf(i.value, i.type, 'v', computed.shapes).map((l) => [l.label, l.value]),
    );
    return `    ${i.name.padEnd(width)}${renderValue(leaves, i.type, 'v', computed.shapes, 6)}`;
  });
  const side = (name: 'before' | 'after', text: string): string =>
    `    ${name.padEnd(width)}${text}`;
  return [
    `  ${record.name}, the run with the largest difference`,
    ...lines,
    ...sides(record, worst, computed).map((text, i) => side(i === 0 ? 'before' : 'after', text)),
  ].join('\n');
}

function written(label: string, computed: Computed): string {
  if (!label.startsWith('param:')) return computed.display(label);
  const name = label.slice('param:'.length);
  const root = name.split(/[.[#]/)[0]!;
  const shared = Object.keys(computed.record.declared).some((k) => plainName(k) === root);
  return shared ? `parameter ${name}` : name;
}

function sides(record: FunctionRecord, worst: Worst, computed: Computed): [string, string] {
  if (worst.failed !== undefined) {
    const failed = 'the run failed';
    const ran = 'the run did not fail';
    return worst.failed === 'before' ? [failed, ran] : [ran, failed];
  }
  if (worst.label === 'discard')
    return record.runs[worst.run]?.d === 1 ? ['no discard', 'discard'] : ['discard', 'no discard'];
  const type = computed.resultTypeOf(record);
  const show = (side: 'before' | 'after', digits: number): string => {
    const values: Leaves = worst[side];
    if (worst.label === 'return')
      return side === 'before' && worst.reshaped === true
        ? renderLabels(values, 'return', digits)
        : renderValue(values, type, 'return', computed.shapes, digits);
    const base = worst.label.replace(ABSENT, '');
    if (worst.undeclared === side) return `no variable ${written(base, computed)}`;
    const value = values.get(base) as LeafValue;
    const absent = values.get(`${base}${ABSENT}`);
    const said =
      value === undefined && absent !== undefined
        ? absent === true
          ? 'null'
          : 'undefined'
        : showNumber(value, digits);
    return `${written(base, computed)} ${said}`;
  };
  const flat = (values: Leaves): string =>
    [...values]
      .map(([k, v]) => `${k.slice('return'.length)} ${showNumber(v as number, 6)}`)
      .join(', ');
  const short: [string, string] = [show('before', 6), show('after', 6)];
  if (short[0] !== short[1]) return short;
  const long: [string, string] = [show('before', 17), show('after', 17)];
  return long[0] === long[1] ? [flat(worst.before), flat(worst.after)] : long;
}

export function comparisonText(
  file: string,
  against: string,
  comparison: FileComparison,
  computed: Computed,
): string {
  const { same, standIns, differs, notChecked, changed, added, gone } = comparison;
  const total =
    same.length +
    standIns.length +
    differs.length +
    notChecked.length +
    changed.length +
    added.length;
  const counts = [
    `${plural(total, 'function')}, ${String(RUNS)} runs each`,
    ...(same.length > 0 ? [countLine(same.length, 'the same')] : []),
    ...(standIns.length > 0
      ? [
          countLine(standIns.length, 'the same, with stand-ins for textures or derivatives:'),
          namesLine(standIns),
        ]
      : []),
    ...(differs.length > 0 ? [countLine(differs.length, 'differs')] : []),
    ...(notChecked.length > 0 ? [countLine(notChecked.length, 'not checked')] : []),
    ...(changed.length > 0 ? [countLine(changed.length, 'not compared, an input changed')] : []),
    ...(added.length > 0 ? [countLine(added.length, 'new')] : []),
    ...(gone.length > 0 ? [countLine(gone.length, 'gone')] : []),
  ].join('\n');
  const table =
    differs.length === 0
      ? undefined
      : columns(
          [
            ['function', 'where', 'runs that differ', 'largest difference'],
            ...differs.map((d) => [
              d.record.name,
              placeOf(d.record),
              `${String(d.differing)} of ${String(d.compared)}`,
              showDifference(d.worst.difference),
            ]),
          ],
          [2, 3],
        ).join('\n');
  const blocks = [
    [`${file}, against ${against}`, computed.host].filter((l) => l !== '').join('\n'),
    counts,
    table,
    differs.length === 0 ? undefined : detail(differs[0]!, computed),
    comparedBlock(comparison.short),
    placedBlock(
      'not checked',
      notChecked.map((t) => [t.record, t.why]),
    ),
    placedBlock(
      'not compared',
      changed.map((t) => [t.record, t.why]),
    ),
    placedBlock(
      'new',
      added.map((f) => [f, '']),
    ),
    placedBlock(
      'gone',
      gone.map((f) => [f, '']),
    ),
    notReachedBlock(computed.record.notReached),
  ];
  return `${blocks.filter((b) => b !== undefined).join('\n\n')}\n\n`;
}
