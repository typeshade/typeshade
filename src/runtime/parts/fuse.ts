import { runScope } from '../../core/fuse-record.js';
import { holdBuffers } from '../device/buffer-part.js';
import { chunkedPlan } from '../device/chunk-plan.js';
import { parts } from '../parts.js';

export function install(): void {
  holdBuffers();
  parts.fuse = { run: runScope, chunked: chunkedPlan };
}
