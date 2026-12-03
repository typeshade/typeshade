export function moduleRunTimeSentence(text: string, kind: 'constant' | 'variable'): string {
  return (
    `"${text}" is evaluated when the shader runs, and a module ${kind} has no such time. ` +
    `A module ${kind} with this form is not supported yet. The form compiles inside a function.`
  );
}
