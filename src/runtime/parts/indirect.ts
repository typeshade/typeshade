import { checkIndirectGeometry, drawRecord } from '../indirect-geometry.js';
import { parts } from '../parts.js';

export function install(): void {
  parts.indirect = { check: checkIndirectGeometry, draw: drawRecord };
}
