function definePrototypeNamedField(object: object, name: string, value: unknown): void {
  Object.defineProperty(object, name, {
    value,
    writable: true,
    enumerable: true,
    configurable: true,
  });
}

export function setOwnField<T>(object: Record<string, T>, name: string, value: T): void {
  if (name === '__proto__') definePrototypeNamedField(object, name, value);
  else object[name] = value;
}

export const holdsField = (object: object, name: string): boolean =>
  name === '__proto__' ? Object.hasOwn(object, name) : name in object;
