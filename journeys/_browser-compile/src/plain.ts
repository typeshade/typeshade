// A page that compiles at build time only: it imports a shader module and the compiler's
// compile(), and never typeshade/wasm, so its build carries no tsc.wasm.
import { compile } from 'typeshade/compiler';
import { double } from './double.shade.ts';

const refused = compile('"use typeshade";\nexport const one = (): f32 => 1.;\n').diagnostics.map(
  (d) => `${d.code} ${d.message}`,
);
Object.assign(window, { __plain: { double: double(2), refused } });
