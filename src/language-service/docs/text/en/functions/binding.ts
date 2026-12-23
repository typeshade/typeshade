import type { DocTexts } from '../../types.js';

export const BINDING_TEXTS: DocTexts = {
  uniform:
    'Declares a uniform binding of type T, at the optional `slot` and `binding`; use `declare const name: uniform<T>` or `const name = uniform<T>()`.',
  storage:
    'Declares a storage binding of type T, at the optional `slot` and `binding`; use `declare const name: storage<T>` for read-write access or `declare const name: storage<T, "read">` for read-only access. The access mode is part of the type, as it is in WGSL (`var<storage, read_write>`); the declaration is always `declare const`.',
};
