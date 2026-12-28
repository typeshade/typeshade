import { parts } from '../parts.js';
import { boundBuffer, geometryBufferOfState } from '../program/resident-binding.js';
import { BufferStore } from './buffer-store.js';

export function holdBuffers(): void {
  parts.buffers = { Store: BufferStore, bound: boundBuffer, geometry: geometryBufferOfState };
}
