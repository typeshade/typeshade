import { fromHome, nameWithoutLine } from '../pairing.js';
import type { FileResults, FunctionRecord } from './record.js';

export type Pair = readonly [FunctionRecord, FunctionRecord];

export interface Paired {
  readonly pairs: readonly Pair[];
  readonly added: readonly FunctionRecord[];
  readonly gone: readonly FunctionRecord[];
  readonly ambiguous: readonly FunctionRecord[];
}

type Identical = (before: FunctionRecord, after: FunctionRecord) => boolean;

const types = (f: FunctionRecord): string => JSON.stringify(f.params.map(([, type]) => type));

function grouped(file: FileResults): Map<string, FunctionRecord[]> {
  const out = new Map<string, FunctionRecord[]>();
  for (const f of file.functions) {
    const key = `${nameWithoutLine(f.base ?? f.name)}\0${fromHome(file.file, f)}`;
    const at = out.get(key);
    if (at === undefined) out.set(key, [f]);
    else at.push(f);
  }
  return out;
}

function matched(before: FunctionRecord[], after: FunctionRecord[], identical: Identical): Pair[] {
  const pairs: Pair[] = [];
  const take = (b: FunctionRecord, a: FunctionRecord): void => {
    before.splice(before.indexOf(b), 1);
    after.splice(after.indexOf(a), 1);
    pairs.push([b, a]);
  };
  for (const a of [...after]) {
    const like = (f: FunctionRecord): boolean => types(f) === types(a);
    const same = before.filter(like);
    if (same.length === 1 && after.filter(like).length === 1) take(same[0]!, a);
  }
  for (const a of [...after]) {
    const b = before.find((x) => types(x) === types(a) && identical(x, a));
    if (b !== undefined) take(b, a);
  }
  if (before.length === 1 && after.length === 1) take(before[0]!, after[0]!);
  return pairs;
}

export function paired(before: FileResults, after: FileResults, identical: Identical): Paired {
  const earlier = grouped(before);
  const pairs: Pair[] = [];
  const added: FunctionRecord[] = [];
  const gone: FunctionRecord[] = [];
  const ambiguous: FunctionRecord[] = [];
  for (const [key, now] of grouped(after)) {
    const was = earlier.get(key) ?? [];
    earlier.delete(key);
    pairs.push(...matched(was, now, identical));
    if (was.length === 0) added.push(...now);
    else if (now.length === 0) gone.push(...was);
    else {
      ambiguous.push(...now);
      gone.push(...was.slice(now.length));
    }
  }
  gone.push(...[...earlier.values()].flat());
  const order = new Map(after.functions.map((f, i) => [f, i]));
  pairs.sort((a, b) => order.get(a[1])! - order.get(b[1])!);
  return { pairs, added, gone, ambiguous };
}
