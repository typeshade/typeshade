import { describe, expect, it } from 'bun:test';
import type { CliHost } from '../run.js';
import { browserAt, compilerDll, isDirect3D11, profileOf, VERSION_SCRIPT } from './edge.js';
import { NVIDIA } from './driver-fixtures.js';
import type { RunRequest, SystemHost } from './system.js';

const BASIC =
  'ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)';

const host = {
  list: () => ['99.0.1.2', '100.0.0.1', 'Installer', 'msedge.exe'],
  kind: () => undefined,
} as unknown as CliHost;
const system = {
  env: {},
  run: () => ({ outcome: 'failed', stdout: '' }),
} as unknown as SystemHost;

describe('what is read about a browser', () => {
  it('reads the renderer', () => {
    expect([NVIDIA, BASIC].map(isDirect3D11)).toEqual([true, true]);
    expect(isDirect3D11('ANGLE (Intel, Mesa, OpenGL 4.6)')).toBe(false);
    expect(profileOf(NVIDIA, 'fragment')).toBe('ps_5_0');
    expect(profileOf(NVIDIA, 'vertex')).toBe('vs_5_0');
    expect(profileOf('D3D11 vs_4_1 ps_4_1', 'vertex')).toBe('vs_4_1');
  });

  it('takes the highest version folder for the DLL only, when the file gives no version', () => {
    expect(browserAt(host, system, 'C:/Edge/Application/msedge.exe')).toEqual({
      name: 'Edge',
      shown: 'msedge.exe',
      folder: '100.0.0.1',
    });
  });

  it('looks for the DLL in the version folder, beside the executable, then in Windows', () => {
    const all = [
      'C:/Chromium/100.0.0.1/d3dcompiler_47.dll',
      'C:/Chromium/d3dcompiler_47.dll',
      'C:/Windows/System32/d3dcompiler_47.dll',
    ];
    const found = all.map((_, i) => {
      const there = new Set(all.slice(i));
      const some = { kind: (p: string) => (there.has(p) ? 'file' : undefined) };
      return compilerDll(some as unknown as CliHost, system, 'C:/Chromium/chrome.exe', '100.0.0.1');
    });
    expect(found).toEqual(all);
  });

  it('gives the path of a browser to PowerShell in the environment and not in its text', () => {
    const path = String.raw`C:/it's $(calc) "a" [x]/한글/chrome.exe`;
    const asked: RunRequest[] = [];
    const watching = {
      env: {},
      run: (request: RunRequest) => {
        asked.push(request);
        const name = Buffer.from('고래 \u202e Browser').toString('base64');
        return { outcome: 'ok', stdout: `version: 141.0.7390.37\r\nname: ${name}\r\n` };
      },
    } as unknown as SystemHost;
    expect(browserAt(host, watching, path)).toEqual({
      name: String.raw`고래 \u{202e} Browser`,
      shown: String.raw`고래 \u{202e} Browser 141.0.7390.37`,
      folder: '141.0.7390.37',
    });
    expect(asked[0]!.args.at(-1)).toBe(VERSION_SCRIPT);
    expect(asked[0]!.args.join('\n')).not.toContain('calc');
    expect(asked[0]!.env!['TYPESHADE_BROWSER']).toBe(path);
    expect(VERSION_SCRIPT).toContain('-LiteralPath $env:TYPESHADE_BROWSER');
  });
});
