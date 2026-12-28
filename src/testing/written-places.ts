import { emitGlslModule } from '../core/backends/glsl.js';
import { emitModule } from '../core/backends/wgsl.js';
import { compileModule } from '../core/oracle.js';
import { bothTake, type BothHalves, type BothHalvesOptions } from './both-halves.js';

export type Scalar = 'f32' | 'f64';

export interface Place {
  readonly name: string;
  readonly source: string;
  readonly files?: Readonly<Record<string, string>>;
}

export const HEAD = '"use typeshade";\n';
const MAIN = '/p/a.shade.ts';
const LIB = '/p/b.shade.ts';

export function placesOf(expr: string, type: Scalar, decls = ''): readonly Place[] {
  const vector = type === 'f32' ? 'vec2' : 'vec2f64';
  const matrix = type === 'f32' ? 'mat2x2f' : 'mat2<f64>';
  const fn = (body: string): string => `export function f(): ${type} { ${body} }\n`;
  const at = (name: string, above: string, body: string): Place => ({
    name,
    source: HEAD + decls + above + fn(body),
  });
  return [
    at('a function', '', `return ${expr};`),
    at('a local const', '', `const k: ${type} = ${expr}; return k;`),
    at('a closure', '', `const g = (): ${type} => ${expr}; return g();`),
    at('a module constant with a type', `const K: ${type} = ${expr};\n`, 'return K;'),
    ...(type === 'f32'
      ? [at('a module constant without a type', `const K = ${expr};\n`, 'return K;')]
      : []),
    {
      name: 'an imported constant',
      source: `${HEAD}import { K } from './b.shade.ts';\n${fn('return K;')}`,
      files: { [LIB]: `${HEAD}${decls}export const K: ${type} = ${expr};\n` },
    },
    at('a static field', `class C { static K: ${type} = ${expr}; }\n`, 'return C.K;'),
    at('a namespace', `namespace N { export const K: ${type} = ${expr}; }\n`, 'return N.K;'),
    at('a vector', `const V = ${vector}(${expr}, 0.5);\n`, 'return V.x;'),
    at('a matrix', `const M = ${matrix}(${expr}, 0., 0., 1.);\n`, 'return M[0].x;'),
    at('an array', `const A = array<${type}, 2>(${expr}, 1.);\n`, 'return A[0];'),
    at('a list', `const L: array<${type}, 2> = [${expr}, 1.];\n`, 'return L[0];'),
    at(
      'a struct',
      `class P { a: ${type}; b: ${type} }\nconst S: P = { a: ${expr}, b: 1. };\n`,
      'return S.a;',
    ),
    at('a module variable', `let w: ${type} = ${expr};\n`, 'return w;'),
  ];
}

export function take(place: Place): BothHalves {
  const { files } = place;
  const options: BothHalvesOptions = files
    ? { fileName: MAIN, compile: { readDocument: (name) => files[name] } }
    : {};
  return bothTake(place.source, options);
}

export function valuesOf(halves: BothHalves, name = 'f'): { f32: unknown; f64: unknown } {
  const run = (precision: 'f32' | 'f64'): unknown =>
    compileModule(halves.result.module, { precision }).fns[name]!();
  return { f32: run('f32'), f64: run('f64') };
}

export function emitted(halves: BothHalves): { wgsl: string; glsl: string } {
  return {
    wgsl: emitModule(halves.result.module),
    glsl: String(emitGlslModule(halves.result.module)),
  };
}

export const NUMBER = /^-?\d+(\.\d*)?(e[+-]?\d+)?$/;

export function written(text: string, before: RegExp): number {
  const found = before.exec(text)?.[1];
  if (found === undefined || !NUMBER.test(found)) {
    throw new Error(`no written number after ${String(before)} in:\n${text}`);
  }
  return Number(found);
}
