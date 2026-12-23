import type { SourceFile } from 'typescript/ast';
import type { ShaderType } from '../../../core/ir/types.js';
import type { Program } from '../function-values/cells/by-index.js';
import { isWrittenWhileRuns } from '../function-values/cells/still-while-held.js';
import { fileRunTable } from '../source-file/run-state.js';

export interface HeldCopy {
  readonly owner: string;
  readonly type: ShaderType;
  readonly refuse: () => void;
}

const held = fileRunTable<HeldCopy[]>();

export function noteHeldCopy(sourceFile: SourceFile, copy: HeldCopy): void {
  held.set(sourceFile, [...(held.get(sourceFile) ?? []), copy]);
}

export function settleHeldCopies(
  sourceFile: SourceFile,
  program: Program,
  capturing: ReadonlySet<string>,
): void {
  const copies = held.get(sourceFile) ?? [];
  held.set(sourceFile, []);
  for (const copy of copies)
    if (isWrittenWhileRuns(copy.owner, copy.type, program, capturing)) copy.refuse();
}
