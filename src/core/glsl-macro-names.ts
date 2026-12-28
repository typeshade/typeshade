// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).

import { clearOfEmulation, takesEmulationName } from './passes/gl-compute/emulation-prefix.js';

const PREPROCESSOR_NAME = /^(?:GL_|defined$)/u;

export const cannotDefine = (name: string): boolean =>
  takesEmulationName(name) || PREPROCESSOR_NAME.test(name);

export const definable = (name: string): string =>
  PREPROCESSOR_NAME.test(name) ? `ts_${name}` : clearOfEmulation(name);
