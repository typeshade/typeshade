// Implements: Rule 6.3, Rule 7.4 (docs/language-design.md; traced in reqs/).

import { exportedConstant } from './abstract-const.js';
import { abstractConstFor, hasNoWrittenType, noteIntegerRead } from './abstract-const.js';
import { logicalTypeKey as typeKey } from './optional.js';
import { SyntaxKind } from 'typescript/ast';
import type {
  CallExpression,
  Identifier,
  NewExpression,
  PropertyDeclaration,
  SourceFile,
  Statement,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isClassDeclaration,
  isClassLikeDeclaration,
  isEnumDeclaration,
  isIdentifier,
  isNewExpression,
  isPrivateIdentifier,
  isPropertyDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { isValueExprType } from './module-const/value-expr-type.js';
import { isStageCall } from './stage-call.js';
import type { ConstDecl, Expr, StructDecl } from '../../core/ir/nodes.js';
import { f64T, type ShaderType } from '../../core/ir/types.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import {
  LoweringScope,
  authorTypeText,
  refuseModuleName,
  refusedDeclarationsOf,
  sameFile,
  writtenText,
} from './context.js';
import { captureExpressionRecords, type DeclaredSymbolSink } from './symbols.js';
import { captureValueTypes } from './lower/optional-values/value-types.js';
import { mapTsTypeToShaderType } from './type-map.js';
import { refuseOptionalAt } from './optional.js';
import { foldConstValue } from './loop-bound/fold-const.js';
import { moduleNumber } from './loop-bound/module-number.js';
import { foldF64ModuleConst } from './module-const-f64.js';
import {
  kindlessOrigin,
  markKindlessModuleConst,
  pendingKindlessRefusal,
  retargetIntLitCtx,
} from './lit-coerce.js';
import { lowerUntypedList, untypedListOf } from './lower/expression-array/untyped-list.js';
import { containsCall } from './expression-calls.js';
import { listBinding } from './lower/expression-array/list-values.js';
import { writtenTypeOf } from './lower/written-type.js';
import { createLoweringScope } from './lower/dispatch.js';
import { lowerArrayLiteral, refuseListSpread } from './lower/expression-array.js';
import { eachNamespaceStatement, namespaceMemberName } from './namespaces.js';
import { isResourceCall } from './bindings.js';
import { isOverrideType } from './overrides.js';
import { moduleVarSpace } from './module-vars.js';
import { TS_CODES } from './codes.js';
import { makeDiagnostic } from './diagnostic.js';
import { isFunctionConstant } from './function-constants/reference.js';
import { declarationOf, importsName } from './lower/closures.js';
import { isMixinApplication } from './mixins.js';
import { mathDeclarationOf } from './math-binding.js';
import { writtenStaticFields } from './class-names.js';
import { emittedMemberName, writtenMemberName } from './class-names/member-names.js';
import { holdsFunction } from './class-names/method-shape.js';
import { isStaticMember } from './class-names/member-modifiers.js';
import { emittedClassName, shadowedStaticFields } from './class-names/static-fields.js';
import {
  declaredCallIn,
  writtenModuleName,
  isFoldableValueExpr,
  isTopLevelConst,
} from './module-names.js';
import { staticConstName } from './static-const-name.js';
import { collectEnum } from './module-const/enum-consts.js';
import { recordModuleConstant } from './abstract-const/module-constants.js';
import { untypedIntegerConst } from './untyped-integer.js';

const constantShown = (
  decl: VariableDeclaration | PropertyDeclaration,
  sourceFile: SourceFile,
): string =>
  `${isPropertyDeclaration(decl) ? 'Static field' : 'Module const'} ` +
  `"${writtenModuleName(decl, sourceFile)}"`;

function declaredCallMessage(
  decl: VariableDeclaration | PropertyDeclaration,
  call: CallExpression | NewExpression,
  sourceFile: SourceFile,
): string {
  const root = call.expression;
  const declared = isIdentifier(root) ? declarationOf(root) : undefined;
  const imported =
    isIdentifier(root) &&
    (declared === undefined ? importsName(sourceFile, root.text) : !sameFile(declared, decl));
  const what = `${isNewExpression(call) ? 'builds a class' : 'calls a function'} this file ${
    imported ? 'imports' : 'declares'
  }`;
  const text = writtenText(call);
  const kind = isPropertyDeclaration(decl)
    ? 'A static field no code writes is a module constant, folded'
    : 'A module constant is folded';
  return (
    `${constantShown(decl, sourceFile)} must be constant, and "${text}" ${what}. ${kind} ` +
    `before any function exists, so build the value inside the function that reads it.`
  );
}

export function collectModuleConsts(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  symbols?: DeclaredSymbolSink,
  structs: readonly StructDecl[] = [],
): ConstDecl[] {
  const scope = createLoweringScope(undefined, symbols, 'constant');
  scope.setStructs(structs);
  const out: ConstDecl[] = [];
  const valueExprs = new Map<string, Expr>();
  const sites: { stmt: Statement; prefix: string }[] = [];
  eachNamespaceStatement(sourceFile.statements, sourceFile, [], (stmt, prefix) => {
    sites.push({ stmt, prefix });
  });
  for (const { stmt, prefix } of sites) {
    scope.setSite(stmt);
    if (isClassDeclaration(stmt) && stmt.name) {
      const written = writtenStaticFields(sourceFile);
      const shadowed = shadowedStaticFields(stmt);
      for (const member of stmt.members) {
        if (!isPropertyDeclaration(member) || !isStaticMember(member)) continue;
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
            staticConstName(stmt.name.text, emittedMemberName(name)),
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
      if (isFunctionConstant(decl)) continue;
      if (decl.initializer !== undefined && isStageCall(decl.initializer)) continue;
      if (isMixinApplication(decl)) continue;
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
      out.push(c);
      if (c.valueExpr) valueExprs.set(c.name, c.valueExpr);
    }
  }
  return out;
}

function valueExprConst(
  name: string,
  decl: ConstSite,
  init: Expr,
  annotated: ShaderType | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  valueExprs: ReadonlyMap<string, Expr>,
): ConstDecl | undefined {
  const type = annotated ?? init.type;
  if (annotated && typeKey(annotated) !== typeKey(init.type)) {
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        decl,
        `Module const "${name}" is declared ${authorTypeText(annotated)} but its value is ${authorTypeText(init.type)}.`,
        TS_CODES.TYPE_MISMATCH,
      ),
    );
    return undefined;
  }
  if (!isFoldableValueExpr(init, scope, valueExprs)) {
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        decl,
        `${constantShown(decl, sourceFile)} must be constant: a literal, a whole earlier module ` +
          `const, a constructor over those, or arithmetic over those. ` +
          `It may call a math builtin over those, but not a declared function or a derivative, ` +
          `and it cannot read a resource or take a component, field or element.`,
        TS_CODES.TYPE_MISMATCH,
      ),
    );
    refusedDeclarationsOf(scope.calleeTable()).add(name);
    refuseModuleName(sourceFile, name);
    return undefined;
  }
  if (!isValueExprType(type)) {
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        decl,
        `Module const "${name}" must be a foldable scalar (literal or const expression), ` +
          `or a whole vector or array built from them; ${authorTypeText(type)} is neither.`,
        TS_CODES.TYPE_MISMATCH,
      ),
    );
    return undefined;
  }
  scope.define({
    kind: 'module',
    name,
    type,
    mutable: false,
    valueExpr: init,
    ...listBinding(init),
  });
  scope.recordDeclaration(sourceFile, decl.name, { name, kind: 'const', type });
  return { name, type, wgslValue: 0, cpuValue: type.kind === 'scalar' ? NaN : 0, valueExpr: init };
}

type ConstSite = VariableDeclaration | PropertyDeclaration;

export function lowerOne(
  decl: ConstSite,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  valueExprs: ReadonlyMap<string, Expr>,
  irName?: string,
): ConstDecl | undefined {
  if (!isIdentifier(decl.name) && !(isPrivateIdentifier(decl.name) && irName !== undefined)) {
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        decl.name,
        'Module const must be a simple name.',
        TS_CODES.TOP_LEVEL,
      ),
    );
    return undefined;
  }
  const name = irName ?? (decl.name as Identifier).text;
  if (scope.hasInCurrent(name)) {
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        decl.name,
        `Duplicate module const "${name}".`,
        TS_CODES.DUPLICATE_SYMBOL,
      ),
    );
    return undefined;
  }
  if (decl.initializer && isResourceCall(decl.initializer)) return undefined;
  if (!decl.initializer) {
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        decl,
        `Module const "${name}" needs an initializer.`,
        TS_CODES.TOP_LEVEL,
      ),
    );
    return undefined;
  }
  const declaredCall = declaredCallIn(decl.initializer, sourceFile);
  if (declaredCall !== undefined) {
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        decl,
        declaredCallMessage(decl, declaredCall, sourceFile),
        TS_CODES.TYPE_MISMATCH,
      ),
    );
    refusedDeclarationsOf(scope.calleeTable()).add(name);
    refuseModuleName(sourceFile, name);
    return undefined;
  }
  const mapped = diagnostics.length;
  const writtenType = writtenTypeOf(decl, sourceFile);
  const annotated = writtenType
    ? mapTsTypeToShaderType(writtenType, sourceFile, diagnostics)
    : undefined;
  if (
    refuseOptionalAt(
      annotated,
      writtenType ?? decl,
      'a module constant',
      sourceFile,
      diagnostics,
      authorTypeText,
      (n) => scope.structByName(n),
    )
  ) {
    refusedDeclarationsOf(scope.calleeTable()).add(name);
    refuseModuleName(sourceFile, name);
    return undefined;
  }
  if (writtenType !== undefined && annotated === undefined) {
    if (diagnostics.length > mapped) {
      refusedDeclarationsOf(scope.calleeTable()).add(name);
      refuseModuleName(sourceFile, name);
    }
    return undefined;
  }
  let init: Expr | undefined;
  const list = untypedListOf(decl.initializer, annotated === undefined);
  if (list !== undefined) {
    if (refuseListSpread(list, sourceFile, scope, diagnostics)) return undefined;
    const declared = { said: `Module const "${name}"`, head: `const ${name}`, at: decl };
    init = annotated
      ? lowerArrayLiteral(list, annotated, sourceFile, scope, diagnostics)
      : lowerUntypedList(list, declared, { sourceFile, scope, diagnostics });
  } else {
    const initializer = decl.initializer;
    const lower = (into = diagnostics): Expr | undefined =>
      scope.lower.expression(initializer, sourceFile, scope, into, annotated);
    if (annotated !== undefined) {
      init = annotated.kind === 'f64' ? scope.withF64ConstPrecision(() => lower()) : lower();
    } else {
      const trial = (typed: boolean) => {
        const messages: TsCompilerDiagnostic[] = [];
        const records = captureExpressionRecords(sourceFile, () =>
          captureValueTypes(() =>
            typed ? scope.withF64ConstPrecision(() => lower(messages)) : lower(messages),
          ),
        );
        return {
          value: records.value.value,
          commit: () => {
            records.commit();
            records.value.commit();
            diagnostics.push(...messages);
          },
          messages,
        };
      };
      const ordinary = trial(false);
      if (ordinary.value?.type.kind === 'f64') {
        init = scope.withF64ConstPrecision(() => lower());
      } else if (ordinary.value === undefined && ordinary.messages.length > 0) {
        const typed = trial(true);
        const selected = typed.value?.type.kind === 'f64' ? typed : ordinary;
        selected.commit();
        init = selected.value;
      } else {
        ordinary.commit();
        init = ordinary.value;
      }
    }
  }
  if (!init) {
    if (diagnostics.some((d) => d.category === 'error')) {
      refusedDeclarationsOf(scope.calleeTable()).add(name);
      refuseModuleName(sourceFile, name);
    }
    return undefined;
  }
  if (annotated?.kind === 'array') init = retargetIntLitCtx(init, decl.initializer, annotated);
  const exportedQuotient =
    pendingKindlessRefusal(init) === 'quotient' &&
    annotated === undefined &&
    typeKey(init.type) === 'f32' &&
    isVariableDeclaration(decl) &&
    exportedConstant(decl);
  if (pendingKindlessRefusal(init) !== undefined && !exportedQuotient) {
    refusedDeclarationsOf(scope.calleeTable()).add(name);
    refuseModuleName(sourceFile, name);
    return undefined;
  }
  if (
    annotated === undefined &&
    kindlessOrigin(init, (n) => scope.resolveIr(n), sourceFile) === 'kindless'
  ) {
    markKindlessModuleConst(sourceFile, name);
  }
  if ((annotated ?? init.type).kind === 'f64') {
    const refuse = (message: string): undefined => {
      diagnostics.push(makeDiagnostic(sourceFile, decl, message, TS_CODES.TYPE_MISMATCH));
      refusedDeclarationsOf(scope.calleeTable()).add(name);
      refuseModuleName(sourceFile, name);
      return undefined;
    };
    if (
      init.type.kind !== 'f64' &&
      (containsCall(init) || (init.type.kind === 'scalar' && init.type.scalar !== 'f32'))
    ) {
      const conversion =
        init.type.kind === 'scalar' && (init.type.scalar === 'i32' || init.type.scalar === 'u32')
          ? 'f64(f32(...))'
          : 'f64(...)';
      return refuse(
        `Module const "${name}" is f64, but its initializer is ${authorTypeText(init.type)}. ` +
          (init.type.kind === 'scalar' && init.type.scalar !== 'bool'
            ? `Cast it, e.g. ${conversion}, or change the annotation.`
            : `Change the annotation to ${authorTypeText(init.type)}.`),
      );
    }
    init = retargetIntLitCtx(init, decl.initializer, f64T);
    const value = foldF64ModuleConst(init, scope);
    if (value === undefined) {
      return refuse(
        `Module const "${name}" must be constant: a scalar literal, a whole earlier module ` +
          `const, or supported scalar arithmetic and math builtins over those with a non-zero ` +
          `divisor. It cannot call a declared function or read a resource, component, field or element.`,
      );
    }
    // Why: these are splitF64's two words; the front end stays independent of the helper library, which builds GPU functions at import time.
    const hi = Math.fround(value);
    const lo = Math.fround(value - hi);
    if (!Number.isFinite(value) || !Number.isFinite(hi) || !Number.isFinite(lo)) {
      return refuse(
        `Module const "${name}" is f64, but its value cannot be represented by two finite f32 words. ` +
          `Use a finite value within the emulated double's f32 range.`,
      );
    }
    scope.define({ kind: 'module', name, type: f64T, mutable: false, constValue: value });
    scope.recordDeclaration(sourceFile, decl.name, { name, kind: 'const', type: f64T });
    return { name, type: f64T, wgslValue: value, cpuValue: value };
  }
  if (annotated !== undefined && (typeKey(annotated) === 'i32' || typeKey(annotated) === 'u32')) {
    noteIntegerRead(decl.initializer, typeKey(annotated) === 'u32' ? 'u32' : 'i32');
  }
  const folded = foldConstValue(init, scope, typeKey(annotated ?? init.type) === 'f32');
  if (typeof folded !== 'number' && typeof folded !== 'boolean') {
    return valueExprConst(name, decl, init, annotated, sourceFile, scope, diagnostics, valueExprs);
  }
  const type = annotated ?? init.type;
  const k = typeKey(type);
  const called = containsCall(init);
  if (called && annotated && typeKey(init.type) !== k) {
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        decl,
        `Module const "${name}" is ${authorTypeText(type)}, but its initializer is ` +
          `${authorTypeText(init.type)}. ` +
          ((type.kind === 'scalar' && type.scalar !== 'bool') ||
          (type.kind === 'vec' &&
            typeKey(init.type) === type.elem &&
            isFoldableValueExpr(init, scope, valueExprs))
            ? `Cast it, e.g. ${authorTypeText(type)}(...), or change the annotation.`
            : `Change the annotation to ${authorTypeText(init.type)}.`),
        TS_CODES.TYPE_MISMATCH,
      ),
    );
    return undefined;
  }
  if (k !== 'f32' && k !== 'i32' && k !== 'u32' && k !== 'bool') {
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        decl,
        `Module const "${name}" must be f32, i32, u32, or bool for now.`,
        TS_CODES.TYPE_MISMATCH,
      ),
    );
    return undefined;
  }
  const numeric = typeof folded === 'boolean' ? (folded ? 1 : 0) : folded;
  if (k === 'i32' || k === 'u32') {
    const [lo, hi] = k === 'i32' ? [-2147483648, 2147483647] : [0, 4294967295];
    if (!Number.isInteger(numeric)) {
      diagnostics.push(
        makeDiagnostic(
          sourceFile,
          decl,
          `Module const "${name}" is ${k}, but ${numeric} is not an integer.`,
          TS_CODES.TYPE_MISMATCH,
        ),
      );
      return undefined;
    }
    if (numeric < lo || numeric > hi) {
      diagnostics.push(
        makeDiagnostic(
          sourceFile,
          decl,
          `Module const "${name}" is ${k}, but ${numeric} is outside [${lo}, ${hi}].`,
          TS_CODES.TYPE_MISMATCH,
        ),
      );
      return undefined;
    }
  }
  if (k === 'bool' && numeric !== 0 && numeric !== 1) {
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        decl,
        `Module const "${name}" is bool, but ${numeric} is neither true nor false. Write true, false, 1 or 0.`,
        TS_CODES.TYPE_MISMATCH,
      ),
    );
    return undefined;
  }
  const value = k === 'f32' ? numeric : k === 'bool' ? numeric : Math.trunc(numeric);
  const abstract =
    hasNoWrittenType(decl, sourceFile) && k === 'f32'
      ? abstractConstFor(
          isPropertyDeclaration(decl) && isClassLikeDeclaration(decl.parent) && decl.parent.name
            ? `${decl.parent.name.text}.${decl.name.getText(sourceFile).replace(/^#/, '')}`
            : decl.name.getText(sourceFile),
          decl.name,
          decl.initializer,
          isPropertyDeclaration(decl) ? 'static' : 'const',
        )
      : undefined;
  const constant = recordModuleConstant(sourceFile, name, {
    oneNumber: moduleNumber(init, type, called ? undefined : value, scope),
    ...(abstract !== undefined ? { abstract } : {}),
    ...(hasNoWrittenType(decl, sourceFile)
      ? untypedIntegerConst(type, init, decl.initializer)
      : {}),
  });
  scope.define({
    kind: 'module',
    name,
    type,
    mutable: false,
    constValue: typeof folded === 'boolean' ? folded : value,
    ...constant,
  });
  scope.recordDeclaration(sourceFile, decl.name, { name, kind: 'const', type });
  const emitted = called ? { valueExpr: init } : {};
  return { name, type, wgslValue: value, cpuValue: value, ...emitted };
}
