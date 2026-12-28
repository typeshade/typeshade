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
import { isStaticMember } from '../class-names/member-modifiers.js';
import { emittedClassName, shadowedStaticFields } from '../class-names/static-fields.js';
import { writtenStaticFields } from '../class-names.js';
import { fileFunctionsOf, refusedDeclarationsOf, type LoweringScope } from '../context.js';
import { nameTheGeneric } from '../context/generic-names.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { unknownIdentifierSentence } from '../unknown-sentences.js';
import { methodFnName } from '../lower/class-methods/model.js';
import { functionScope } from '../lower/function/function-scope.js';
import type { ScopedConst } from '../lower/function-signature/workgroup.js';
import { localFunctionOf } from '../lower/local-functions/model.js';
import { lowerOne } from '../module-const/lower-one.js';
import { isTopLevelConst } from '../module-names.js';
import { eachNamespaceStatement, namespaceMemberName } from '../namespaces.js';
import { fileRunTable, nodeRunTable } from '../source-file/run-state.js';
import { staticConstName } from '../static-const-name.js';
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
import { noteHolder } from './static-holders.js';

const refusedHere = fileRunTable<Set<string>>();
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
      for (const member of stmt.members) {
        if (!isPropertyDeclaration(member) || !isStaticMember(member)) continue;
        if (holdsFunction(member) || shadowed.has(member)) continue;
        const name = writtenMemberName(member.name);
        if (name === undefined || written.has(`${stmt.name.text}.${name}`)) continue;
        out.push({
          decl: member,
          at: stmt,
          aliasName: methodFnName(emittedClassName(stmt)!, emittedMemberName(name)),
          constName: staticConstName(stmt.name.text, emittedMemberName(name)),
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
      out.push({ decl, at: stmt, aliasName: qualified ?? decl.name.text, constName: qualified });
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
  let waiting = false;
  for (const site of sitesOf(sourceFile)) {
    const field = isPropertyDeclaration(site.decl) ? site.decl : undefined;
    if (callees.has(site.aliasName) || consts.some((c) => c.name === site.aliasName)) continue;
    if (refusedDeclarationsOf(callees).has(site.aliasName)) continue;
    const reference = functionReference(site.decl);
    if (
      reference !== undefined &&
      contractType(site.decl) === undefined &&
      (reference.generic || (phase === 'all' && hasNoFunction(reference, callees)))
    ) {
      nameTheGeneric(fileFunctionsOf(callees), site.aliasName, reference.emitted);
      noteHolder(sourceFile, site.aliasName, field);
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
      noteHolder(sourceFile, site.aliasName, field);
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
    (consts as ScopedConst[]).push(c);
    if (c.valueExpr) values.set(c.name, c.valueExpr);
  }
  return added;
}
