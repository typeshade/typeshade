import type { HostNumber } from '../../../core/host-values.js';

export const vecName = (n: number, e: HostNumber | 'bool'): string =>
  `vec${n}${{ f32: '', i32: 'i', u32: 'u', bool: 'b', f64: 'f64' }[e]}`;

export const matName = (c: number, r: number, e: 'f32' | 'f64'): string =>
  `mat${c}x${r}${e === 'f64' ? '<f64>' : ''}`;
