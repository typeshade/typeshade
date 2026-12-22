import { describe, expect, it } from 'bun:test';
import {
  countRequests,
  heldSnapshots,
  requestTotal,
} from '../../../testing/typescript-api-handles.js';
import { withSourceUnit } from './compile-unit.js';
import { programNameOf } from './program-name.js';
import { withSharedApi } from './session.js';

const SHADER = `"use typeshade";
export function fs(): vec4 { return vec4(1, 0, 0, 1); }
`;

describe('withSourceUnit', () => {
  it('names the tree by the program name of the host name', () => {
    withSourceUnit('a.shade.ts', SHADER, (unit) => {
      expect(unit.hostName).toBe('a.shade.ts');
      expect(unit.programName).toBe(programNameOf('a.shade.ts'));
      expect<unknown>(unit.sourceFile.fileName).toBe(unit.programName);
      expect(unit.sourceFile.text).toBe(SHADER);
    });
  });

  it('reads no syntax error from a valid text and one from a broken text', () => {
    expect(withSourceUnit('ok.ts', SHADER, (unit) => unit.syntaxErrors)).toEqual([]);
    const broken = withSourceUnit('bad.ts', 'let x = ;', (unit) => unit.syntaxErrors);
    expect<unknown>(broken.map((d) => d.fileName)).toEqual([programNameOf('bad.ts')]);
  });

  it('opens one snapshot, reads the tree and the syntax errors, and releases it in four requests', () => {
    withSourceUnit('warm.ts', SHADER, () => undefined);
    withSharedApi((api) => {
      const { requests } = countRequests(api, () =>
        withSourceUnit('one.ts', SHADER, (unit) => unit.sourceFile.statements.length),
      );
      expect(requests.get('createSourceFile')).toBeUndefined();
      expect(requests.get('createSnapshot')).toBe(1);
      expect(requestTotal(requests)).toBe(4);
    });
  });

  it('holds no snapshot after the callback returns or throws', () => {
    const before = withSharedApi(heldSnapshots);
    withSourceUnit('done.ts', SHADER, () => undefined);
    expect(() =>
      withSourceUnit('failed.ts', SHADER, () => {
        throw new Error('the caller failed');
      }),
    ).toThrow('the caller failed');
    withSharedApi((api) => expect(heldSnapshots(api)).toBe(before));
  });

  it('keeps the tree readable after the snapshot is released', () => {
    const tree = withSourceUnit('kept.ts', SHADER, (unit) => unit.sourceFile);
    expect(tree.statements.length).toBeGreaterThan(0);
    expect(tree.getText()).toBe(SHADER);
  });
});
