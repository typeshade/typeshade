import { describe, expect, it } from 'bun:test';
import { hostOf, type NodeLikeProcess } from './compiler-host.js';

const node = (globalThis as unknown as { process: NodeLikeProcess }).process;

describe('the compiler host', () => {
  it('uses the native transport on Node when the platform binary resolves', () => {
    expect(hostOf(node).nativeTransportResolves()).toBe(true);
  });
});
