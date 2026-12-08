import { describe, expect, it } from 'vitest';
import { bothTake } from '../testing/both-halves.js';

const LIB = `"use typeshade";
export function h(): f32 { return 1.0; }
`;

const USER = `"use typeshade";
import { h } from './lib.shade.js';
export function g(): f32 { return h(); }
`;

const reading = (files: Record<string, string>) => {
  const asked: string[] = [];
  return { asked, readDocument: (name: string) => (asked.push(name), files[name]) };
};

describe('a file named relative to the working directory, importing a neighbour', () => {
  it.each(['sub/user.shade.ts', './sub/user.shade.ts', 'user.shade.ts'])(
    'both halves take %s',
    (fileName) => {
      const dir = fileName.slice(0, fileName.lastIndexOf('/') + 1);
      const { asked, readDocument } = reading({ [`${dir.replace(/^\.\//, '')}lib.shade.ts`]: LIB });
      bothTake(USER, { fileName, compile: { readDocument } });
      expect(asked.every((name) => !name.startsWith('/'))).toBe(true);
    },
  );

  it('an absolute file name still reads absolute names', () => {
    const { asked, readDocument } = reading({ '/w/sub/lib.shade.ts': LIB });
    bothTake(USER, { fileName: '/w/sub/user.shade.ts', compile: { readDocument } });
    expect(asked).toEqual(['/w/sub/lib.shade.ts', '/w/sub/lib.shade.ts']);
  });
});
