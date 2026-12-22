import { SCALAR_CAST } from '../../compiler/ts/numeric.js';
import { FUNCTION_DOCS } from '../docs.js';
import { parameterList } from '../docs/parameter-names/index.js';
import { renderJSDoc } from './type-docs.js';
import { MAT_ARITIES } from './matrix-types.js';
import { VEC_TYPE_ELEM, vecTypeName } from './vector-types.js';
import type { VecElem } from './vector-types.js';

// Why: the compiler's `VEC_CTOR` table in `lower/expression-call.ts` is private, and it accepts
// `vec2`/`vec3`/`vec4` with the `f`/`i`/`u`/`f64` suffixes but never the bare `d` suffix.
const VEC_CTOR_NAMES = [...VEC_TYPE_ELEM.keys()].filter((name) => !/d$/.test(name));

const VEC_ELEMS: readonly VecElem[] = ['f32', 'i32', 'u32', 'bool', 'f64'];

const vecCtorOverloads = (name: string, elem: VecElem): string => {
  const n = Number(name.match(/\d/)![0]) as 2 | 3 | 4;
  const generic = /^vec[234]$/.test(name);
  const type = generic ? `VecFor${n}<T>` : vecTypeName(elem, n);
  const head = generic ? `declare function ${name}<T = f32>` : `declare function ${name}`;
  const c = elem === 'bool' ? 'bool' : 'number';
  const shorter = (k: 2 | 3): string => vecTypeName(elem, k);
  const lines: string[] = [];
  const declare = (types: readonly string[], result = type, prefix = head): void => {
    lines.push(`${prefix}(${parameterList(name, types)}): ${result}`);
  };
  lines.push(`${head}(): ${type}`);
  if (n === 2) {
    declare([c, c]);
  } else if (n === 3) {
    declare([c, c, c]);
    declare([shorter(2), c]);
    declare([c, shorter(2)]);
  } else {
    declare([c, c, c, c]);
    declare([shorter(3), c]);
    declare([shorter(2), c, c]);
    declare([c, shorter(2), c]);
    declare([c, c, shorter(2)]);
    declare([c, shorter(3)]);
    declare([shorter(2), shorter(2)]);
  }
  declare([c]);
  declare([vecTypeName(elem, n)]);
  if (generic) {
    declare(Array<string>(n).fill('bool'), `VecFor${n}<T>`, `declare function ${name}<T>`);
    declare(['bool'], `VecFor${n}<T>`, `declare function ${name}<T>`);
  }
  for (const other of VEC_ELEMS) {
    if (other !== elem) declare([vecTypeName(other, n)]);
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
    const square = cols === rows;
    const names = square ? [name, `${name}f`, `mat${cols}`] : [name, `${name}f`];
    return names.flatMap((n) => {
      const doc = FUNCTION_DOCS[n];
      const generic = square && n !== `${name}f`;
      const head = generic ? `${n}<T extends f32 | f64 = f32>` : n;
      const result = generic ? `${name}<T>` : name;
      const column = generic ? `VecFor${rows}<T>` : `vec${rows}`;
      const declare = (types: readonly string[]): string =>
        `declare function ${head}(${parameterList(n, types)}): ${result}`;
      const bigger = MAT_ARITIES.flatMap((c2) =>
        MAT_ARITIES.flatMap((r2) => {
          if (c2 < cols || r2 < rows) return [];
          const source = `mat${c2}x${r2}`;
          return [declare([square && c2 === r2 ? `${source} | ${source}<f64>` : source])];
        }),
      );
      const forms = [
        `declare function ${head}(): ${result}`,
        declare(Array<string>(cols).fill(column)),
        declare(Array<string>(cols * rows).fill('number')),
        ...bigger,
      ];
      return forms.map((line) => (doc ? `${renderJSDoc(doc)}\n${line}` : line));
    });
  }),
).join('\n');

const SCALAR_CAST_NAMES = Object.keys(SCALAR_CAST);

const scalarCasts = SCALAR_CAST_NAMES.map((name) => {
  // Why: WGSL takes a bool in a scalar cast (wgsl.txt:20207).
  const line =
    `declare function ${name}(): ${name}\n` +
    `declare function ${name}(${parameterList(name, ['number | bool'])}): ${name}`;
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
