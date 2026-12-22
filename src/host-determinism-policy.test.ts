import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import { hostDeterminism } from './core/passes/determinism/host.js';
import * as root from './index.js';

const SRC = fileURLToPath(new URL('.', import.meta.url));

const HELD_BY: Readonly<Record<string, { readonly file: string; readonly title: string }>> = {
  'draw-indirect-first-instance': {
    file: 'runtime/draw-record.order.test.ts',
    title:
      'gives the device the same call and the same record in both cases: the divergence is the device',
  },
};

function bodyOfTest(text: string, title: string): string | undefined {
  const start = new RegExp(
    `^( *)(?:it|test)\\('${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'`,
    'm',
  ).exec(text);
  if (!start) return undefined;
  const indent = start[1]!;
  const rest = text.slice(start.index);
  const close = rest.search(new RegExp(`\\n${indent}\\}\\);`));
  return close < 0 ? undefined : rest.slice(0, close);
}

describe('hostDeterminism holds each row with a test (Rule 11.5)', () => {
  it('is exported from the root', () => {
    expect(root.hostDeterminism).toBe(hostDeterminism);
  });

  it('has the unique kebab-case ids of its map, no more and no fewer', () => {
    const ids = hostDeterminism.map((row) => row.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect([...ids].sort()).toEqual(Object.keys(HELD_BY).sort());
  });

  it('has only target rows with a statement for each tier', () => {
    for (const row of hostDeterminism) {
      expect(row.kind).toBe('target');
      expect(row.tiers.webgpu).not.toBe('');
      expect(row.tiers.cpu).not.toBe('');
      expect(row.tiers.webgl2).not.toBe('');
    }
  });

  for (const row of hostDeterminism) {
    it(`names, for ${row.id}, a test that exists and has an expect`, () => {
      const held = HELD_BY[row.id];
      expect(held, `${row.id} has no map entry`).toBeDefined();
      if (!held) return;
      const path = SRC + held.file;
      expect(existsSync(path)).toBe(true);
      const body = bodyOfTest(readFileSync(path, 'utf8'), held.title);
      expect(body, `${held.file} has no test titled "${held.title}"`).toBeDefined();
      expect(body).toMatch(/\bexpect\(/);
    });
  }
});
