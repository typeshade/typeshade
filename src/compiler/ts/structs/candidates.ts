import ts from 'typescript';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic } from '../diagnostic.js';
import { aliasTargetsOf, setRefusedGenerics } from '../type-map.js';
import { circularAliasNames } from '../type-map/circular-aliases.js';
import type { Candidate } from './candidate.js';
import { declaresContractMember } from './contract-declared.js';
import { duplicateStructMessage } from './add-struct.js';
import { reachableCandidates } from './inheritance.js';

export function candidateOf(stmt: ts.Statement): Candidate | undefined {
  if (ts.isInterfaceDeclaration(stmt)) {
    return {
      name: stmt.name.text,
      nameNode: stmt.name,
      members: stmt.members,
      spelling: 'interface',
      generic: (stmt.typeParameters?.length ?? 0) > 0,
      heritage: stmt.heritageClauses,
    };
  }
  if (ts.isTypeAliasDeclaration(stmt) && ts.isTypeLiteralNode(stmt.type)) {
    return {
      name: stmt.name.text,
      nameNode: stmt.name,
      members: stmt.type.members,
      spelling: 'type',
      generic: (stmt.typeParameters?.length ?? 0) > 0,
      heritage: undefined,
    };
  }
  return undefined;
}

export function collectCandidates(sourceFile: ts.SourceFile): Map<string, Candidate> {
  const out = new Map<string, Candidate>();
  for (const stmt of sourceFile.statements) {
    const candidate = candidateOf(stmt);
    if (candidate && !out.has(candidate.name)) out.set(candidate.name, candidate);
  }
  return out;
}

export function reportUnusedDuplicates(
  sourceFile: ts.SourceFile,
  reachable: ReadonlySet<string>,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const byName = new Map<string, { nameNode: ts.Identifier; candidate: boolean }[]>();
  for (const stmt of sourceFile.statements) {
    const candidate = candidateOf(stmt);
    const decl = candidate
      ? { name: candidate.name, nameNode: candidate.nameNode, candidate: true }
      : ts.isClassDeclaration(stmt) && stmt.name
        ? { name: stmt.name.text, nameNode: stmt.name, candidate: false }
        : undefined;
    if (!decl || reachable.has(decl.name)) continue;
    byName.set(decl.name, [...(byName.get(decl.name) ?? []), decl]);
  }
  for (const [name, decls] of byName) {
    if (decls.length < 2 || !decls.some((d) => d.candidate)) continue;
    for (const d of decls.slice(1)) {
      diagnostics.push(
        makeDiagnostic(
          sourceFile,
          d.nameNode,
          duplicateStructMessage(name),
          TS_CODES.DUPLICATE_SYMBOL,
        ),
      );
    }
  }
}

export function noteRefusedGenerics(sourceFile: ts.SourceFile): void {
  refuseGenericsOf(sourceFile, collectCandidates(sourceFile));
}

export function refuseGenericsOf(
  sourceFile: ts.SourceFile,
  candidates: ReadonlyMap<string, Candidate>,
): ReadonlySet<string> {
  const reached = reachableCandidates(sourceFile, candidates, aliasTargetsOf(sourceFile));
  const names = new Set(
    [...candidates.values()]
      .filter((c) => c.generic && reached.has(c.name) && !declaresContractMember(c.members))
      .map((c) => c.name),
  );
  setRefusedGenerics(sourceFile, new Set([...names, ...circularAliasNames(sourceFile)]));
  return names;
}

export function genericCandidateMessage(candidate: Candidate): string {
  const declaration = candidate.nameNode.parent as
    ts.InterfaceDeclaration | ts.TypeAliasDeclaration;
  const params = (declaration.typeParameters ?? []).map((p) => p.getText()).join(', ');
  const fields = candidate.members
    .filter(ts.isPropertySignature)
    .map((m) =>
      m.type === undefined ? m.name.getText() : `${m.name.getText()}: ${m.type.getText()}`,
    );
  const body =
    fields.length === 0
      ? '…'
      : fields.length > 3
        ? `${fields.slice(0, 2).join('; ')}; …`
        : fields.join('; ');
  const what = candidate.spelling === 'interface' ? 'a generic interface' : 'a generic type alias';
  return (
    `"${candidate.name}" is ${what}; a generic struct is written as a class, ` +
    `class ${candidate.name}<${params}> { ${body} } (surface §32).`
  );
}
