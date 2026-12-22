import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../testing/both-halves.js';
import { createTypeshadeLanguageService } from './service.js';

const program = (call: string): string => `"use typeshade";
declare const ms: texture_depth_multisampled_2d;
@compute([1]) export function cs(): void { const d = ${call}; }
`;

describe('textureDimensions of a multisampled depth texture', () => {
  it('is refused with a level by both halves', () => {
    bothRefuse(
      program('textureDimensions(ms, 0)'),
      'TS8019',
      'textureDimensions on a texture_depth_multisampled_2d expects 1 argument(s), got 2.',
    );
  });

  it('is taken without a level, and the editor offers no level parameter', () => {
    const source = program('textureDimensions(ms)');
    bothTake(source);
    const service = createTypeshadeLanguageService();
    service.openDocument('a.shade.ts', source);
    const at = source.indexOf('textureDimensions(') + 'textureDimensions('.length;
    const help = service.getSignatureHelp('a.shade.ts', service.positionAt('a.shade.ts', at));
    expect(
      help?.signatures
        .map((s) => s.label)
        .filter((l) => l.includes('texture_depth_multisampled_2d')),
    ).toEqual(['textureDimensions(texture: texture_depth_multisampled_2d): vec2u']);
  });
});
