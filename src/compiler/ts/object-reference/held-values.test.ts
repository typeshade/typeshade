import { describe, expect, it } from 'bun:test';
import { parseSourceFile } from '../program/source-file.js';
import { heldValues } from './held-values.js';

const fileOf = () => parseSourceFile('m.shade.ts', 'const a = 1;');

function chain(names: readonly string[], next: ReadonlyMap<string, readonly string[]>) {
  const file = fileOf();
  const held = heldValues<string>();
  let reads = 0;
  const of = (name: string): readonly string[] =>
    held.of(file, name, () => {
      reads++;
      return [name, ...(next.get(name) ?? []).flatMap(of)];
    });
  return { answers: () => names.map((n) => of(n)), reads: () => reads };
}

describe('heldValues', () => {
  const N = 200;
  const names = Array.from({ length: N }, (_, i) => `f${i}`);

  it('reads a holder again only when one that it reads has grown', () => {
    const inFile = chain(['f0'], new Map(names.map((n, i) => [n, names.slice(i + 1, i + 2)])));
    expect(inFile.answers()[0]).toHaveLength(N);
    expect(inFile.reads()).toBeLessThanOrEqual(2 * N);
  });

  it('asks nothing again once the answer is settled', () => {
    const inFile = chain(names, new Map(names.map((n, i) => [n, names.slice(i + 1, i + 2)])));
    inFile.answers();
    const once = inFile.reads();
    inFile.answers();
    expect(inFile.reads()).toBe(once);
  });

  it('gives each holder of a cycle all that the cycle holds', () => {
    const next = new Map([
      ['f0', ['f1']],
      ['f1', ['f2']],
      ['f2', ['f0', 'f3']],
    ]);
    const [a, b, c] = chain(['f0', 'f1', 'f2'], next).answers();
    for (const held of [a, b, c]) expect([...held!].sort()).toEqual(['f0', 'f1', 'f2', 'f3']);
  });

  it('keeps no answer that was read before its holders settled', () => {
    const file = fileOf();
    const held = heldValues<string>();
    const early: number[] = [];
    const late = (): readonly string[] => held.of(file, 'late', () => ['value']);
    const answer = held.once(late);
    held.of(file, 'first', () => {
      early.push(answer(file).length);
      return [];
    });
    expect(early[0]).toBe(0);
    expect(answer(file)).toEqual(['value']);
  });

  it('keeps an answer that reads no holder, also while a holder is read', () => {
    const file = fileOf();
    const held = heldValues<string>();
    let reads = 0;
    const answer = held.once((): readonly string[] => {
      reads++;
      return ['value'];
    });
    for (const name of ['first', 'second', 'third'])
      expect(held.of(file, name, () => answer(file))).toEqual(['value']);
    expect(reads).toBe(1);
  });

  it('keeps no answer that reads a holder through another answer', () => {
    const file = fileOf();
    const held = heldValues<string>();
    const early: number[] = [];
    const inner = held.once(() => held.of(file, 'late', () => ['value']));
    const outer = held.once(() => inner(file));
    held.of(file, 'first', () => {
      early.push(outer(file).length);
      return [];
    });
    expect(early[0]).toBe(0);
    expect(outer(file)).toEqual(['value']);
  });

  it('keeps no answer that reads a holder known before but not settled', () => {
    const file = fileOf();
    const held = heldValues<string>();
    const early: number[] = [];
    const late = (): readonly string[] => held.of(file, 'late', () => ['value']);
    const answer = held.once(late);
    held.of(file, 'first', () => {
      late();
      early.push(answer(file).length);
      return [];
    });
    expect(early[0]).toBe(0);
    expect(answer(file)).toEqual(['value']);
  });

  it('keeps no answer that reads a holder with a part of its values', () => {
    const file = fileOf();
    const held = heldValues<string>();
    const early: (readonly string[])[] = [];
    const a = (): readonly string[] => held.of(file, 'a', () => ['a', ...b()]);
    const answer = held.once(a);
    const b = (): readonly string[] =>
      held.of(file, 'b', () => {
        const now = answer(file);
        early.push(now);
        return ['b', ...now];
      });
    a();
    expect(early[0]).toEqual(['a']);
    expect(answer(file)).toEqual(['a', 'b']);
  });
});
