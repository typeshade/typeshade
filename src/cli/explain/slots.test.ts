import { describe, expect, it } from 'bun:test';
import { asAngleCompiles, readSlots, SLOTS_SCRIPT } from './slots.js';

describe('the count of instruction slots', () => {
  it('reads the version and the number', () => {
    expect(
      readSlots('version: 10.0.1.2\r\n// Approximately 14900 instruction slots used\r\n'),
    ).toEqual({ slots: 14900, version: '10.0.1.2' });
    expect(readSlots('version: 10.0.1.2\nrefused\n')).toEqual({
      refused: true,
    });
    expect(readSlots('')).toEqual({ unread: true });
  });

  it('takes its paths, its profile and its flags from the environment', () => {
    expect(SLOTS_SCRIPT.match(/\$env:TYPESHADE_\w+/g)).toEqual([
      '$env:TYPESHADE_DLL',
      '$env:TYPESHADE_HLSL',
      '$env:TYPESHADE_PROFILE',
      '$env:TYPESHADE_FLAGS',
    ]);
    expect(SLOTS_SCRIPT).toContain('[uint32]$env:TYPESHADE_FLAGS, 0, [ref]$code');
  });

  it('starts no csc.exe, which cannot write to a folder with every letter', () => {
    expect(SLOTS_SCRIPT).not.toContain('Add-Type');
  });

  it('compiles as ANGLE does: its loop macro, level 2, and strictness where asked', () => {
    expect(asAngleCompiles('float4 main();')).toEqual({
      source: '#define ANGLE_ENABLE_LOOP_FLATTEN 1\nfloat4 main();',
      flags: 0xc000,
    });
    const strict = '#define ANGLE_REQUIRES_IEEE_STRICT_COMPILING\nfloat4 main();';
    expect(asAngleCompiles(strict)).toEqual({
      source: `#define ANGLE_ENABLE_LOOP_FLATTEN 1\n${strict}`,
      flags: 0xe000,
    });
  });
});
