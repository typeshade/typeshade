import { describe, expect, it } from 'bun:test';
import { ISOLATED_OPTIONS, withInMemoryProject } from './in-memory-program.js';
import { withSharedApi } from './session.js';
import { heldSnapshots } from '../../../testing/typescript-api-handles.js';

const FILES = [{ fileName: '/memory/main.ts', text: 'export const answer: number = 42;\n' }];

describe('withInMemoryProject', () => {
  it('gives the callback a program of the files it is given', () => {
    const rootNames = withInMemoryProject(FILES, ISOLATED_OPTIONS, ({ program }) =>
      program.getRootFileNames(),
    );
    expect<unknown>(rootNames).toEqual(['/memory/main.ts']);
  });

  it('disposes its snapshot after the callback returns', () => {
    const before = withSharedApi(heldSnapshots);
    withInMemoryProject(FILES, ISOLATED_OPTIONS, () => undefined);
    expect(withSharedApi(heldSnapshots)).toBe(before);
  });

  it('disposes its snapshot when the callback throws', () => {
    const before = withSharedApi(heldSnapshots);
    expect(() =>
      withInMemoryProject(FILES, ISOLATED_OPTIONS, () => {
        throw new Error('the reader failed');
      }),
    ).toThrow('the reader failed');
    expect(withSharedApi(heldSnapshots)).toBe(before);
  });
});
