import { checkIndirectGeometry, drawRecord } from '../indirect-geometry.js';
import { parts } from '../parts.js';

parts.indirect = { check: checkIndirectGeometry, draw: drawRecord };
