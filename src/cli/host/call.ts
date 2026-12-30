interface Call {
  readonly command?: string | undefined;
  readonly host?: string | undefined;
  readonly against?: string | undefined;
  readonly driver?: string | undefined;
}

export function refusedHostCall({ command, host, against, driver }: Call): string | undefined {
  if (host === undefined) return undefined;
  if (command !== 'results' && command !== 'explain')
    return 'typeshade: --host belongs to typeshade results and typeshade explain.';
  if (command === 'results')
    return against === undefined
      ? undefined
      : 'typeshade results: --against takes the host file of the saved results, with no --host.';
  return driver === undefined
    ? 'typeshade explain: --host needs --driver fxc: explain counts the shader alone, and a body of --host changes no count.'
    : undefined;
}
