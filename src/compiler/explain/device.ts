export const deviceOf = (renderer: string): string =>
  /^ANGLE \([^,]*, (.*?)(?: \(0x[0-9A-Fa-f]+\))? Direct3D11/.exec(renderer)?.[1] ?? renderer;
