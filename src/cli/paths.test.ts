import { describe, expect, it } from 'bun:test';
import { relativeTo, resolvePath } from './paths.js';

describe('a path of the command line', () => {
  it('keeps the server and the share of a network path on Windows', () => {
    for (const written of [
      String.raw`\\server\tools\a\..\chrome.exe`,
      '//server/tools/./chrome.exe',
    ])
      expect(resolvePath('C:/work', written)).toBe('//server/tools/chrome.exe');
    expect(resolvePath('C:/work', String.raw`\\server\tools\..\..\x`)).toBe('//server/tools/x');
    expect(resolvePath('C:/work', String.raw`\\server\tools`)).toBe('//server/tools/');
  });

  it('resolves from a working directory on a share', () => {
    const cwd = '//server/tools/work';
    expect(resolvePath(cwd, String.raw`..\a.shade.ts`)).toBe('//server/tools/a.shade.ts');
    expect(resolvePath(cwd, '/a.shade.ts')).toBe('//server/tools/a.shade.ts');
    expect(resolvePath(cwd, String.raw`d:\a.shade.ts`)).toBe('D:/a.shade.ts');
    expect(relativeTo(cwd, `${cwd}/a.shade.ts`)).toBe('a.shade.ts');
  });

  it('leaves the other paths as they were', () => {
    expect(resolvePath('C:/work', String.raw`\tools\chrome.exe`)).toBe('C:/tools/chrome.exe');
    expect(resolvePath('C:/work', String.raw`c:\tools\chrome.exe`)).toBe('C:/tools/chrome.exe');
    expect(resolvePath('C:/work', 'a/../b')).toBe('C:/work/b');
    expect(resolvePath('C:/work', '..')).toBe('C:/');
    expect(resolvePath('D:/work', 'C:/')).toBe('C:/');
    expect(resolvePath('/work', '//server/tools/chrome.exe')).toBe('/server/tools/chrome.exe');
    expect(resolvePath('/work', String.raw`\\server\tools`)).toBe(String.raw`/work/\\server\tools`);
  });
});
