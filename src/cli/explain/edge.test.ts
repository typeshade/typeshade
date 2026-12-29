import { describe, expect, it } from 'bun:test';
import type { CliHost } from '../run.js';
import { compilerDll, deviceOf, edgeVersion, isDirect3D11, profileOf } from './edge.js';
import { NVIDIA } from './driver-fixtures.js';
import type { SystemHost } from './system.js';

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

describe('what is read about Edge', () => {
  it('reads the renderer', () => {
    expect([NVIDIA, BASIC].map(isDirect3D11)).toEqual([true, true]);
    expect(isDirect3D11('ANGLE (Intel, Mesa, OpenGL 4.6)')).toBe(false);
    expect([NVIDIA, BASIC].map(deviceOf)).toEqual([
      'NVIDIA GeForce RTX 2080',
      'Microsoft Basic Render Driver',
    ]);
    expect(profileOf(NVIDIA)).toBe('ps_5_0');
  });

  it('takes the highest version folder for the DLL only, when the file gives no version', () => {
    expect(edgeVersion(host, system, 'C:/Edge/Application/msedge.exe')).toEqual({
      running: undefined,
      folder: '100.0.0.1',
    });
  });

  it('takes the DLL of Windows when Edge has none', () => {
    expect(compilerDll(host, system, 'C:/Edge/msedge.exe', '100.0.0.1')).toBe(
      'C:/Windows/System32/d3dcompiler_47.dll',
    );
  });
});
