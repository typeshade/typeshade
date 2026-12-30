import { deviceOf } from './device.js';
import {
  DRIVER_NOT_YET,
  GLSL_REFUSED,
  type DriverNumbers,
  type DriverRecord,
  type EntryRecord,
  type FileRecord,
  type HostRecord,
  type StandIn,
} from './report.js';
import { oneLine } from './text-cells.js';
import { logLines } from './text-log.js';
import { visible } from './visible.js';

const LABEL = 31;

export const vertexNamed = (name: string): string => `the vertex entry "${name}"`;
export const fragmentNamed = (name: string): string => `the fragment entry "${name}"`;

const plain = (text: string): string => visible(oneLine(text));

function hostFileLines(host: HostRecord | undefined): readonly string[] {
  if (host === undefined) return [];
  return (
    [
      ['functions', host.functions],
      ['values', host.values],
    ] as const
  )
    .filter(([, names]) => names.length > 0)
    .map(([what, names]) => `    host ${what} from ${host.file}: ${names.join(', ')}`);
}

function standInLines(standIns: readonly StandIn[], slots: boolean): readonly string[] {
  if (standIns.length === 0) return [];
  const named = standIns.map((s) => s.name).join(', ');
  const hold = slots ? ". The slots hold the stand-in, not the host's code" : '';
  const empty = standIns.filter((s) => s.kind === 'void function').map((s) => s.name);
  return [
    `    stand-ins for the host: ${named}${hold}`,
    ...(empty.length === 0
      ? []
      : [
          `    the work for the arguments of ${empty.join(', ')} can be missing: it gives no result`,
        ]),
  ];
}

const numbersOf = (entry: EntryRecord): DriverNumbers | undefined =>
  entry.driver !== undefined && 'linkMilliseconds' in entry.driver ? entry.driver : undefined;

const linkIsShownAtFragment = (entry: EntryRecord, all: readonly EntryRecord[]): boolean =>
  entry.stage === 'vertex' &&
  all.some(
    (e) =>
      e.stage === 'fragment' &&
      entry.driver?.linkedWith === fragmentNamed(e.name) &&
      numbersOf(e)?.linkedWith === vertexNamed(entry.name),
  );

function recordLines(record: DriverRecord, linkShown: boolean): readonly string[] {
  if (!('linkMilliseconds' in record)) {
    const why = record.notReported;
    const said = why.startsWith(GLSL_REFUSED) ? GLSL_REFUSED : plain(why);
    return [
      `  driver compiler: FXC, no number: ${said}`,
      ...(record.log === undefined ? [] : logLines(record.log)),
      ...hostFileLines(record.host),
      ...standInLines(record.standIns ?? [], false),
    ];
  }
  const number = (label: string, value: string, by: string) =>
    `    ${label.padEnd(LABEL)}${value}   (${by})`;
  const seconds = `${(record.linkMilliseconds / 1000).toFixed(1)} s`;
  const where = plain(`${record.browser}, ${deviceOf(record.renderer)}, Direct3D 11`);
  return [
    `  driver compiler: FXC, linked with ${record.linkedWith}`,
    ...hostFileLines(record.host),
    ...(linkShown ? [] : [number('link time on this machine', seconds, where)]),
    record.instructionSlots === null
      ? `    ${'instruction slots'.padEnd(LABEL)}not read: ${plain(record.notReported!)}`
      : number('instruction slots', String(record.instructionSlots), record.compiler!),
    ...standInLines(record.standIns ?? [], record.instructionSlots !== null),
  ];
}

export function driverLines(entry: EntryRecord, file: FileRecord): readonly string[] {
  if (entry.driver !== undefined)
    return recordLines(entry.driver, linkIsShownAtFragment(entry, file.entries));
  return file.notReported
    .filter((n) => n.what.startsWith(DRIVER_NOT_YET))
    .filter((n) => n.name === entry.name && n.line === entry.line)
    .map((n) => `  driver compiler: FXC, not reported yet: ${n.what.slice(DRIVER_NOT_YET.length)}`);
}
