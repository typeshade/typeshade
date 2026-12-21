import { ts } from '../api/index.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import type { Candidate } from './candidate.js';
import { checkLocationSlots } from './entry-io.js';
import { signatureFields } from './field-shapes.js';
import { INTERPOLATE_PLACE, INVARIANT_PLACE } from './io-place-messages.js';

export function exportsDeclaration(
  sourceFile: ts.SourceFile,
  stmt: ts.Statement,
  name: string,
): boolean {
  if (
    (ts.getModifiers(stmt as ts.HasModifiers) ?? []).some(
      (m) => m.kind === ts.SyntaxKind.ExportKeyword,
    )
  )
    return true;
  return sourceFile.statements.some(
    (st) =>
      ts.isExportDeclaration(st) &&
      st.moduleSpecifier === undefined &&
      st.exportClause !== undefined &&
      ts.isNamedExports(st.exportClause) &&
      st.exportClause.elements.some((el) => (el.propertyName ?? el.name).text === name),
  );
}

export function checkUnusedExportedIo(
  candidate: Candidate,
  sourceFile: ts.SourceFile,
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
