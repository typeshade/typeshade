const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`;

export function hostTextRefusal(path: string | undefined, names: readonly string[]): TypeError {
  const file = path === undefined ? 'The program' : `"${path.slice(path.search(/[^/\\]*$/))}"`;
  return new TypeError(
    `${file} needs ${listed(names)}, which the host's shader text supplies. typeshade/runtime ` +
      `does not take host shader text yet: join the text of emitGlslFragment() or compile() ` +
      `with yours in the build.`,
  );
}

export const refuseHostCall = (file: string, names: readonly string[]): Promise<never> =>
  Promise.reject(hostTextRefusal(file, names));
