import type { WrittenForms } from '../../core/explain/origins.js';
import { continuesItsIf, isWrittenSelect, writtenBranchOf } from '../ts/sequence/written-branch.js';

export const writtenForms: WrittenForms = { isWrittenSelect, writtenBranchOf, continuesItsIf };
