export type DeviceOrigin = 'host' | 'runtime' | 'device';

export function limitRemedy(
  origin: DeviceOrigin,
  adapter: Readonly<Record<string, number>>,
  name: string,
  have: number,
): string {
  if (origin === 'host')
    return 'Request the limit in requestDevice({ requiredLimits }) for the device the runtime was given.';
  if (adapter[name] === have) return 'This adapter supports no more.';
  return 'Pass the program in createDevice({ programs }), or raise the limit with createDevice({ limits }).';
}
