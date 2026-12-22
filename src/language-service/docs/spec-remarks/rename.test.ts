import { describe, expect, it } from 'bun:test';
import { collidingTargets, identifiersInCode, nameMapOf, renameCodeSpans } from './rename.js';

const mapOf = (specNames: string[], declared: string[]) => nameMapOf(specNames, declared)!;

describe('renameCodeSpans', () => {
  it('renames inside code spans at word boundaries and leaves prose alone', () => {
    const map = mapOf(['e1', 'e2'], ['a', 'b']);
    expect(renameCodeSpans('The blend of `e1` and `e2` uses e1 and `e10 + e1.x`.', map)).toBe(
      'The blend of `a` and `b` uses e1 and `e10 + a.x`.',
    );
  });

  it('renames all names at once, so a swap does not feed itself', () => {
    const map = mapOf(['x', 'y'], ['y', 'x']);
    expect(renameCodeSpans('`atan2(y, x)`', map)).toBe('`atan2(x, y)`');
  });

  it('renames inside a fenced block and leaves a link target alone', () => {
    const map = mapOf(['e'], ['v']);
    expect(renameCodeSpans('[`e`](https://x/#e)\n```wgsl\nlet a = e;\n```', map)).toBe(
      '[`v`](https://x/#e)\n```wgsl\nlet a = v;\n```',
    );
  });
});

describe('collidingTargets', () => {
  it('refuses a target that already occurs in a code span and is not a source', () => {
    const map = mapOf(['edge0', 'edge1', 'x'], ['a', 'b', 't']);
    expect(collidingTargets(['where `t = clamp((x - edge0) / (edge1 - edge0))`'], map)).toEqual([
      't',
    ]);
  });

  it('accepts a target that is a source of the same rename', () => {
    const map = mapOf(['e', 'low', 'high'], ['x', 'low', 'high']);
    expect(collidingTargets(['`min(max(e, low), high)`'], map)).toEqual([]);
  });

  it('refuses two sources that map to one target', () => {
    const map = mapOf(['e1', 'e2'], ['a', 'a']);
    expect(collidingTargets(['`e1`'], map)).toEqual(['a']);
  });

  it('reads identifiers of code spans only', () => {
    expect([...identifiersInCode('a prose t and `min(x, 0.5)`')]).toEqual(['min', 'x']);
  });
});
