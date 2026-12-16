export interface RenderedModules {
  readonly type: string;
  readonly modules?: Readonly<Record<string, { readonly renderedExports?: readonly string[] }>>;
}

const normalized = (path: string): string => path.replace(/\\/g, '/');

export function cpuOnlyCallsOf(
  cpuOnly: ReadonlyMap<string, ReadonlyMap<string, string>>,
  bundle: Readonly<Record<string, RenderedModules>>,
): string[] {
  const calls: string[] = [];
  for (const entry of Object.values(bundle))
    for (const [id, rendered] of Object.entries(entry.modules ?? {})) {
      const path = normalized(id.split('?')[0]!);
      for (const name of rendered.renderedExports ?? []) {
        const why = cpuOnly.get(path)?.get(name);
        if (why !== undefined) calls.push(`${name}() of ${path}: ${why}`);
      }
    }
  return calls;
}

export function cpuOnlyRefusal(calls: readonly string[], tiers: readonly string[]): string {
  return (
    `typeshade(): this build has the tiers ${tiers.join(', ')}, and a call below can run only on ` +
    `the CPU tier (change 0195):\n${calls.map((c) => `  ${c}`).join('\n')}\n` +
    `Add 'cpu' to the tiers option of typeshade() or leave the call out.`
  );
}
