import { describe, expect, it } from 'bun:test';
import type { ShaderType } from '../../ir/index.js';
import { GL_FIRST_INSTANCE } from '../../gl-host-uniforms.js';
import { builtinInRead, readsInstanceIndex } from './entry-builtins.js';

const u32: ShaderType = { kind: 'scalar', scalar: 'u32' };
const i32: ShaderType = { kind: 'scalar', scalar: 'i32' };

describe('builtinInRead of instance_index', () => {
  it('adds the first-instance uniform to a u32 read', () => {
    expect(builtinInRead('instance_index', u32)).toBe(
      `(uint(gl_InstanceID) + ${GL_FIRST_INSTANCE})`,
    );
  });

  it('adds the first-instance uniform through int() to an i32 read', () => {
    expect(builtinInRead('instance_index', i32)).toBe(
      `(gl_InstanceID + int(${GL_FIRST_INSTANCE}))`,
    );
  });

  it('leaves vertex_index without the uniform', () => {
    expect(builtinInRead('vertex_index', u32)).toBe('uint(gl_VertexID)');
    expect(builtinInRead('vertex_index', i32)).toBe('gl_VertexID');
  });
});

describe('readsInstanceIndex', () => {
  const param = (name: string, attr: string) =>
    ({ name, type: u32, attr }) as unknown as Parameters<typeof readsInstanceIndex>[0][number];

  it('is true for a parameter that carries the instance_index built-in', () => {
    expect(readsInstanceIndex([param('i', '@builtin(instance_index)')], new Map())).toBe(true);
  });

  it('is false for a parameter that carries another built-in', () => {
    expect(readsInstanceIndex([param('v', '@builtin(vertex_index)')], new Map())).toBe(false);
  });
});
