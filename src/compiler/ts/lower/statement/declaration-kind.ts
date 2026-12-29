import {
  decidedType,
  inferenceConflict,
  keyOf,
  useInferenceActive,
  type InferredValue,
} from '../../use-inference.js';
import { abstractConstFor, abstractTreeOf, carriedBy } from '../../abstract-const.js';
import { oneNumber } from '../../loop-bound/float-exact.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { writtenIntegerSelection, writtenIntegerTree, writtenTypeOf } from '../written-type.js';
import { NodeFlags } from 'typescript/ast';
import type { Node, SourceFile, VariableDeclaration } from 'typescript/ast';
import {
  isArrayBindingPattern,
  isArrayLiteralExpression,
  isForStatement,
  isIdentifier,
  isObjectBindingPattern,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { LoweringScope, authorTypeText, irNameOf, writtenText } from '../../context.js';
import { noteAssignedTag } from '../../union/assigned.js';
import { lowerOptionalInitializer } from '../optional-values.js';
import { retargetDeclaredIntLit, reportIntLitRange } from '../../lit-coerce.js';
import { integerTypeOfArms, retargetIntegerSelection } from '../../retarget-integer-selection.js';
import { lowerExpression } from '../expression.js';
import { lowerIntoPlace } from '../counter-reading.js';
import { withSpan } from '../../span.js';
import { TS_CODES } from '../../codes.js';
import { pushDiag } from '../push-diag.js';
import { truncate } from './truncate.js';
import { buildsFreshValue, lowerMathDeclaration } from './declaration-forms.js';
import { listValueOf } from '../expression-array/list-values.js';
import { foldIndexConst } from '../../index-bound.js';
import { secondNameOf } from '../second-name.js';
import { isHeldApart } from '../../object-share/held-apart.js';
import { mathDeclarationOf } from '../../math-binding.js';
import { mapTsTypeToShaderType } from '../../type-map.js';
import { refuseAtomicDeclaration } from '../atomics.js';
import { refuseRuntimeArrayLocal, runtimeArrayWithin } from '../runtime-array.js';
import { numericMismatch } from '../../numeric.js';
import { lowerArrayLiteral, refuseListSpread } from '../expression-array.js';
import { lowerUntypedList } from '../expression-array/untyped-list.js';
import { localNumericInference } from '../../local-numeric-inference.js';
import { foldConstValue } from '../../loop-bound/fold-const.js';
import { isComposite } from './composite.js';
import { defineLocal } from './define-local.js';
import { markDeclaredOrigins } from './declared-origins.js';
import { markUntypedBinding } from '../../chosen-f32/declared.js';
import { statesNoGpuType } from '../../chosen-f32/number-type.js';
import { becomesVarOnWrite } from './var-on-write.js';
import { lowerBindingPattern } from './binding-pattern.js';
import { bindRuntimeArrayAlias } from './runtime-array-alias.js';
import { untypedIntegerConst } from '../../untyped-integer.js';
import { builtThisType, redeclaresVar } from './declaration-checks.js';
import { defineKeptAbsent, keptAbsentType, lowerKeptAbsent } from './kept-absent.js';
import { lowerUninitialized } from './uninitialized.js';

export function lowerDeclarationKind(
  decl: VariableDeclaration,
  isConst: boolean,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  spanNode: Node,
): Stmt | Stmt[] | undefined {
  const overMath = mathDeclarationOf(decl, sourceFile);
  if (overMath !== undefined) {
    return lowerMathDeclaration(overMath, decl, sourceFile, scope, diagnostics, spanNode);
  }
  if (isObjectBindingPattern(decl.name) || isArrayBindingPattern(decl.name)) {
    return lowerBindingPattern(decl.name, decl, isConst, sourceFile, scope, diagnostics, spanNode);
  }
  if (!isIdentifier(decl.name)) {
    pushDiag(
      diagnostics,
      sourceFile,
      decl.name,
      'Destructuring is not supported.',
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  const name = decl.name.text;
  const writtenType = writtenTypeOf(decl, sourceFile);
  const isVar =
    isVariableDeclarationList(decl.parent) &&
    (decl.parent.flags & (NodeFlags.Let | NodeFlags.Const)) === 0;
  const written = isConst ? 'const' : isVar ? 'var' : 'let';
  if (scope.hasInCurrent(name)) {
    const isInForHead = isForStatement(decl.parent.parent);
    if (isVar && !isInForHead && redeclaresVar(decl, name)) return undefined;
    pushDiag(
      diagnostics,
      sourceFile,
      decl.name,
      `Duplicate binding "${name}" in this scope.`,
      TS_CODES.DUPLICATE_SYMBOL,
    );
    return undefined;
  }
  let annotated: ShaderType | undefined;
  const writtenConst =
    isConst &&
    writtenType === undefined &&
    decl.initializer !== undefined &&
    abstractTreeOf(decl.initializer) !== undefined;
  let inferredValue: InferredValue | undefined;
  if (writtenType === undefined && !writtenConst) {
    const inferred = localNumericInference(decl, sourceFile);
    annotated = inferred?.type;
    if (inferred?.conflict !== undefined) {
      pushDiag(diagnostics, sourceFile, decl.name, inferred.conflict, TS_CODES.TYPE_MISMATCH);
    }
    const candidate =
      decl.initializer !== undefined &&
      (isConst
        ? writtenIntegerSelection(decl.initializer, scope)
        : writtenIntegerTree(decl.initializer, scope)) &&
      useInferenceActive(sourceFile);
    if (candidate && inferred?.conflict === undefined) {
      if (annotated === undefined) {
        const conflict = inferenceConflict(sourceFile, decl);
        if (conflict !== undefined) {
          pushDiag(diagnostics, sourceFile, decl.name, conflict, TS_CODES.TYPE_MISMATCH);
        }
        annotated = decidedType(sourceFile, decl);
      }
      inferredValue = {
        decl,
        key: keyOf(decl),
        name,
        written: writtenText(decl.initializer!).replace(/\s+/g, ' '),
        ...(annotated !== undefined ? { type: annotated } : {}),
      };
    }
  }
  if (writtenType) {
    annotated = mapTsTypeToShaderType(writtenType, sourceFile, diagnostics);
    if (!annotated) return undefined;
    if (refuseAtomicDeclaration(annotated, writtenType, sourceFile, diagnostics, 'a local'))
      return undefined;
    if (
      decl.initializer === undefined &&
      refuseRuntimeArrayLocal(
        annotated,
        name,
        undefined,
        writtenType,
        sourceFile,
        diagnostics,
        (n) => scope.structByName(n),
      )
    )
      return undefined;
    annotated = builtThisType(annotated, decl, scope);
  }
  const keptType = keptAbsentType(decl, annotated, sourceFile, scope);
  const kept = keptType && lowerKeptAbsent(decl, keptType, sourceFile, scope, diagnostics);
  if (keptType !== undefined && kept !== undefined) {
    const ir = irNameOf(defineKeptAbsent(decl, name, keptType, !isConst, sourceFile, scope));
    const stmt: Stmt = isConst
      ? { s: 'let', name: ir, expr: kept }
      : { s: 'var', name: ir, type: kept.type, init: kept };
    return withSpan(stmt, sourceFile, spanNode);
  }
  if (!decl.initializer) {
    return lowerUninitialized(
      decl,
      name,
      written,
      annotated,
      isConst,
      sourceFile,
      scope,
      diagnostics,
      spanNode,
    );
  }
  let init: Expr | undefined;
  if (isArrayLiteralExpression(decl.initializer)) {
    if (refuseListSpread(decl.initializer, sourceFile, scope, diagnostics)) return undefined;
    const head = `${isConst ? 'const' : 'let'} ${name}`;
    init = annotated
      ? lowerArrayLiteral(decl.initializer, annotated, sourceFile, scope, diagnostics)
      : lowerUntypedList(
          decl.initializer,
          { said: `"${written} ${name}"`, head, at: decl },
          {
            sourceFile,
            scope,
            diagnostics,
          },
        );
  } else {
    init =
      annotated === undefined
        ? (lowerOptionalInitializer(decl.initializer, sourceFile, scope) ??
          lowerExpression(decl.initializer, sourceFile, scope, diagnostics, annotated))
        : writtenType === undefined
          ? lowerExpression(decl.initializer, sourceFile, scope, diagnostics, annotated)
          : lowerIntoPlace(decl.initializer, annotated, sourceFile, scope, diagnostics);
  }
  if (!init) return undefined;
  noteAssignedTag(decl, init);
  const secondName = secondNameOf(decl, init, annotated, sourceFile, scope, diagnostics);
  if (secondName !== 'none') {
    return secondName === 'bound' && init.op === 'call'
      ? withSpan({ s: 'call', expr: init } as Stmt, sourceFile, decl)
      : undefined;
  }
  const holdsRuntimeArray =
    runtimeArrayWithin(annotated ?? init.type, (n) => scope.structByName(n)) !== undefined;
  if (holdsRuntimeArray) {
    const target = isConst && init.op === 'varref' ? scope.resolveIr(init.name) : undefined;
    if (target !== undefined) {
      bindRuntimeArrayAlias(decl, name, target, sourceFile, scope, diagnostics);
      return undefined;
    }
    refuseRuntimeArrayLocal(
      annotated ?? init.type,
      name,
      init.op === 'construct' ? undefined : truncate(decl.initializer.getText(sourceFile)),
      decl.initializer,
      sourceFile,
      diagnostics,
      (n) => scope.structByName(n),
      init.op === 'construct' ? init.args.length : undefined,
    );
    return undefined;
  }
  if (init.type.kind === 'collection') {
    pushDiag(
      diagnostics,
      sourceFile,
      decl.initializer,
      `"${name}" would hold the ${authorTypeText(init.type)} "${truncate(decl.initializer.getText(sourceFile))}", and a Map or a Set is a kernel function's parameter only (change 0080). Read it by its name instead.`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  if (init.type.kind === 'void') {
    pushDiag(
      diagnostics,
      sourceFile,
      decl.initializer,
      `"${truncate(decl.initializer.getText(sourceFile))}" returns nothing, so it cannot initialize "${name}"; call it on its own line.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  if (annotated) {
    if (init.op === 'lit' && typeof init.value === 'boolean' && typeKey(annotated) === 'bool') {
      init = { op: 'lit', type: annotated, value: init.value };
    } else {
      init = retargetIntegerSelection(init, decl.initializer, annotated);
      init = retargetDeclaredIntLit(init, decl.initializer, annotated);
      init = reportIntLitRange(init, decl.initializer, annotated, sourceFile, diagnostics) ?? init;
    }
  }
  if (annotated && inferredValue !== undefined) {
    annotated = integerTypeOfArms(annotated, init.type);
  }
  if (annotated && typeKey(annotated) !== typeKey(init.type)) {
    pushDiag(
      diagnostics,
      sourceFile,
      decl,
      writtenType === undefined && inferredValue !== undefined
        ? `"${name}" is ${typeKey(annotated) === 'i32' ? 'an' : 'a'} ${typeKey(annotated)} by its ` +
            `uses, and its value "${inferredValue.written ?? ''}" is not one. Write the type, ` +
            `"let ${name}: ${authorTypeText(init.type)} = ${inferredValue.written ?? '...'}", ` +
            `and convert the uses that need ${typeKey(annotated)}.`
        : numericMismatch(`let/const ${name}`, annotated, init.type) +
            scope.inheritanceNote(annotated, init.type),
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const bindingType = annotated ?? init.type;
  const constValue = foldConstValue(init, scope);
  const fresh = isHeldApart(decl) || buildsFreshValue(decl.initializer, init);
  const aliasOf = init.op === 'varref' && !fresh ? init.name : undefined;
  const bound = defineLocal(
    name,
    bindingType,
    !isConst,
    constValue,
    decl,
    sourceFile,
    scope,
    diagnostics,
    aliasOf,
    decl.name,
    isConst ? foldIndexConst(init, scope) : undefined,
    isConst && writtenType === undefined
      ? abstractConstFor(name, decl.name, decl.initializer)
      : undefined,
    writtenType === undefined
      ? carriedBy(
          isConst ? 'const' : 'let',
          name,
          decl.initializer,
          bindingType,
          (callee) =>
            scope.resolveCallee(callee) === undefined && scope.resolve(callee) === undefined,
        )
      : undefined,
    inferredValue ?? listValueOf(init),
    {
      ...(isConst && writtenType === undefined
        ? untypedIntegerConst(bindingType, init, decl.initializer)
        : {}),
      ...(isConst ? { oneNumber: oneNumber(init, scope) } : {}),
    },
  );
  if (!bound) return undefined;
  markDeclaredOrigins(
    bound,
    init,
    decl.initializer,
    writtenType !== undefined,
    isConst,
    sourceFile,
    scope,
  );
  if (statesNoGpuType(writtenType)) markUntypedBinding(bound, init, decl.initializer, scope);
  const ir = irNameOf(bound);
  if (isConst) {
    if (bindingType.kind === 'vec') (bound as { valueExpr?: Expr }).valueExpr = init;
    const stmt = withSpan({ s: 'let', name: ir, expr: init } as Stmt, sourceFile, spanNode);
    if (isComposite(bindingType) && fresh) becomesVarOnWrite(bound, stmt, bindingType);
    return stmt;
  }
  return withSpan({ s: 'var', name: ir, type: bindingType, init } as Stmt, sourceFile, spanNode);
}
