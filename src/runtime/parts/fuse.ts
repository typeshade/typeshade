import { runScope } from '../../core/fuse-record.js';
import { chunkedPlan } from '../device/chunk-plan.js';
import { parts } from '../parts.js';

parts.fuse = { run: runScope, chunked: chunkedPlan };
