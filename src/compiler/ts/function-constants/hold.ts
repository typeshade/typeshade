// Implements: Rule 6.3, Rule 8.13, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { forgetRefusedModuleName } from '../context/refused-module-names.js';
import type { ClassDeclaration, SourceFile, Statement } from 'typescript/ast';
import { SyntaxKind } from 'typescript/ast';
import { isClassDeclaration, isIdentifier, isPropertyDeclaration } from 'typescript/ast/is';
import type {
  BindingDecl,
  Expr,
  FuncDecl,
  ModuleVarDecl,
  OverrideDecl,
} from '../../../core/ir/nodes.js';
import { voidT } from '../../../core/ir/types.js';
import { emittedMemberName, writtenMemberName } from '../class-names/member-names.js';
import { holdsFunction } from '../class-names/method-shape.js';
import { staticFieldsOf } from '../class-names/own-static-fields.js';
import { emittedClassName, shadowedStaticFields } from '../class-names/static-fields.js';
import { writtenStaticFields } from '../class-names.js';
import { fileFunctionsOf, refusedDeclarationsOf, type LoweringScope } from '../context.js';
import { nameTheGeneric } from '../context/generic-names.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { unknownIdentifierSentence } from '../unknown-sentences.js';
import { methodFnName } from '../joined-names.js';
import { functionScope } from '../lower/function/function-scope.js';
import type { ScopedConst } from '../lower/function-signature/workgroup.js';
import { localFunctionOf } from '../lower/local-functions/model.js';
import { lowerOne } from '../module-const/lower-one.js';
import { isTopLevelConst } from '../module-names.js';
import { eachNamespaceStatement, namespaceMemberName } from '../namespaces.js';
import { fileRunTable, nodeRunSet, nodeRunTable } from '../source-file/run-state.js';
import { constantNameOf } from '../joined-names/constants.js';
import type { CollectedStruct } from '../struct-model.js';
import type { DeclaredSymbolSink } from '../symbols.js';
import { aliasTarget } from './alias.js';
import {
  contractType,
  functionReference,
  isFunctionData,
  laterReadOf,
  needsMadeFunction,
  type ConstantSite,
  type FunctionReference,
} from './reference.js';
import { shareInheritedArrows } from './inherited-arrows.js';
import { isReadIn, sharedConstantSentence } from './shared-name.js';
import { noteHolder } from './static-holders.js';

const refusedHere = fileRunTable<Set<string>>();
const placed = nodeRunSet<ConstantSite>();
const heldBack = nodeRunTable<ConstantSite, TsCompilerDiagnostic[]>();

export type ModuleTables = readonly [
  Map<string, FuncDecl>,
  readonly ScopedConst[],
  readonly BindingDecl[],
  readonly CollectedStruct[],
  DeclaredSymbolSink | undefined,
  readonly OverrideDecl[],
  readonly ModuleVarDecl[],
];

interface Site {
  readonly decl: ConstantSite;
  readonly at: Statement;
  readonly aliasName: string;
  readonly constName: string | undefined;
  readonly cls?: ClassDeclaration;
}

function sitesOf(sourceFile: SourceFile): Site[] {
  const out: Site[] = [];
  eachNamespaceStatement(sourceFile.statements, sourceFile, [], (stmt, prefix) => {
    if (isClassDeclaration(stmt) && stmt.name !== undefined) {
      const written = writtenStaticFields(sourceFile);
      const shadowed = shadowedStaticFields(stmt);
      for (const member of staticFieldsOf(stmt)) {
        if (holdsFunction(member) || shadowed.has(member)) continue;
        const name = writtenMemberName(member.name);
        if (name === undefined || written.has(`${stmt.name.text}.${name}`)) continue;
        out.push({
          decl: member,
          at: stmt,
          aliasName: methodFnName(sourceFile, emittedClassName(stmt)!, emittedMemberName(name)),
          constName: constantNameOf(stmt, emittedMemberName(name)),
          cls: stmt,
        });
      }
      return;
    }
    if (!isTopLevelConst(stmt)) return;
    if (stmt.modifiers?.some((m) => m.kind === SyntaxKind.DeclareKeyword)) return;
    for (const decl of stmt.declarationList.declarations) {
      if (!isIdentifier(decl.name) || localFunctionOf(decl) !== undefined) continue;
      const qualified = prefix === '' ? undefined : namespaceMemberName(prefix, decl.name.text);
      out.push({
        decl,
        at: stmt,
        aliasName: qualified ?? decl.name.text,
        constName: qualified,
      });
    }
  });
  return out;
}

function readyNow(
  reference: FunctionReference,
  scope: LoweringScope,
  sourceFile: SourceFile,
): boolean {
  if (reference.generic) return false;
  const target = scope.calleeTable().get(reference.emitted);
  return target !== undefined && scope.calleeReady(target, reference.at, sourceFile, []);
}

const hasNoFunction = ({ emitted }: FunctionReference, callees: Map<string, FuncDecl>): boolean =>
  !callees.has(emitted) && !refusedDeclarationsOf(callees).has(emitted);

function namesOneFunction(
  { aliasName, decl }: Site,
  { emitted }: FunctionReference,
  callees: Map<string, FuncDecl>,
): boolean {
  const target = callees.get(emitted);
  if (target !== undefined && target === callees.get(aliasName)) return true;
  const { generics, genericAliases } = fileFunctionsOf(callees);
  if (contractType(decl) !== undefined) return false;
  if (callees.has(aliasName) || !generics.has(aliasName)) return false;
  const targetOf = (name: string): string => genericAliases.get(name) ?? name;
  return targetOf(aliasName) === targetOf(emitted);
}

export function holdFunctionConstants(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  tables: ModuleTables,
  phase: 'ready' | 'all',
): FuncDecl[] {
  const [callees, consts, bindings, structs, symbols, overrides, vars] = tables;
  const added: FuncDecl[] = [];
  const values = new Map<string, Expr>(
    consts.flatMap((c) => (c.valueExpr ? [[c.name, c.valueExpr] as const] : [])),
  );
  const scopeAt = (site: Site, name: string): LoweringScope => {
    const owner: FuncDecl = { name, params: [], ret: voidT, body: [] };
    const scope = functionScope(
      owner,
      callees,
      consts,
      bindings,
      structs,
      symbols,
      overrides,
      vars,
      sourceFile,
      site.at,
    );
    scope.setOwner(owner);
    if (site.cls !== undefined) scope.setStaticClass(emittedClassName(site.cls));
    return scope;
  };
  shareInheritedArrows(sourceFile, callees, structs);
  const refusals = refusedHere.get(sourceFile) ?? new Set<string>();
  refusedHere.set(sourceFile, refusals);
  const forget = (name: string): void => {
    refusedDeclarationsOf(callees).delete(name);
    forgetRefusedModuleName(sourceFile, name);
  };
  if (phase === 'ready') {
    refusals.forEach(forget);
    refusals.clear();
  }
  const file = fileFunctionsOf(callees);
  const note = ({ decl, aliasName, cls }: Site): void => {
    const field = isPropertyDeclaration(decl) ? decl : undefined;
    noteHolder(sourceFile, aliasName, {
      owner: cls && emittedClassName(cls),
      field,
    });
    placed.add(decl);
  };
  const holdsOneFunction = (site: Site, reference: FunctionReference): boolean => {
    if (namesOneFunction(site, reference, callees)) return true;
    if (!reference.generic || contractType(site.decl) === undefined) return false;
    const alias = { decl: site.decl, emitted: site.aliasName, reference };
    const held = aliasTarget(alias, scopeAt(site, site.aliasName), sourceFile, []);
    return held !== undefined && held.target === callees.get(site.aliasName);
  };
  const reportShared = (site: Site): void => {
    const { decl, aliasName, cls } = site;
    const reference = functionReference(decl);
    if (reference === undefined && !isFunctionData(decl)) return;
    if (!isReadIn(sourceFile, decl)) return;
    if (reference !== undefined && holdsOneFunction(site, reference)) return note(site);
    const sentence = sharedConstantSentence(aliasName, decl, cls ?? decl.parent, sourceFile);
    diagnostics.push(makeDiagnostic(sourceFile, decl.name, sentence, TS_CODES.DUPLICATE_SYMBOL));
    refusals.add(aliasName);
    refusedDeclarationsOf(callees).add(aliasName);
  };
  const isTaken = (name: string): boolean =>
    callees.has(name) || file.generics.has(name) || consts.some((c) => c.name === name);
  let waiting = false;
  for (const site of sitesOf(sourceFile)) {
    if (refusedDeclarationsOf(callees).has(site.aliasName)) continue;
    if (isTaken(site.aliasName)) {
      if (!placed.has(site.decl)) reportShared(site);
      continue;
    }
    const reference = functionReference(site.decl);
    if (
      reference !== undefined &&
      contractType(site.decl) === undefined &&
      (reference.generic || (phase === 'all' && hasNoFunction(reference, callees)))
    ) {
      nameTheGeneric(file, site.aliasName, reference.emitted);
      note(site);
      continue;
    }
    if (reference !== undefined) {
      if (phase === 'ready' && !readyNow(reference, scopeAt(site, site.aliasName), sourceFile)) {
        continue;
      }
      const held = aliasTarget(
        { decl: site.decl, emitted: site.aliasName, reference },
        scopeAt(site, site.aliasName),
        sourceFile,
        diagnostics,
      );
      if (held === undefined) {
        refusals.add(site.aliasName);
        continue;
      }
      callees.set(site.aliasName, held.target);
      if (held.added !== undefined) added.push(held.added);
      note(site);
      continue;
    }
    if (!isFunctionData(site.decl)) continue;
    waiting ||= phase === 'ready' && needsMadeFunction(site.decl);
    if (waiting) continue;
    const said: TsCompilerDiagnostic[] = [];
    const later = laterReadOf(site.decl.initializer!, site.decl);
    if (later !== undefined) {
      const sentence = unknownIdentifierSentence(later, `Unknown identifier "${later.text}".`);
      said.push(makeDiagnostic(sourceFile, later, sentence, TS_CODES.UNKNOWN_NAME));
    }
    const c = lowerOne(
      site.decl,
      sourceFile,
      scopeAt(site, site.aliasName),
      said,
      values,
      site.constName,
    );
    if (c === undefined && phase === 'ready') {
      forget(site.constName ?? site.aliasName);
      heldBack.set(site.decl, said);
      waiting = true;
      continue;
    }
    diagnostics.push(
      ...(said.length > 0 || c !== undefined ? said : (heldBack.get(site.decl) ?? [])),
    );
    if (c === undefined) {
      refusals.add(site.constName ?? site.aliasName);
      continue;
    }
    placed.add(site.decl);
    (consts as ScopedConst[]).push(c);
    if (c.valueExpr) values.set(c.name, c.valueExpr);
  }
  return added;
}
