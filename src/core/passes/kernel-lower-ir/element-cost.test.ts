import { describe, expect, it } from 'bun:test';
import type { ModuleDecl, ShaderType } from '../../ir/index.js';
import { f32T, f64T, mat4f64T, mat4x4fT, vec4f64T, vec4fT } from '../../ir/types.js';
import { holdsPlainWords } from './element-cost.js';

const EMPTY: ModuleDecl = { structs: [], consts: [], bindings: [], funcs: [] };
const holds = (elem: ShaderType, size: number): boolean =>
  holdsPlainWords({ kind: 'array', elem, size }, EMPTY);

describe('the words of an element that a loop may hold in a local (issue 1128)', () => {
  it.each([
    ['f32', f32T, 256],
    ['vec4', vec4fT, 64],
    ['mat4', mat4x4fT, 16],
    ['f64', f64T, 128],
    ['vec4f64', vec4f64T, 32],
    ['mat4<f64>', mat4f64T, 8],
  ])('counts two words for a double: %s', (_label, elem, most) => {
    expect(holds(elem, most)).toBe(true);
    expect(holds(elem, most + 1)).toBe(false);
  });
});
