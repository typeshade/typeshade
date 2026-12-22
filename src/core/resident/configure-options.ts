type ConfigureOptions = Readonly<
  Partial<Record<'prefer' | 'runtime' | 'limits' | 'features' | 'fp64Flavor', unknown>>
>;

export function restoresDefaults(options: ConfigureOptions): boolean {
  return (
    options.prefer === undefined &&
    options.runtime === undefined &&
    options.limits === undefined &&
    options.features === undefined &&
    options.fp64Flavor === undefined
  );
}

export function firstChanged(
  was: Readonly<Record<string, number>>,
  now: Readonly<Record<string, number>>,
): string | undefined {
  for (const name of [...new Set([...Object.keys(was), ...Object.keys(now)])])
    if (was[name] !== now[name]) return name;
  return undefined;
}

export function sameNames(a: readonly string[], b: readonly string[]): boolean {
  const x = [...new Set(a)].sort();
  const y = [...new Set(b)].sort();
  return x.length === y.length && x.every((n, i) => n === y[i]);
}
