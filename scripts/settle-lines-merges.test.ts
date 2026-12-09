// A randomized check of the base of a merge (`scripts/settle-lines.ts`). Each case builds a
// three-way merge of random lines with `git merge-file`, resolves each conflict region by taking
// ours, theirs, both or both in the other order, and reads the base twice: for the plain resolution,
// and for the resolution with one edit that the resolver must not make unseen. The seed is fixed,
// so a failure is the same failure on the next run.
import { afterAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { settledText } from './settle-lines.js';

const dir = mkdtempSync(join(tmpdir(), 'typeshade-merge-file-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

let seed = 0x2181;
const next = (): number => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const below = (n: number): number => Math.floor(next() * n);
const choose = <T>(list: readonly T[]): T => list[below(list.length)]!;

const ALPHABET = ['a', 'b', 'c', 'd', 'e', '}', '}', '', ''];

const text = (lines: readonly string[]): string => (lines.length ? `${lines.join('\n')}\n` : '');

function edited(base: readonly string[], tag: string): string[] {
  const lines = [...base];
  for (let n = 1 + below(2); n > 0; n--) {
    const at = below(lines.length + 1);
    const kind = below(3);
    if (kind === 0 && lines.length)
      lines.splice(Math.min(at, lines.length - 1), 1, `${tag}${below(9)}`);
    else if (kind === 1) lines.splice(at, 0, `${tag}${below(9)}`, ...(below(2) ? [`${tag}x`] : []));
    else if (lines.length) lines.splice(Math.min(at, lines.length - 1), 1);
  }
  return lines;
}

function mergeFile(args: string[]): { out: string; conflicts: number } {
  const run = spawnSync('git', ['merge-file', '-p', ...args, 'ours', 'base', 'theirs'], {
    cwd: dir,
    encoding: 'utf8',
  });
  return { out: run.stdout, conflicts: run.status ?? 0 };
}

interface Merge {
  own: string[];
  theirs: string[];
  parts: (string | { ours: string[]; theirs: string[] })[];
}

function build(): Merge {
  const base = Array.from({ length: 5 + below(8) }, () => choose(ALPHABET));
  writeFileSync(join(dir, 'base'), text(base));
  writeFileSync(join(dir, 'ours'), text(edited(base, 'o')));
  writeFileSync(join(dir, 'theirs'), text(edited(base, 't')));
  const lines = (out: string): string[] => (out === '' ? [] : out.replace(/\n$/, '').split('\n'));
  const own = lines(mergeFile(['--ours']).out);
  const theirs = lines(mergeFile(['--theirs']).out);
  const parts: Merge['parts'] = [];
  let region: { ours: string[]; theirs: string[] } | null = null;
  let side: 'ours' | 'theirs' = 'ours';
  for (const line of lines(mergeFile([]).out)) {
    if (!region && /^<{7} /.test(line)) {
      region = { ours: [], theirs: [] };
      side = 'ours';
    } else if (region && /^={7}$/.test(line)) side = 'theirs';
    else if (region && /^>{7} /.test(line)) {
      parts.push(region);
      region = null;
    } else if (region) region[side].push(line);
    else parts.push(line);
  }
  return { own, theirs, parts };
}

function resolve(merge: Merge): { plain: string[]; outside: number[]; between: number[] } {
  const plain: string[] = [];
  const outside: number[] = [];
  for (const part of merge.parts) {
    if (typeof part === 'string') {
      outside.push(plain.length);
      plain.push(part);
      continue;
    }
    const way = choose(['ours', 'theirs', 'both', 'both-reversed']);
    if (way === 'ours') plain.push(...part.ours);
    else if (way === 'theirs') plain.push(...part.theirs);
    else if (way === 'both') plain.push(...part.ours, ...part.theirs);
    else plain.push(...part.theirs, ...part.ours);
  }
  const between = outside.filter((at) => at > 0 && outside.includes(at - 1));
  return { plain, outside, between };
}

function everyResolution(merge: Merge): Set<string> {
  let all: string[][] = [[]];
  for (const part of merge.parts) {
    const ways =
      typeof part === 'string'
        ? [[part]]
        : [part.ours, part.theirs, [...part.ours, ...part.theirs], [...part.theirs, ...part.ours]];
    all = all.flatMap((prefix) => ways.map((way) => [...prefix, ...way]));
    if (all.length > 4096) return new Set();
  }
  return new Set(all.map(text));
}

function withEvilEdit(
  plain: readonly string[],
  outside: readonly number[],
  between: readonly number[],
): string[] {
  const lines = [...plain];
  const kind = choose(['fresh', 'duplicate', 'blank', 'delete-kept', 'replace-kept']);
  const at = below(lines.length + 1);
  if (kind === 'fresh') lines.splice(at, 0, `evil${below(9)}`);
  else if (kind === 'duplicate' && lines.length && between.length)
    lines.splice(choose(between), 0, choose(plain));
  else if (kind === 'blank' && between.length) lines.splice(choose(between), 0, '');
  else if (kind === 'delete-kept' && outside.length) lines.splice(choose(outside), 1);
  else if (kind === 'replace-kept' && outside.length) lines.splice(choose(outside), 1, 'evil');
  else lines.splice(at, 0, `evil${below(9)}`);
  return lines;
}

describe('the base of a merge, over random merges', () => {
  it('charges every edit that the resolver must not make, and almost nothing for a plain resolution', () => {
    const cases = 250;
    let plainFallbacks = 0;
    let plainCharged = 0;
    let evilUncharged: string[] = [];
    let conflicted = 0;
    for (let n = 0; n < cases; n++) {
      const merge = build();
      const own = text(merge.own);
      const theirs = text(merge.theirs);
      if (merge.parts.some((part) => typeof part !== 'string')) conflicted++;
      const { plain, outside, between } = resolve(merge);
      const base = settledText(own, theirs, text(plain));
      if (base.fallback) plainFallbacks++;
      else if (base.text !== text(plain)) plainCharged++;
      const evil = withEvilEdit(plain, outside, between);
      const noOp = everyResolution(merge).has(text(evil)) || [own, theirs].includes(text(evil));
      const verdict = settledText(own, theirs, text(evil));
      if (!noOp && verdict.text === text(evil))
        evilUncharged.push(JSON.stringify({ own: merge.own, theirs: merge.theirs, result: evil }));
    }
    evilUncharged = evilUncharged.slice(0, 5);
    expect(conflicted).toBeGreaterThan(cases / 3);
    expect(evilUncharged).toEqual([]);
    expect(plainCharged).toBe(0);
    expect(plainFallbacks / cases).toBeLessThan(0.1);
  }, 300_000);
});
