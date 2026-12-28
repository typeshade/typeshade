export const alsoDeclares = (name: string): string =>
  `"${name}" is supplied by the host, and this file also declares "${name}": rename the ` +
  `other declaration.`;

export const usedAsValue = (name: string): string =>
  `"${name}" is supplied by the host, and using it as a value is not supported yet: ` +
  `call it in a function of this module and use that function.`;

export const readInside = (name: string): string =>
  `"${name}" is a global the host supplies, and it has no value here: read it inside a function.`;

export const sizedByHost = (name: string): string =>
  `An array size cannot use "${name}", a global the host supplies: the size is fixed when the ` +
  `module compiles. Read "${name}" inside a function.`;
