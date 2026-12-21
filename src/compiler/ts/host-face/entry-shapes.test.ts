import { describe, expect, it } from 'bun:test';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import { colourOf } from './entry-shapes.js';

const vec4f = { kind: 'vec', n: 4, elem: 'f32' } as const;

const fragment = (retAttr: string | undefined): FuncDecl =>
  ({ name: 'fs', params: [], ret: vec4f, body: [], stage: 'fragment', retAttr }) as FuncDecl;

describe('colourOf', () => {
  it.each([['@location(0)'], ['@location(0) @interpolate(flat)']])(
    'takes a bare vec4 result written as %s',
    (retAttr) => {
      expect(colourOf(fragment(retAttr), new Map())).toBeNull();
    },
  );

  it.each([['@location(1)'], ['@location(10)'], [undefined]])(
    'refuses a bare vec4 result written as %s',
    (retAttr) => {
      expect(colourOf(fragment(retAttr), new Map())).toBeUndefined();
    },
  );
});
