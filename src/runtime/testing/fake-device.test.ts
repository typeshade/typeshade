import { describe, expect, it } from 'vitest';
import { fakeDevice } from './fake-device.js';

describe('the fake device', () => {
  it('records every argument of a draw and of an indexed draw', () => {
    const fake = fakeDevice();
    const pass = fake.device.createCommandEncoder().beginRenderPass({}) as unknown as {
      draw(...a: number[]): void;
      drawIndexed(...a: number[]): void;
    };
    pass.draw(3, 2, 4, 5);
    pass.drawIndexed(6, 2, 3, 4, 5);
    expect(fake.drawCalls).toEqual([
      ['draw', 3, 2, 4, 5],
      ['drawIndexed', 6, 2, 3, 4, 5],
    ]);
    expect(fake.commands).toEqual(['draw 3', 'drawIndexed 6']);
  });
});
