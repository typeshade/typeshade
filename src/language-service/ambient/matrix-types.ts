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
// The literal keys a matrix takes a constant column index by, at each column count.
type LaneKeys<N extends 2 | 3 | 4> = N extends 2 ? 0 | 1 : N extends 3 ? 0 | 1 | 2 : 0 | 1 | 2 | 3
/** A matrix of \`C\` columns and \`R\` rows (§40), column-major as both targets are: \`m[j]\` is
 * column j, a \`vecR\`. The tag carries the element and BOTH dimensions, so \`mat2x3\` and
 * \`mat3x2\` are not interchangeable — they transpose into each other rather than being the
 * same type.
 *
 * A matrix takes any integer column index, a runtime one included (\`m[i]\` with an
 * \`i: u32\`), which WGSL allows and the compiler lowers. The literal keys are what keeps
 * \`mat4<f64>\` its name in a message rather than the bare tag it prints as without them. */
type Mat<E extends 'f32' | 'f64', C extends 2 | 3 | 4, R extends 2 | 3 | 4> = {
  readonly [matTag]: readonly [E, C, R]
} & Pick<
  { 0: MatColumn<E, R>; 1: MatColumn<E, R>; 2: MatColumn<E, R>; 3: MatColumn<E, R> },
  LaneKeys<C>
> & { [column: number]: MatColumn<E, R> }
/** A column of a matrix: a \`vecR\` of its element. */
type MatColumn<E extends 'f32' | 'f64', R extends 2 | 3 | 4> = {
  f32: { 2: vec2; 3: vec3; 4: vec4 }
  f64: { 2: vec2f64; 3: vec3f64; 4: vec4f64 }
}[E][R]
${matTypeAliases}

`;
