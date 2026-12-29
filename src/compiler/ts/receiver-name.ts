import { madeName } from '../../core/ir/marked-names.js';

// Why: WGSL reserves "self", so the emitted object is spelled "self_".
export const SELF = madeName('self_');
