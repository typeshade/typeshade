import { describe, expect, expectTypeOf, it } from 'bun:test';
import {
  add,
  div,
  f32T,
  lift,
  matT,
  mul,
  param,
  sub,
  textureLoad,
  typeKey,
  vec2iT,
  vec3fT,
  vec3iT,
  vec4fT,
  type Node,
  type ReadonlyNode,
  type ShaderType,
} from './index.js';

const p = (t: ShaderType): Node<string> => param('p', t) as Node<string>;
const keyOf = (n: ReadonlyNode<string>): string => typeKey(n.type);

describe('a vector against a matrix', () => {
  it('refuses a vector whose element kind differs from the matrix element kind', () => {
    expect(() => p(vec3iT).mul(p(matT(3, 3)))).toThrow(/SD0004/);
    expect(keyOf(p(vec3fT).mul(p(matT(3, 3))))).toBe('vec3<f32>');
  });
});

describe('the free arithmetic functions', () => {
  it('type a scalar node against a vector node as the vector', () => {
    const s = p(f32T);
    const v = p(vec3fT);
    expect(keyOf(add(s, v))).toBe('vec3<f32>');
    expect(keyOf(sub(s, v))).toBe('vec3<f32>');
    expect(keyOf(mul(s, v))).toBe('vec3<f32>');
    expect(keyOf(div(s, v))).toBe('vec3<f32>');
  });
});

describe('a swizzle', () => {
  it('refuses an empty component string and one of more than four components', () => {
    expect(() => p(vec4fT).swizzle('')).toThrow(/SD0008/);
    expect(() => p(vec4fT).swizzle('xyzwx')).toThrow(/SD0008[\s\S]*1-4 components/);
    expect(keyOf(p(vec4fT).swizzle('xyzw'))).toBe('vec4<f32>');
  });
});

describe('textureLoad', () => {
  it('reads a vec4<f32> when the first argument is not a texture node', () => {
    const read = textureLoad(p(f32T) as never, p(vec2iT), 0) as ReadonlyNode<string>;
    expect(keyOf(read)).toBe('vec4<f32>');
  });
});

describe('lift', () => {
  it('returns a node of the widened key, not any', () => {
    expectTypeOf(lift(3)).toEqualTypeOf<ReadonlyNode<string>>();
  });
});
