import type { SourceFile } from 'typescript/ast';
import { isFunctionDeclaration, isIdentifier, isVariableStatement } from 'typescript/ast/is';
import type { ExternRequirement } from '../../../core/reflect/entry-types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { isHostDeclaration } from '../host-functions/declaration.js';
import { isHostGlobalDeclaration } from '../host-functions/global-declaration.js';
import type { LinkedProgram } from '../link/types.js';

function declarationNamed(face: SourceFile, name: string) {
  for (const s of face.statements) {
    if (isFunctionDeclaration(s) && isHostDeclaration(s) && s.name?.text === name) return s;
    if (!isVariableStatement(s)) continue;
    const found = s.declarationList.declarations.find(
      (d) => isHostGlobalDeclaration(d) && isIdentifier(d.name) && d.name.text === name,
    );
    if (found !== undefined) return found;
  }
  return undefined;
}

export function hostNotes(
  face: SourceFile,
  linked: LinkedProgram | undefined,
  requires: readonly ExternRequirement[] | undefined,
  hostName: string,
): TsCompilerDiagnostic[] {
  return (requires ?? []).map((r) => {
    const decl = declarationNamed(face, r.name);
    const from = decl?.getStart(face) ?? 0;
    const to = decl?.getEnd() ?? 0;
    const mapped = linked?.map(from, to);
    const sf = mapped?.file.sourceFile ?? face;
    const start = mapped?.start ?? from;
    const end = mapped?.end ?? to;
    const at = sf.getLineAndCharacterOfPosition(start);
    const until = sf.getLineAndCharacterOfPosition(end);
    return {
      message:
        `The host's shader text supplies the ${r.kind} "${r.name}", so typeshade/runtime ` +
        `does not load this module.`,
      fileName: mapped === undefined ? hostName : mapped.file.name,
      line: at.line + 1,
      character: at.character + 1,
      endLine: until.line + 1,
      endCharacter: until.character + 1,
      category: 'message',
      start,
      length: end - start,
    };
  });
}
