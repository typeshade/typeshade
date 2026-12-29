// Implements: Rule 6.3, Rule 7.4 (docs/language-design.md; traced in reqs/).

import {
  abstractConstFor,
  abstractTreeOf,
  exportedConstant,
  hasNoWrittenType,
  noteIntegerRead,
} from '../abstract-const.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import type {
  Identifier,
  PropertyDeclaration,
  SourceFile,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isClassLikeDeclaration,
  isIdentifier,
  isPrivateIdentifier,
  isPropertyDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { valueExprConst } from './value-expr-const.js';
import { containsF64 } from '../../../core/passes/fp64-lower/usage.js';
import type { ConstDecl, Expr } from '../../../core/ir/nodes.js';
import { f64T } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import {
  LoweringScope,
  authorTypeText,
  refuseModuleName,
  refusedDeclarationsOf,
} from '../context.js';
import { captureExpressionRecords } from '../symbols.js';
import { captureValueTypes } from '../lower/optional-values/value-types.js';
import { mapTsTypeToShaderType } from '../type-map.js';
import { refuseOptionalAt } from '../optional.js';
import { foldConstValue } from '../loop-bound/fold-const.js';
import { fitsF32Range } from '../double-value.js';
import { moduleNumber } from '../loop-bound/module-number.js';
import { foldDoubles, foldF64ModuleConst } from '../module-const-f64.js';
import {
  kindlessOrigin,
  markKindlessModuleConst,
  pendingKindlessRefusal,
  retargetIntLitCtx,
} from '../lit-coerce.js';
import { lowerUntypedList, untypedListOf } from '../lower/expression-array/untyped-list.js';
import { containsCall } from '../expression-calls.js';
import { writtenTypeOf } from '../lower/written-type.js';
import { lowerArrayLiteral, refuseListSpread } from '../lower/expression-array.js';
import { isResourceCall } from '../bindings.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic } from '../diagnostic.js';
import { declaredCallIn, isFoldableValueExpr } from '../module-names.js';
import { recordModuleConstant } from '../abstract-const/module-constants.js';
import { untypedIntegerConst } from '../untyped-integer.js';
import { constantPart } from './constant-part.js';
import { refusePattern } from './pattern-const.js';
import { declaredCallMessage } from './declared-call.js';

type ConstSite = VariableDeclaration | PropertyDeclaration;

const writtenNumberOf = (decl: ConstSite, sourceFile: SourceFile) =>
  hasNoWrittenType(decl, sourceFile) && decl.initializer !== undefined
    ? abstractConstFor(
        isPropertyDeclaration(decl) && isClassLikeDeclaration(decl.parent) && decl.parent.name
          ? `${decl.parent.name.text}.${decl.name.getText(sourceFile).replace(/^#/, '')}`
          : decl.name.getText(sourceFile),
        decl.name,
        decl.initializer,
        isPropertyDeclaration(decl) ? 'static' : 'const',
      )
    : undefined;

export function lowerOne(
  decl: ConstSite,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  valueExprs: ReadonlyMap<string, Expr>,
  irName?: string,
): ConstDecl | undefined {
  if (!isIdentifier(decl.name) && !(isPrivateIdentifier(decl.name) && irName !== undefined)) {
    if (isVariableDeclaration(decl)) refusePattern(decl, sourceFile, scope, diagnostics);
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
      init = containsF64(annotated)
        ? scope.withF64ConstPrecision(annotated, () => lower())
        : lower();
    } else {
      const trial = (typed: boolean) => {
        const messages: TsCompilerDiagnostic[] = [];
        const records = captureExpressionRecords(sourceFile, () =>
          captureValueTypes(() =>
            typed ? scope.withF64ConstPrecision(f64T, () => lower(messages)) : lower(messages),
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
      if (ordinary.value !== undefined && containsF64(ordinary.value.type)) {
        init = scope.withF64ConstPrecision(ordinary.value.type, () => lower());
      } else if (ordinary.value === undefined && ordinary.messages.length > 0) {
        const typed = trial(true);
        const selected = typed.value && containsF64(typed.value.type) ? typed : ordinary;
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
  if (annotated === undefined || typeKey(annotated) === typeKey(init.type))
    init = constantPart(init, scope, valueExprs) ?? init;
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
    init = retargetIntLitCtx(init, decl.initializer, f64T);
    if (
      init.type.kind !== 'f64' &&
      (containsCall(init) || (init.type.kind === 'scalar' && init.type.scalar !== 'f32'))
    ) {
      return refuse(
        `Module const "${name}" is f64, but its initializer is ${authorTypeText(init.type)}. ` +
          (init.type.kind === 'scalar' && init.type.scalar !== 'bool'
            ? 'Cast it, e.g. f64(...), or change the annotation.'
            : `Change the annotation to ${authorTypeText(init.type)}.`),
      );
    }
    const value = foldF64ModuleConst(init, scope);
    if (value === undefined) {
      return refuse(
        `Module const "${name}" must be constant: a scalar literal, a whole earlier module ` +
          `const, or supported scalar arithmetic and math builtins over those with a non-zero ` +
          `divisor. It cannot call a declared function, read a resource, or take a component, field or element that is not f64 or is inside a larger expression.`,
      );
    }
    if (!fitsF32Range(value)) {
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
    const hasDouble = Number.isFinite(abstractTreeOf(decl.initializer)?.value);
    const abstract =
      typeKey(annotated ?? init.type) === 'f32' && hasDouble
        ? writtenNumberOf(decl, sourceFile)
        : undefined;
    return valueExprConst(
      name,
      decl,
      init,
      annotated,
      sourceFile,
      scope,
      diagnostics,
      valueExprs,
      recordModuleConstant(sourceFile, name, abstract !== undefined ? { abstract } : {}),
    );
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
  const abstract = k === 'f32' ? writtenNumberOf(decl, sourceFile) : undefined;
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
  const valueExpr = called ? (foldDoubles(init, scope) ?? init) : undefined;
  return { name, type, wgslValue: value, cpuValue: value, ...(valueExpr && { valueExpr }) };
}
