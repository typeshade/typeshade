import { refuseUnknownKey } from '../option-keys.js';
import type { configure } from '../resident.js';

type ConfigureOptions = Parameters<typeof configure>[0];

const CONFIGURE_KEYS: Record<keyof ConfigureOptions, true> = {
  prefer: true,
  runtime: true,
  limits: true,
  features: true,
  fp64Flavor: true,
};

export const refuseUnknownConfigureKey = (options: object): void =>
  refuseUnknownKey('configure()', 'the options object', options, CONFIGURE_KEYS);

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
