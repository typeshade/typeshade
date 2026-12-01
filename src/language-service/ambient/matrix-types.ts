export const MAT_ARITIES = [2, 3, 4] as const;
const matTypeAliases = MAT_ARITIES.flatMap((cols) =>
  MAT_ARITIES.flatMap((rows) => {
    const elem = cols === rows ? "typeof f64Tag extends keyof T ? 'f64' : 'f32'" : "'f32'";
    const param = cols === rows ? '<T extends f32 | f64 = f32>' : '';
    const body = `Mat<${elem}, ${cols}, ${rows}>`;
    const lines = [`type mat${cols}x${rows}${param} = ${body}`];
    if (cols === rows) lines.push(`type mat${cols}${param} = mat${cols}x${rows}<T>`);
    lines.push(`type mat${cols}x${rows}f = mat${cols}x${rows}`);
    return lines;
  }),
).join('\n');

export const MATRIX_TYPES_DTS = `declare const matTag: unique symbol
/** A matrix of \`C\` columns and \`R\` rows (§40), column-major as both targets are: \`m[j]\` is
 * column j, a \`vecR\`. The tag carries the element and BOTH dimensions, so \`mat2x3\` and
 * \`mat3x2\` are not interchangeable — they transpose into each other rather than being the
 * same type.
 *
 * An f32 matrix takes any integer column index, a runtime one included (\`m[i]\` with an
 * \`i: u32\`), which WGSL allows and the compiler lowers, so it carries an index signature the
 * way a native vector does, and admits what that one admits (\`m[4]\` is the compiler's TS8016
 * alone). An emulated-double matrix takes none, because the compiler refuses to index one at
 * all (\`TS8003 Cannot index mat4x4<f64>.\`), so \`m[i]\` stays TS7053 on it. The literal lane
 * keys stay on both: a constant index reads through them as it always has, and they keep the
 * intersection two types wide, which is what keeps \`mat4<f64>\` its name in a message rather
 * than the bare tag it prints as without them. */
type Mat<E extends string, C extends 2 | 3 | 4, R extends 2 | 3 | 4> = {
  readonly [matTag]: readonly [E, C, R]
} & Pick<
  { 0: MatColumn<E, R>; 1: MatColumn<E, R>; 2: MatColumn<E, R>; 3: MatColumn<E, R> },
  LaneKeys<C>
> &
  (E extends 'f32' ? { [column: number]: MatColumn<E, R> } : {})
/** A column of a matrix: a \`vecR\` of its element. An emulated-double matrix has no column
 * type an author can hold — the compiler refuses indexing one — so it resolves to \`never\`
 * rather than quietly reading as a vector of f32. */
type MatColumn<E extends string, R extends 2 | 3 | 4> = E extends 'f32'
  ? R extends 2
    ? vec2
    : R extends 3
      ? vec3
      : vec4
  : never
${matTypeAliases}

`;
