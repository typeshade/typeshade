import type { SourceFile } from 'typescript/ast';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import type { Candidate } from './candidate.js';
import { checkLocationSlots } from './entry-io.js';
import { signatureFields } from './field-shapes.js';
import { INTERPOLATE_PLACE, INVARIANT_PLACE } from './io-place-messages.js';

export function checkUnusedExportedIo(
  candidate: Candidate,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  if ((candidate.heritage?.length ?? 0) > 0) return;
  const said: TsCompilerDiagnostic[] = [];
  const fields = signatureFields(candidate.members, candidate.name, sourceFile, said);
  if (
    fields.length !== candidate.members.length ||
    said.some(
      (d) => !d.message.startsWith(INTERPOLATE_PLACE) && !d.message.startsWith(INVARIANT_PLACE),
    )
  )
    return;
  checkLocationSlots(said, sourceFile, candidate.nameNode, candidate.name, fields);
  diagnostics.push(...said);
}
