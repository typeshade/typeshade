import type { GL } from './types.js';

export class GlValidation {
  readonly #scopes: (string | null)[] = [];

  push(): void {
    this.#scopes.push(null);
  }

  pop(gl: GL): Promise<string | null> {
    const own = this.#scopes.pop() ?? null;
    const e = gl.getError();
    const native = e === gl.NO_ERROR ? null : `WebGL2 error 0x${e.toString(16).padStart(4, '0')}`;
    return Promise.resolve(own ?? native);
  }

  fail(message: string): never {
    if (this.#scopes.length > 0 && this.#scopes[this.#scopes.length - 1] === null)
      this.#scopes[this.#scopes.length - 1] = message;
    throw new TypeError(message);
  }
}
