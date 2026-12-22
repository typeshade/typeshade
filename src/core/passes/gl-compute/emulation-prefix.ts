const EMULATION_PREFIX = /^_(?:ph|Ph)/u;

export const takesEmulationName = (name: string): boolean => EMULATION_PREFIX.test(name);

export const clearOfEmulation = (name: string): string =>
  takesEmulationName(name) ? `ts${name}` : name;
