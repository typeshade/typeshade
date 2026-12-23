export const alsoDeclares = (name: string): string =>
  `"${name}" is supplied by the host, and this file also declares "${name}": rename the ` +
  `other declaration.`;

export const usedAsValue = (name: string): string =>
  `"${name}" is supplied by the host, and using it as a value is not supported yet: ` +
  `call it in a function of this module and use that function.`;
