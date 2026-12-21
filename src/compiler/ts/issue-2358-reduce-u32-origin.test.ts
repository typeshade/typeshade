import { describe, expect, it } from 'vitest';
import { bothHalves } from '../../testing/both-halves.js';

const program = (decl: string): string => `"use typeshade";
class Words { list: array<vec4u, 3>; }
declare const words: uniform<Words>;

@fragment
export function fs(p: builtin<"position">): location<0, vec4> {
	${decl}
	return vec4(f32(acc), 0., 0., 1.);
}
`;

describe('issue 2358 item 4: a reduce result of u32 operands', () => {
  it('reads both halves of the unannotated form', () => {
    const h = bothHalves(program('const acc = words.list.reduce((a, w) => a | w.x, u32(0));'));
    expect(h.compiler).toEqual([]);
    expect(h.editor).toEqual([]);
    expect(h.hover('acc =')).toContain('u32');
  });
  it('reads both halves of the annotated form', () => {
    const h = bothHalves(program('const acc: u32 = words.list.reduce((a, w) => a | w.x, u32(0));'));
    expect(h.compiler).toEqual([]);
    expect(h.editor).toEqual([]);
  });
  it('still refuses a reduce whose initial value states no type', () => {
    const h = bothHalves(program('const acc = words.list.reduce((a, w) => a | w.x, 0);'));
    expect(h.compiler.some((d) => d.includes('cannot prove'))).toBe(true);
    expect(h.editor.some((d) => d.includes('cannot prove'))).toBe(true);
  });
  it('takes a reduce from an i32 initial value in both halves', () => {
    const h = bothHalves(program('const acc = words.list.reduce((a, w) => a | i32(w.x), i32(0));'));
    expect(h.compiler).toEqual([]);
    expect(h.editor).toEqual([]);
    expect(h.hover('acc =')).toContain('i32');
  });
});
