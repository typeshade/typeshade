import { GL_FIRST_INSTANCE } from '../../core/gl-host-uniforms.js';
import type { GL } from './types.js';

const DECLARES_UNIFORM = new RegExp(`\\buniform\\b[^;]*\\b${GL_FIRST_INSTANCE}\\b`);

export interface FirstInstance {
  readonly location: WebGLUniformLocation | null;
  readonly readsWithoutUniform: boolean;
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
    readsWithoutUniform: /\bgl_InstanceID\b/.test(vertex) && !DECLARES_UNIFORM.test(vertex),
    label,
  };
}

export function setFirstInstance(gl: GL, first: FirstInstance, value: number): void {
  if (first.location !== null) {
    gl.uniform1ui(first.location, value);
    return;
  }
  if (first.readsWithoutUniform && value !== 0)
    throw new TypeError(
      `not supported yet on the WebGL2 tier (Rule 11.11): the program of "${first.label}" was built without the first-instance uniform.`,
    );
}
