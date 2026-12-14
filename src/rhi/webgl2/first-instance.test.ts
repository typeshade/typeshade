import { describe, expect, it } from 'vitest';
import { GL_FIRST_INSTANCE } from '../../core/gl-host-uniforms.js';
import { firstInstanceOf, setFirstInstance } from './first-instance.js';
import type { GL } from './types.js';

function context(location: object | null) {
  const calls: unknown[][] = [];
  const gl = {
    getUniformLocation: (_program: unknown, name: string) => {
      calls.push(['getUniformLocation', name]);
      return location;
    },
    uniform1ui: (...args: unknown[]) => calls.push(['uniform1ui', ...args]),
  } as unknown as GL;
  return { gl, calls };
}

const PROGRAM = {} as WebGLProgram;

describe('firstInstanceOf', () => {
  it('looks up the uniform by its name in the program', () => {
    const { gl, calls } = context({});
    firstInstanceOf(gl, PROGRAM, 'void main() {}', 'a');
    expect(calls).toEqual([['getUniformLocation', GL_FIRST_INSTANCE]]);
  });

  it('reads gl_InstanceID in the vertex text as a read of the instance index', () => {
    const { gl } = context(null);
    expect(firstInstanceOf(gl, PROGRAM, 'int k = gl_InstanceID;', 'a').reads).toBe(true);
    expect(firstInstanceOf(gl, PROGRAM, 'int k = gl_VertexID;', 'a').reads).toBe(false);
  });
});

describe('setFirstInstance', () => {
  it('sets the uniform, also to 0', () => {
    const location = {};
    const { gl, calls } = context(location);
    const first = firstInstanceOf(gl, PROGRAM, 'gl_InstanceID', 'a');
    calls.length = 0;
    setFirstInstance(gl, first, 3);
    setFirstInstance(gl, first, 0);
    expect(calls).toEqual([
      ['uniform1ui', location, 3],
      ['uniform1ui', location, 0],
    ]);
  });

  it('refuses a value that is not 0 when a program that reads gl_InstanceID has no uniform', () => {
    const { gl } = context(null);
    const first = firstInstanceOf(gl, PROGRAM, 'gl_InstanceID', 'the quad');
    expect(() => setFirstInstance(gl, first, 1)).toThrow(
      'not supported yet on the WebGL2 tier (Rule 11.11): the program of "the quad" was built without the first-instance uniform.',
    );
    expect(() => setFirstInstance(gl, first, 0)).not.toThrow();
  });

  it('ignores the value when the program does not read gl_InstanceID', () => {
    const { gl } = context(null);
    const first = firstInstanceOf(gl, PROGRAM, 'gl_VertexID', 'a');
    expect(() => setFirstInstance(gl, first, 5)).not.toThrow();
  });
});
