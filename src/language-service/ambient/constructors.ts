import { SCALAR_CAST } from '../../compiler/ts/numeric.js';
import { FUNCTION_DOCS } from '../docs.js';
import { renderJSDoc } from './type-docs.js';
import { MAT_ARITIES } from './matrix-types.js';
import { VEC_TYPE_ELEM, vecTypeName } from './vector-types.js';
import type { VecElem } from './vector-types.js';

// Why: the compiler's `VEC_CTOR` table in `lower/expression-call.ts` is private, and it accepts
// `vec2`/`vec3`/`vec4` with the `f`/`i`/`u`/`f64` suffixes but never the bare `d` suffix.
const VEC_CTOR_NAMES = [...VEC_TYPE_ELEM.keys()].filter((name) => !/d$/.test(name));

const NATIVE_VEC_ELEMS: readonly VecElem[] = ['f32', 'i32', 'u32', 'bool'];

const vecCtorOverloads = (name: string, elem: VecElem): string => {
  const n = Number(name.match(/\d/)![0]) as 2 | 3 | 4;
  const generic = /^vec[234]$/.test(name);
  const type = generic ? `VecFor${n}<T>` : vecTypeName(elem, n);
  const head = generic ? `declare function ${name}<T = f32>` : `declare function ${name}`;
  const c = elem === 'bool' ? 'bool' : 'number';
  const shorter = (k: 2 | 3): string => vecTypeName(elem, k);
  const lines: string[] = [];
  if (elem !== 'f64') lines.push(`${head}(): ${type}`);
  if (n === 2) {
    lines.push(`${head}(x: ${c}, y: ${c}): ${type}`);
  } else if (n === 3) {
    lines.push(`${head}(x: ${c}, y: ${c}, z: ${c}): ${type}`);
    lines.push(`${head}(v: ${shorter(2)}, z: ${c}): ${type}`);
    lines.push(`${head}(x: ${c}, v: ${shorter(2)}): ${type}`);
  } else {
    lines.push(`${head}(x: ${c}, y: ${c}, z: ${c}, w: ${c}): ${type}`);
    lines.push(`${head}(v: ${shorter(3)}, w: ${c}): ${type}`);
    lines.push(`${head}(v: ${shorter(2)}, z: ${c}, w: ${c}): ${type}`);
    lines.push(`${head}(x: ${c}, v: ${shorter(2)}, w: ${c}): ${type}`);
    lines.push(`${head}(x: ${c}, y: ${c}, v: ${shorter(2)}): ${type}`);
    lines.push(`${head}(x: ${c}, v: ${shorter(3)}): ${type}`);
    lines.push(`${head}(a: ${shorter(2)}, b: ${shorter(2)}): ${type}`);
  }
  lines.push(`${head}(scalar: ${c}): ${type}`);
  if (elem !== 'f64') lines.push(`${head}(v: ${vecTypeName(elem, n)}): ${type}`);
  if (generic) {
    const bools = Array.from({ length: n }, (_, i) => `${'xyzw'[i]!}: bool`).join(', ');
    lines.push(`declare function ${name}<T>(${bools}): VecFor${n}<T>`);
    lines.push(`declare function ${name}<T>(scalar: bool): VecFor${n}<T>`);
  }
  if (elem !== 'f64') {
    for (const other of NATIVE_VEC_ELEMS) {
      if (other === elem) continue;
      lines.push(`${head}(v: ${vecTypeName(other, n)}): ${type}`);
    }
  }
  if (elem === 'f32') {
    lines.push(`declare function ${name}(v: ${vecTypeName('f64', n)}): ${vecTypeName('f32', n)}`);
  }
  return lines.join('\n');
};

const vecCtors = VEC_CTOR_NAMES.map((name) => {
  const overloads = vecCtorOverloads(name, VEC_TYPE_ELEM.get(name)!);
  const doc = FUNCTION_DOCS[name];
  if (!doc) return overloads;
  return overloads
    .split('\n')
    .map((line) => {
      const match = line.match(/^declare function (\w+)/);
      if (!match) return line;
      return `${renderJSDoc(doc)}\n${line}`;
    })
    .join('\n');
}).join('\n');

const matCtorOverloads = MAT_ARITIES.flatMap((cols) =>
  MAT_ARITIES.flatMap((rows) => {
    const name = `mat${cols}x${rows}`;
    const t = `mat${cols}x${rows}`;
    const columns = Array.from({ length: cols }, (_, i) => `c${i}: vec${rows}`).join(', ');
    const comps = Array.from({ length: cols * rows }, (_, i) => `e${i}: number`).join(', ');
    const bigger = MAT_ARITIES.flatMap((c2) =>
      MAT_ARITIES.flatMap((r2) =>
        c2 >= cols && r2 >= rows ? [`declare function NAME(m: mat${c2}x${r2}): ${t}`] : [],
      ),
    );
    const forms = [
      `declare function NAME(): ${t}`,
      `declare function NAME(${columns}): ${t}`,
      `declare function NAME(${comps}): ${t}`,
      ...bigger,
    ];
    const names = cols === rows ? [name, `${name}f`, `mat${cols}`] : [name, `${name}f`];
    return names.flatMap((n) => {
      const doc = FUNCTION_DOCS[n];
      return forms.map((f) => {
        const line = f.replace(/NAME/g, n);
        return doc ? `${renderJSDoc(doc)}\n${line}` : line;
      });
    });
  }),
).join('\n');

const SCALAR_CAST_NAMES = Object.keys(SCALAR_CAST);

const scalarCasts = SCALAR_CAST_NAMES.map((name) => {
  const zero = name === 'f64' ? '' : `declare function ${name}(): ${name}\n`;
  // Why: WGSL takes a bool in a scalar cast (wgsl.txt:20207). `f64` is the exception, since the
  // compiler widens an f32 only.
  const arg = name === 'f64' ? 'number' : 'number | bool';
  const line = `${zero}declare function ${name}(x: ${arg}): ${name}`;
  const doc = FUNCTION_DOCS[name];
  if (!doc) return line;
  return line
    .split('\n')
    .map((l) => `${renderJSDoc(doc)}\n${l}`)
    .join('\n');
}).join('\n');

export const CONSTRUCTORS_DTS = `${vecCtors}
${matCtorOverloads}

${scalarCasts}

`;
