import type { Declaration, Node, SourceFile } from 'typescript/ast';
import { isIdentifier, isVariableStatement } from 'typescript/ast/is';
import type { FuncDecl, ModuleVarDecl } from '../../core/ir/nodes.js';
import type { SourceSpan } from '../../core/ir/span.js';
import { emittedMemberName } from './class-names/member-names.js';
import { staticFieldDeclarations } from './class-names/static-fields.js';
import { TS_CODES } from './codes.js';
import { diagnosticAtSpan } from './diagnostic.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { moduleVarSourceName } from './module-var-names.js';
import { authorNameOf, innermostAt } from './lost-writes/author-name.js';
import { hostDeclarations, type Structs } from './lost-writes/host-declaration.js';
import { declarationKey, referencesOfUnlowered } from './lost-writes/unlowered.js';
import {
  callObservesWrite,
  callersIn,
  ignoresObject,
  readersOf,
  reaching,
  reachedFrom,
  readsReached,
  usesOf,
  writtenAt,
  type Write,
} from './lost-writes/uses.js';
import { staticConstName } from './static-const-name.js';
import { isOwn } from './lost-writes/taken-names.js';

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
  emitted: readonly { readonly name: string }[],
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
  const declaredFuncs = ownFuncs.flatMap((fn) => {
    const node = declarationKey(nodes.get(fn.name));
    return node === undefined ? [] : [{ fn, node }];
  });
  const pending = referencesOfUnlowered(
    sourceFile,
    sourceFile.statements.filter(isOwn),
    new Set(funcs.map((f) => declarationKey(nodes.get(f.name)))),
    (called, index) => {
      const copies = declaredFuncs.filter(({ node }) => node === called);
      return copies.length > 0 && copies.every(({ fn }) => ignoresObject(fn, index, uses));
    },
  );
  const callers = callersIn(uses);
  const isReadBack = (w: Write, declaration: Declaration): boolean => {
    if (callObservesWrite(w, uses)) return true;
    const toWrite = reaching([w.in], callers);
    const toRead = reaching(readersOf(uses, w.variable, w.step), callers, w.step);
    const reachesWrite = (f: FuncDecl): boolean => toWrite.has(f);
    const reachesRead = (f: FuncDecl): boolean => toRead.has(f);
    if (ownFuncs.some((f) => reachesWrite(f) && reachesRead(f))) return true;
    return pending.some(({ used, read }) => {
      const called = declaredFuncs.filter(({ node }) => used.has(node)).map(({ fn }) => fn);
      return called.some(reachesWrite) && (read.has(declaration) || called.some(reachesRead));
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
  const bindingFor = hostDeclarations(
    sourceFile,
    structs,
    [...emitted, ...funcs, ...vars, ...structs.values()].map((d) => d.name),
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
        bindingFor({
          variable: w.variable,
          written,
          type: decl.type,
          declaration: declaredHere.get(moduleVarSourceName(decl))!,
        }),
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
