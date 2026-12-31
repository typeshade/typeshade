const EXPORT = 'export function compile(';

/** The text of `src/compiler/ts/compile.ts` with its `compile` wrapped by the recorder. */
export function recordingModule(text: string): string {
  if (text.split(EXPORT).length !== 2)
    throw new Error(
      `test shaders: compile.ts does not hold \`${EXPORT}\` once, so no program can be recorded. ` +
        'Update scripts/test-shaders/recording-module.ts.',
    );
  return `${text.replace(EXPORT, 'function compileUnrecorded(')}
export function compile(source: string, options?: CompileOptions): CompileResult {
  const result = compileUnrecorded(source, options);
  (globalThis as { __recordCompile?: (s: string, o: CompileOptions | undefined, r: CompileResult) => void })
    .__recordCompile?.(source, options, result);
  return result;
}
`;
}
