import { describe, expect, it } from 'bun:test';
import { bothTake } from '../testing/both-halves.js';
import { createTypeshadeLanguageService } from './service.js';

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

describe('a relative document that is closed', () => {
  it('leaves an absolute document of the same path reading absolute names', () => {
    const asked: string[] = [];
    const readDocument = (name: string): string | undefined => {
      asked.push(name);
      return name.endsWith('sub/lib.shade.ts') ? LIB : undefined;
    };
    const service = createTypeshadeLanguageService({ readDocument });
    service.openDocument('sub/user.shade.ts', USER);
    expect(service.getDiagnostics('sub/user.shade.ts')).toEqual([]);
    expect(asked).toEqual(['sub/lib.shade.ts']);
    service.closeDocument('sub/user.shade.ts');
    asked.length = 0;
    service.openDocument('/sub/user.shade.ts', USER);
    expect(service.getDiagnostics('/sub/user.shade.ts')).toEqual([]);
    expect(asked).toEqual(['/sub/lib.shade.ts']);
  });
});
