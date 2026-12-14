import { GL_FIRST_INSTANCE } from '../../core/gl-host-uniforms.js';
import type { GL } from './types.js';

export interface FirstInstance {
  readonly location: WebGLUniformLocation | null;
  readonly reads: boolean;
  readonly label: string;
}

export function firstInstanceOf(
  gl: GL,
  program: WebGLProgram,
  vertex: string,
  label: string,
): FirstInstance {
  return {
    location: gl.getUniformLocation(program, GL_FIRST_INSTANCE),
    reads: /\bgl_InstanceID\b/.test(vertex),
    label,
  };
}

export function setFirstInstance(gl: GL, first: FirstInstance, value: number): void {
  if (first.location !== null) {
    gl.uniform1ui(first.location, value);
    return;
  }
  if (first.reads && value !== 0)
    throw new TypeError(
      `not supported yet on the WebGL2 tier (Rule 11.11): the program of "${first.label}" was built without the first-instance uniform.`,
    );
}
