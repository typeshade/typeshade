import { reasonNotChecked } from './compare.js';
import { RUNS, type FileResults, type FunctionRecord } from './record.js';
import {
  countLine,
  namesLine,
  notReachedBlock,
  placedBlock,
  plural,
  shortBlock,
} from './layout.js';

export function summaryText(results: FileResults, host = ''): string {
  const ran: FunctionRecord[] = [];
  const standIns: FunctionRecord[] = [];
  const notChecked: [FunctionRecord, string][] = [];
  for (const f of results.functions) {
    const why = reasonNotChecked(f);
    if (why !== undefined) notChecked.push([f, why]);
    else (f.standIns === true ? standIns : ran).push(f);
  }
  const counts = [
    `${plural(results.functions.length, 'function')}, ${String(RUNS)} runs each`,
    ...(ran.length > 0 ? [countLine(ran.length, 'run')] : []),
    ...(standIns.length > 0
      ? [
          countLine(standIns.length, 'run, with stand-ins for textures or derivatives:'),
          namesLine(standIns),
        ]
      : []),
    ...(notChecked.length > 0 ? [countLine(notChecked.length, 'not checked')] : []),
  ].join('\n');
  const blocks = [
    host === '' ? results.file : `${results.file}\n${host}`,
    counts,
    shortBlock([...ran, ...standIns]),
    placedBlock('not checked', notChecked),
    notReachedBlock(results.notReached),
  ];
  return `${blocks.filter((b) => b !== undefined).join('\n\n')}\n\n`;
}
