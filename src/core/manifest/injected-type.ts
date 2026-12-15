import type { BindEntry } from '../reflect.js';

export function typeOfInjected(e: BindEntry): string {
  if (e.resourceKind === 'texture') return `texture_2d<${e.textureElem ?? 'f32'}>`;
  if (e.resourceKind === 'storage-buffer') return e.structName ?? 'storage';
  return e.resourceKind;
}
