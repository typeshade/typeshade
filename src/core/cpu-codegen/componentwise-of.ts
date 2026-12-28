import { COMPONENTWISE, type Componentwise } from '../cpu-runtime.js';

export function componentwiseOf(name: string): Componentwise | undefined {
  return Object.hasOwn(COMPONENTWISE, name)
    ? (COMPONENTWISE as Readonly<Record<string, Componentwise>>)[name]
    : undefined;
}
