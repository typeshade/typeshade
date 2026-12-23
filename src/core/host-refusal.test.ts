import { describe, expect, it } from 'bun:test';
import { hostTextRefusal, refuseHostCall } from './host-refusal.js';

const TAIL =
  ", which the host's shader text supplies. typeshade/runtime does not take host shader text " +
  'yet: join the text of emitGlslFragment() or compile() with yours in the build.';

describe('the refusal of a program with a host symbol (D8)', () => {
  it('names the file and one, two or three symbols', () => {
    expect(hostTextRefusal('/app/scene.shade.ts', ['a']).message).toBe(
      `"scene.shade.ts" needs a${TAIL}`,
    );
    expect(hostTextRefusal('C:\\app\\scene.shade.ts', ['hostProject', 'u_gain']).message).toBe(
      `"scene.shade.ts" needs hostProject and u_gain${TAIL}`,
    );
    expect(hostTextRefusal('scene.shade.ts', ['a', 'b', 'c']).message).toBe(
      `"scene.shade.ts" needs a, b and c${TAIL}`,
    );
  });

  it('is a TypeError, and says "The program" when no file is known', () => {
    const refused = hostTextRefusal(undefined, ['a']);
    expect(refused).toBeInstanceOf(TypeError);
    expect(refused.message).toBe(`The program needs a${TAIL}`);
  });

  it('rejects the call of an entry', async () => {
    await expect(refuseHostCall('a.shade.ts', ['a'])).rejects.toThrow(
      `"a.shade.ts" needs a${TAIL}`,
    );
  });
});
