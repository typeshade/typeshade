import { stringToToken } from 'typescript/ast/scanner';
import type { Declaration, Node, SourceFile } from 'typescript/ast';
import { SyntaxKind } from 'typescript/ast';
import { isIdentifier, isVariableStatement } from 'typescript/ast/is';
import type { BindingDecl, FuncDecl, ModuleVarDecl, StructDecl } from '../../core/ir/nodes.js';
import type { SourceSpan } from '../../core/ir/span.js';
import { checkHostShareable } from './bindings/host-shareable.js';
import { emittedMemberName } from './class-names/member-names.js';
import { staticFieldDeclarations } from './class-names/static-fields.js';
import { TS_CODES } from './codes.js';
import { diagnosticAtSpan } from './diagnostic.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { moduleVarSourceName } from './module-var-names.js';
import { authorNameOf, innermostAt } from './lost-writes/author-name.js';
import { declarationKey, referencesOfUnlowered } from './lost-writes/unlowered.js';
import {
  callObservesWrite,
  callersIn,
  readersOf,
  reaching,
  reachedFrom,
  readsReached,
  usesOf,
  writtenAt,
  type Write,
} from './lost-writes/uses.js';
import { staticConstName } from './static-const-name.js';
import { authorTypeText, programFileOf } from './written-context.js';
import type { ShaderType } from '../../core/ir/types.js';

export const lostWriteMessage = (
  written: string,
  writer: string,
  entry: string,
  kind: 'let' | 'static',
  binding: string | undefined,
): string =>
  `${written} is written in ${writer}, and no write of it reaches ${entry}: ` +
  `${kind === 'let' ? 'a top-level let' : 'a static field'} is per invocation, so a write in a ` +
  `host call or in another file's entry never reaches ${entry} or a later call. ` +
  `Pass the value from the host instead: ` +
  (binding === undefined
    ? 'declare it as a uniform or storage binding and give it at the call.'
    : `declare const ${binding}, and give it at the call.`);

type Structs = ReadonlyMap<string, StructDecl>;

const isLane = (t: ShaderType): boolean =>
  (t.kind === 'scalar' && ['f32', 'i32', 'u32'].includes(t.scalar)) ||
  (t.kind === 'vec' && ['f32', 'i32', 'u32'].includes(t.elem));

const isStorageElement = (t: ShaderType, structs: Structs): boolean =>
  isLane(t) ||
  (t.kind === 'struct' &&
    structs
      .get(t.name)
      ?.fields.every(
        (f) =>
          isLane(f.type) &&
          (f.type.kind === 'scalar' || (f.type.kind === 'vec' && f.type.elem === 'f32')),
      ) === true);

const isArrayFree = (t: ShaderType, structs: Structs): boolean =>
  t.kind !== 'array' &&
  (t.kind !== 'struct' ||
    structs.get(t.name)?.fields.every((f) => isArrayFree(f.type, structs)) === true);

function hostDeclaration(
  written: string,
  type: ShaderType,
  structs: Structs,
  sourceFile: SourceFile,
  node: Node,
): string | undefined {
  const name = written.slice(written.lastIndexOf('.') + 1).replace(/^#/, '');
  const author = authorTypeText(type);
  const spelled = author.replace(/^bool$/, 'u32').replace(/^vec([234])b$/, 'vec$1u');
  if (/[|{]|=>/.test(spelled) || isReservedWord(name)) return undefined;
  if (type.kind === 'array') {
    const taken = type.sizeOverride === undefined && isStorageElement(type.elem, structs);
    return taken ? `${name}: storage<${spelled}>` : undefined;
  }
  if (!isArrayFree(type, structs)) return undefined;
  const refused: TsCompilerDiagnostic[] = [];
  if (spelled === author)
    checkHostShareable(
      { name, type, space: 'uniform' } as BindingDecl,
      structs,
      sourceFile,
      node,
      refused,
    );
  return refused.length === 0 ? `${name}: uniform<${spelled}>` : undefined;
}

function isReservedWord(name: string): boolean {
  const kind = stringToToken(name);
  return (
    name === 'eval' ||
    name === 'arguments' ||
    (kind !== undefined &&
      kind >= SyntaxKind.FirstReservedWord &&
      kind <= SyntaxKind.LastFutureReservedWord)
  );
}

const isOwn = (node: Node | undefined): boolean => node === undefined || programFileOf(node) === 0;

function ownVariables(
  sourceFile: SourceFile,
  statics: ReadonlyMap<string, string>,
): ReadonlyMap<string, Declaration> {
  const names = new Map<string, Declaration>();
  for (const stmt of sourceFile.statements) {
    if (!isVariableStatement(stmt) || !isOwn(stmt)) continue;
    for (const d of stmt.declarationList.declarations)
      if (isIdentifier(d.name)) names.set(d.name.text, d);
  }
  const fields = staticFieldDeclarations(sourceFile);
  for (const [name, field] of statics) {
    const declaration = fields.get(field);
    if (declaration !== undefined && isOwn(declaration)) names.set(name, declaration);
  }
  return names;
}

function writerName(write: Write, node: Node | undefined, sourceFile: SourceFile): string {
  const written = write.span === undefined ? undefined : innermostAt(sourceFile, write.span.start);
  return authorNameOf(written) ?? authorNameOf(node) ?? write.in.name;
}

export function dropLostWritesOnError(diagnostics: TsCompilerDiagnostic[]): void {
  if (!diagnostics.some((d) => d.category === 'error')) return;
  const kept = diagnostics.filter((d) => d.code !== TS_CODES.MODULE_VAR_WRITE_LOST);
  diagnostics.splice(0, diagnostics.length, ...kept);
}

const withoutSemicolon = (sourceFile: SourceFile, span: SourceSpan | undefined) =>
  span !== undefined && sourceFile.text[span.start + span.length - 1] === ';'
    ? { ...span, length: span.length - 1 }
    : span;

export function warnLostWrites(
  funcs: readonly FuncDecl[],
  vars: readonly ModuleVarDecl[],
  structs: Structs,
  nodes: ReadonlyMap<string, Declaration>,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const statics = new Map(
    [...staticFieldDeclarations(sourceFile).keys()].map((field) => {
      const dot = field.indexOf('.');
      return [staticConstName(field.slice(0, dot), emittedMemberName(field.slice(dot + 1))), field];
    }),
  );
  const declaredHere = ownVariables(sourceFile, statics);
  const perInvocation = new Map(
    vars
      .filter((v) => v.space === 'private' && declaredHere.has(moduleVarSourceName(v)))
      .map((v) => [v.name, v]),
  );
  const ownFuncs = funcs.filter((f) => isOwn(nodes.get(f.name)));
  const entries = ownFuncs
    .filter((f) => f.stage !== undefined || f.kernel === true)
    .sort((a, b) => (nodes.get(a.name)?.pos ?? 0) - (nodes.get(b.name)?.pos ?? 0));
  if (perInvocation.size === 0 || entries.length === 0) return;
  if (diagnostics.some((d) => d.category === 'error')) return;
  const uses = usesOf(funcs, new Set(perInvocation.keys()));
  const reached = entries.map((entry) => ({
    entry,
    funcs: reachedFrom(entry, uses),
  }));
  const reachedWrites = new Set(
    reached.flatMap((r) =>
      [...r.funcs].flatMap((f) => (uses.get(f)?.writes ?? []).map((w) => w.variable)),
    ),
  );
  const pending = referencesOfUnlowered(
    sourceFile,
    sourceFile.statements.filter(isOwn),
    new Set(funcs.map((f) => declarationKey(nodes.get(f.name)))),
  );
  const declaredFuncs = ownFuncs.flatMap((fn) => {
    const node = declarationKey(nodes.get(fn.name));
    return node === undefined ? [] : [{ fn, node }];
  });
  const callers = callersIn(uses);
  const isReadBack = (w: Write, declaration: Declaration): boolean => {
    if (callObservesWrite(w, uses)) return true;
    const toWrite = reaching([w.in], callers);
    const toRead = reaching(readersOf(uses, w.variable, w.step), callers, w.step);
    const reachesWrite = (f: FuncDecl): boolean => toWrite.has(f);
    const reachesRead = (f: FuncDecl): boolean => toRead.has(f);
    if (ownFuncs.some((f) => reachesWrite(f) && reachesRead(f))) return true;
    return pending.some((references) => {
      const used = declaredFuncs.filter(({ node }) => references.has(node)).map(({ fn }) => fn);
      return used.some(reachesWrite) && (references.has(declaration) || used.some(reachesRead));
    });
  };
  const siteOf = (w: Write): string | Write =>
    w.span === undefined ? w : `${String(w.span.start)}:${w.variable}`;
  const readerOf = new Map(
    [...perInvocation.keys()].map((variable) => [
      variable,
      reached.find((r) => readsReached(r.funcs, uses, variable)),
    ]),
  );
  const lost = ownFuncs.flatMap((fn) =>
    (uses.get(fn)?.writes ?? []).flatMap((w) => {
      if (!perInvocation.has(w.variable) || reachedWrites.has(w.variable)) return [];
      const reader = readerOf.get(w.variable);
      if (reader === undefined) return [];
      return writtenAt(w, uses)
        .filter((at) => ownFuncs.includes(at.in))
        .map((at) => ({ fn: at.in, w: at, reader }));
    }),
  );
  const observed = new Set(
    lost
      .filter(({ w }) =>
        isReadBack(w, declaredHere.get(moduleVarSourceName(perInvocation.get(w.variable)!))!),
      )
      .map(({ w }) => siteOf(w)),
  );
  const seen = new Set<string>();
  for (const { fn, w, reader } of lost) {
    if (observed.has(siteOf(w))) continue;
    const decl = perInvocation.get(w.variable)!;
    const field = statics.get(decl.name);
    const written = field ?? moduleVarSourceName(decl);
    const diagnostic = diagnosticAtSpan(
      sourceFile,
      withoutSemicolon(sourceFile, w.span),
      nodes.get(fn.name),
      lostWriteMessage(
        written,
        writerName(w, nodes.get(fn.name), sourceFile),
        authorNameOf(nodes.get(reader.entry.name)) ?? reader.entry.name,
        field === undefined ? 'let' : 'static',
        hostDeclaration(written, decl.type, structs, sourceFile, nodes.get(fn.name) ?? sourceFile),
      ),
      TS_CODES.MODULE_VAR_WRITE_LOST,
      'warning',
    );
    const key = `${diagnostic.fileName}:${String(diagnostic.start)}:${String(diagnostic.length)}:${w.variable}`;
    if (seen.has(key)) continue;
    seen.add(key);
    diagnostics.push(diagnostic);
  }
}
