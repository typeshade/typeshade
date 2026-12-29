// Implements: Rule 6.3, Rule 7.4 (docs/language-design.md; traced in reqs/).

import { SyntaxKind } from 'typescript/ast';
import type { SourceFile, Statement } from 'typescript/ast';
import { isClassDeclaration, isEnumDeclaration, isIdentifier } from 'typescript/ast/is';
import { isStageCall } from './stage-call.js';
import type { ConstDecl, Expr } from '../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { setModuleClasses } from './context/class-tables.js';
import type { CollectedStruct } from './struct-model.js';
import { refuseModuleName, refusedDeclarationsOf } from './context.js';
import { type DeclaredSymbolSink } from './symbols.js';
import { createLoweringScope } from './lower/dispatch.js';
import { eachNamespaceStatement, namespaceMemberName } from './namespaces.js';
import { isOverrideType } from './overrides.js';
import { moduleVarSpace } from './module-vars.js';
import { TS_CODES } from './codes.js';
import { makeDiagnostic } from './diagnostic.js';
import { isFunctionConstant } from './function-constants/reference.js';
import { isMixinApplication } from './mixins.js';
import { mathDeclarationOf } from './math-binding.js';
import { writtenStaticFields } from './class-names.js';
import { emittedMemberName, writtenMemberName } from './class-names/member-names.js';
import { holdsFunction } from './class-names/method-shape.js';
import { staticFieldsOf } from './class-names/own-static-fields.js';
import { emittedClassName, shadowedStaticFields } from './class-names/static-fields.js';
import { isTopLevelConst } from './module-names.js';
import { constantNameOf, showWrittenConstants } from './joined-names/constants.js';
import { collectEnum } from './module-const/enum-consts.js';
import { lowerOne } from './module-const/lower-one.js';
import { readsRefusedList, refuseShortList } from './module-const/pattern-const.js';
import { boundNames } from './patterns/bound-names.js';

export function collectModuleConsts(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  symbols?: DeclaredSymbolSink,
  structs: readonly CollectedStruct[] = [],
): ConstDecl[] {
  const scope = createLoweringScope(undefined, symbols, 'constant');
  setModuleClasses(scope, structs);
  const out: ConstDecl[] = [];
  const valueExprs = new Map<string, Expr>();
  const refusedLists = new Set<string>();
  const sites: { stmt: Statement; prefix: string }[] = [];
  eachNamespaceStatement(sourceFile.statements, sourceFile, [], (stmt, prefix) => {
    sites.push({ stmt, prefix });
  });
  for (const { stmt, prefix } of sites) {
    scope.setSite(stmt);
    if (isClassDeclaration(stmt) && stmt.name) {
      const written = writtenStaticFields(sourceFile);
      const shadowed = shadowedStaticFields(stmt);
      for (const member of staticFieldsOf(stmt)) {
        if (holdsFunction(member) || isFunctionConstant(member)) continue;
        if (shadowed.has(member)) continue;
        const name = writtenMemberName(member.name);
        if (name === undefined) continue;
        if (written.has(`${stmt.name.text}.${name}`)) continue;
        if (!member.initializer) {
          diagnostics.push(
            makeDiagnostic(
              sourceFile,
              member,
              `Static field "${stmt.name.text}.${name}" needs an initializer: it ` +
                `is a module constant, and a constant has a value.`,
              TS_CODES.TOP_LEVEL,
            ),
          );
          continue;
        }
        const previousClass = scope.staticClass();
        scope.setStaticClass(emittedClassName(stmt));
        let c: ConstDecl | undefined;
        try {
          c = lowerOne(
            member,
            sourceFile,
            scope,
            diagnostics,
            valueExprs,
            constantNameOf(stmt, emittedMemberName(name)),
          );
        } finally {
          scope.setStaticClass(previousClass);
        }
        if (!c) continue;
        out.push(c);
        if (c.valueExpr) valueExprs.set(c.name, c.valueExpr);
      }
      continue;
    }
    if (isEnumDeclaration(stmt)) {
      collectEnum(stmt, sourceFile, scope, diagnostics, out);
      continue;
    }
    if (!isTopLevelConst(stmt)) continue;
    if (stmt.modifiers?.some((m) => m.kind === SyntaxKind.DeclareKeyword)) continue;
    for (const decl of stmt.declarationList.declarations) {
      if (isOverrideType(decl.type)) continue;
      const overMath = mathDeclarationOf(decl, sourceFile);
      if (overMath !== undefined) {
        const exported = stmt.modifiers?.some((m) => m.kind === SyntaxKind.ExportKeyword);
        if (exported && overMath.refusals.length === 0) {
          diagnostics.push(
            makeDiagnostic(
              sourceFile,
              decl,
              `"${overMath.names.join('", "')}" binds a Math member, which a module does not ` +
                `export. Write the const in each module that calls it.`,
              TS_CODES.TOP_LEVEL,
            ),
          );
        } else {
          diagnostics.push(...overMath.refusals);
        }
        if (exported || overMath.refusals.length > 0) {
          for (const bound of overMath.names) {
            refusedDeclarationsOf(scope.calleeTable()).add(bound);
            refuseModuleName(sourceFile, bound);
          }
        }
        continue;
      }
      if (moduleVarSpace(decl.type) !== undefined) continue;
      if (isIdentifier(decl.name) && isFunctionConstant(decl)) continue;
      if (decl.initializer !== undefined && isStageCall(decl.initializer)) continue;
      if (isMixinApplication(decl)) continue;
      if (readsRefusedList(decl, refusedLists)) {
        for (const bound of boundNames(decl.name)) refuseModuleName(sourceFile, bound);
        continue;
      }
      const c = lowerOne(
        decl,
        sourceFile,
        scope,
        diagnostics,
        valueExprs,
        prefix === '' || !isIdentifier(decl.name)
          ? undefined
          : namespaceMemberName(prefix, decl.name.text),
      );
      if (!c) continue;
      if (refuseShortList(decl, c, sourceFile, diagnostics)) {
        refusedLists.add(c.name);
        continue;
      }
      out.push(c);
      if (c.valueExpr) valueExprs.set(c.name, c.valueExpr);
    }
  }
  return showWrittenConstants(sourceFile, diagnostics, out);
}
