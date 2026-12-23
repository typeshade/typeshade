import { describe, expect, it } from 'bun:test';
import { refuseHostCall } from './host-call-refusal.js';

describe('the refusal of the call of an entry (D8)', () => {
  it('rejects a plain call', async () => {
    await expect(refuseHostCall('a.shade.ts', ['a'], { x: 1 })).rejects.toThrow(
      '"a.shade.ts" needs a,',
    );
  });
});
