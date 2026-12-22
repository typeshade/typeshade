const EMULATION_PREFIX = /^_(?:ph|Ph)/u;

export const takesEmulationName = (name: string): boolean => EMULATION_PREFIX.test(name);

export function clearOfEmulation(name: string): string {
  const spelled = name.replace(/[$_]+/gu, '_');
  return takesEmulationName(spelled) ? `ts${spelled}` : name;
}
