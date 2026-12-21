// Verifies: Rule 6.1, Rule 12.7
import { describe, expect, it } from 'bun:test';
import { resolve } from 'node:path';
import { hostFace } from './host-face.js';

const RUNTIME = resolve(__dirname, '../../runtime/host/runtime.ts');

const program = (wrapped: boolean): string => `"use typeshade"
export class Frame { t: f32 = 0. }
export declare const frame: ${wrapped ? 'group<1, uniform<Frame>>' : 'uniform<Frame>'};
@compute([1]) export function main() { let a = frame.t; }
`;

describe('an exported group<G, T> binding (change 0190, test 11)', () => {
  it('is a Uniform<T> in the host view, as it is without the wrapper', () => {
    const face = (wrapped: boolean) =>
      hostFace(program(wrapped), { fileName: '/app/m.shade.ts', runtime: RUNTIME });
    const plain = face(false);
    const grouped = face(true);
    expect(grouped.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(grouped.view).toContain('Uniform<Frame>');
    expect(grouped.view).toBe(plain.view);
  });
});
