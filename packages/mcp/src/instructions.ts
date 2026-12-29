export function instructionsFor(compiler: string): string {
  return [
    `TypeShade (compiler ${compiler}) is a shader language written as TypeScript: a file that ` +
      'starts with the line "use typeshade" compiles to WGSL and GLSL ES 3.00.',
    "These tools answer from TypeShade's own compiler and language service. They know GPU " +
      "types that TypeScript's checker does not, and they drop the TypeScript errors that are " +
      'false for shader code (vector arithmetic, stage decorators), so trust them over a plain ' +
      'TypeScript diagnostic on a "use typeshade" file.',
    'After writing or editing a "use typeshade" file, call `check` on it and fix every error ' +
      'before moving on. Use `docs` to find the TypeShade name for a type, builtin function, ' +
      'attribute or builtin id instead of guessing a GLSL or HLSL spelling. Use `run` to test ' +
      'a helper or an entry point on the CPU with concrete inputs. Use `explain` to see which ' +
      'loops and functions of a slow shader run most and compute most.',
    'Lines and columns are 1-based. Paths are relative to the workspace root.',
  ].join('\n\n');
}
