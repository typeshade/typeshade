import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../../testing/both-halves.js';

describe('the text for a call that the compiler does not move (Rule 12.5)', () => {
  it('says that the limit on moved calls was reached', () => {
    const branches = Array.from(
      { length: 257 },
      (_, i) => `if (q.x > ${i}.) { r += dpdx(q.y * ${i + 2}.); }`,
    ).join('\n');
    const source = `"use typeshade";
@fragment export function fs(q: location<0, vec2>): vec4 { let r = 0.; ${branches} return vec4(r); }`;
    const { result, compiler, editor } = bothHalves(source);
    expect(compiler).toHaveLength(1);
    expect(editor).toEqual(compiler);
    const { start, length, code, message } = result.diagnostics[0]!;
    expect(code).toBe('TS8052');
    expect(source.slice(start, start + length)).toBe('dpdx(q.y * 258.)');
    expect(message).toContain(
      'The compiler could not compute it before the branch: the program has more such calls ' +
        'than the 256 that the compiler moves. Compute the value it differences before the branch',
    );
  }, 60_000);
});
