import { describe, expect, it } from 'bun:test';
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

  it('records the byte offset of an indirect draw and of an indexed one', () => {
    const fake = fakeDevice();
    const pass = fake.device.createCommandEncoder().beginRenderPass({}) as unknown as {
      drawIndirect(buffer: unknown, offset: number): void;
      drawIndexedIndirect(buffer: unknown, offset: number): void;
    };
    pass.drawIndirect({}, 16);
    pass.drawIndexedIndirect({}, 36);
    expect(fake.drawCalls).toEqual([
      ['drawIndirect', 16],
      ['drawIndexedIndirect', 36],
    ]);
    expect(fake.commands).toEqual(['drawIndirect at 16', 'drawIndexedIndirect at 36']);
  });
});
