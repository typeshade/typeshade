import { swizzle } from '../../../../core/ir/lanes.js';
import { carriedBy } from '../../abstract-const.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import type {
  BindingPattern,
  Expression,
  Identifier,
  Node,
  ParameterDeclaration,
  SourceFile,
  TypeNode,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isArrayBindingPattern,
  isArrayLiteralExpression,
  isIdentifier,
  isObjectBindingPattern,
  isParameterDeclaration,
  isSpreadElement,
} from 'typescript/ast/is';
import { copyOfObject } from '../second-name.js';
import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import { placedReadOf } from '../../written-context.js';
import { u32T } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { LoweringScope, authorTypeText, irNameOf } from '../../context.js';
import { mapTsTypeToShaderType } from '../../type-map.js';
import { parseSwizzle } from '../../swizzle.js';
import { emittedMemberName } from '../../class-names/member-names.js';
import { refuseAtomicDeclaration } from '../atomics.js';
import { refuseRuntimeArrayLocal } from '../runtime-array.js';
import { checkFieldAccess, visibleField } from '../class-access/checks.js';
import { destructuredGetter } from '../class-access/getter-use.js';
import { numericMismatch } from '../../numeric.js';
import { lowerExpression } from '../expression.js';
import { lowerArrayLiteral, lowerInferredBindingArray } from '../expression-array.js';
import { withSpan } from '../../span.js';
import { TS_CODES } from '../../codes.js';
import { unknownNameSentence } from '../../unknown-names.js';
import { publicFieldNames } from '../expression-prop.js';
import { pushDiag } from '../push-diag.js';
import {
  annotationRefusal,
  elementRefusal,
  notAListRefusal,
  positionsRefusal,
  refusalDiagnostic,
} from '../../patterns/element-refusal.js';
import { patternRefusal } from '../../patterns/pattern-refusal.js';
import { computedParts, partsOf } from '../../patterns/written-parts.js';
import { noteNoValueBuilt } from '../../patterns/by-parts.js';
import { holdsAtomic } from '../../module-vars/atomic-holders.js';
import { bindIndexes } from './bind-indexes.js';
import { unwrapParens } from './roots.js';
import { defineLocal } from './define-local.js';
import { markUntypedBinding } from '../../chosen-f32/declared.js';
import { statesNoGpuType } from '../../chosen-f32/number-type.js';
import { f32OriginOf, markChosenBinding } from '../../chosen-f32/origin.js';
import { inferredFieldUp, untypedFieldRead } from '../../structs/untyped-field-read.js';
import { buildsFreshValueOfPattern, writtenElement } from './pattern-element-source.js';
import { becomesVarOnWrite } from './var-on-write.js';
import { isObjectType } from '../../object-type.js';

export function lowerBindingPattern(
  pattern: BindingPattern,
  decl: VariableDeclaration,
  isConst: boolean,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  spanNode: Node,
): Stmt[] | undefined {
  if (!decl.initializer) {
    pushDiag(
      diagnostics,
      sourceFile,
      decl,
      'A destructuring declaration needs a value to read from, e.g. const { x, y } = v.',
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  const refusal =
    decl.type && isObjectBindingPattern(pattern) ? annotationRefusal(decl.type) : undefined;
  if (refusal !== undefined) {
    pushDiag(diagnostics, sourceFile, refusal.at, refusal.message, refusal.code);
    return undefined;
  }
  const annotated = decl.type
    ? mapTsTypeToShaderType(decl.type, sourceFile, diagnostics)
    : undefined;
  if (decl.type && !annotated) return undefined;
  const init = unwrapParens(decl.initializer) as Expression;
  const before = diagnostics.length;
  const value =
    isArrayLiteralExpression(init) && isArrayBindingPattern(pattern)
      ? annotated
        ? lowerArrayLiteral(init, annotated, sourceFile, scope, diagnostics)
        : lowerInferredBindingArray(init, sourceFile, scope, diagnostics)
      : lowerExpression(init, sourceFile, scope, diagnostics, annotated);
  if (!value) {
    const isWritten = partsOf([pattern], init) !== undefined;
    if (annotated !== undefined || !(isWritten || readsPlaced(init))) return undefined;
    const mistake = isWritten ? patternRefusal(decl) : undefined;
    if (mistake === undefined) {
      noteNoValueBuilt(decl);
      return undefined;
    }
    diagnostics.length = before;
    for (const part of computedParts(init)) lowerExpression(part, sourceFile, scope, diagnostics);
    diagnostics.push(refusalDiagnostic(sourceFile, mistake));
    return undefined;
  }
  if (annotated && typeKey(annotated) !== typeKey(value.type)) {
    pushDiag(
      diagnostics,
      sourceFile,
      decl,
      numericMismatch('Destructuring source', annotated, value.type),
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const out: Stmt[] = [];
  let base = value;
  if (isAtomicHolder(value, scope)) base = bindIndexes(value, scope, out);
  else if (value.op !== 'varref' && value.op !== 'param' && value.op !== 'constref') {
    const ir = scope.defineTemp('_d', value.type);
    out.push(withSpan({ s: 'let', name: ir, expr: value } as Stmt, sourceFile, spanNode));
    base = { op: 'varref', type: value.type, name: ir };
    if (statesNoGpuType(decl.type)) markUntypedBinding(scope.resolveIr(ir), value, init, scope);
  }
  return lowerPatternInto(
    pattern,
    base,
    isConst,
    { node: decl, type: decl.type, value: decl.initializer },
    sourceFile,
    scope,
    diagnostics,
    spanNode,
    out,
    init,
  )
    ? out
    : undefined;
}

const isAtomicHolder = (value: Expr, scope: LoweringScope): boolean =>
  (value.op === 'index' || value.op === 'member') &&
  holdsAtomic(value.type, (name) => scope.structByName(name));

const readsPlaced = (source: Expression): boolean =>
  isIdentifier(source) && placedReadOf(source.getSourceFile(), source.text) !== undefined;

export function lowerParameterPattern(
  pattern: BindingPattern,
  param: ParameterDeclaration,
  base: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] | undefined {
  const out: Stmt[] = [];
  const site = { node: param, type: undefined, value: undefined };
  return lowerPatternInto(
    pattern,
    base,
    false,
    site,
    sourceFile,
    scope,
    diagnostics,
    param,
    out,
    undefined,
  )
    ? out
    : undefined;
}

function lowerPatternInto(
  pattern: BindingPattern,
  base: Expr,
  isConst: boolean,
  site: PatternSite,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  spanNode: Node,
  out: Stmt[],
  list: Expression | undefined,
): boolean {
  const array = isArrayBindingPattern(pattern);
  const isList =
    base.type.kind === 'array' &&
    base.type.size !== undefined &&
    base.type.sizeOverride === undefined;
  const held = isList && base.type.kind === 'array' ? base.type.size! : undefined;
  if (array && (held === undefined || pattern.elements.length > held)) {
    const refusal =
      held === undefined
        ? notAListRefusal(pattern)
        : positionsRefusal(pattern, pattern.elements.length, held);
    pushDiag(diagnostics, sourceFile, refusal.at, refusal.message, refusal.code);
    return false;
  }
  for (const [index, element] of pattern.elements.entries()) {
    if (element.name === undefined) continue;
    const refusal = elementRefusal(element, array);
    if (refusal !== undefined) {
      pushDiag(diagnostics, sourceFile, refusal.at, refusal.message, refusal.code);
      return false;
    }
    const source = array ? writtenElement(list, index) : undefined;
    let read: Expr | undefined;
    if (array && base.type.kind === 'array') {
      read = {
        op: 'index',
        type: base.type.elem,
        base,
        idx: { op: 'lit', type: u32T, value: index },
      };
    } else {
      const { text } = (element.propertyName ?? element.name) as Identifier;
      read = readField(base, text, element, sourceFile, scope, diagnostics);
    }
    if (!read) return false;
    if (isObjectBindingPattern(element.name) || isArrayBindingPattern(element.name)) {
      let receiver = read;
      if (read.op === 'call') {
        const ir = scope.defineTemp('_d', read.type);
        out.push(withSpan({ s: 'let', name: ir, expr: read } as Stmt, sourceFile, element));
        receiver = { op: 'varref', type: read.type, name: ir };
      }
      if (
        !lowerPatternInto(
          element.name,
          receiver,
          isConst,
          site,
          sourceFile,
          scope,
          diagnostics,
          spanNode,
          out,
          source,
        )
      ) {
        return false;
      }
      continue;
    }
    if (
      isObjectType(read.type) &&
      !copyOfObject(site.node, element.name, isConst, sourceFile, diagnostics, read.type, scope)
    )
      return false;
    if (refuseAtomicDeclaration(read.type, element.name, sourceFile, diagnostics, 'a local'))
      return false;
    if (
      refuseRuntimeArrayLocal(
        read.type,
        element.name.text,
        element.getText(sourceFile),
        element,
        sourceFile,
        diagnostics,
        (name) => scope.structByName(name),
      )
    )
      return false;
    const written = site.value === undefined ? undefined : (unwrapParens(site.value) as Expression);
    const from =
      array && written && isArrayLiteralExpression(written) && pattern === site.node.name
        ? written.elements[index]
        : written;
    const carries =
      site.type === undefined && from !== undefined && !isSpreadElement(from)
        ? carriedBy(
            isConst ? 'const' : 'let',
            element.name.text,
            from,
            read.type,
            (callee) =>
              scope.resolveCallee(callee) === undefined && scope.resolve(callee) === undefined,
          )
        : undefined;
    const bound = defineLocal(
      element.name.text,
      read.type,
      !isConst,
      undefined,
      site.node,
      sourceFile,
      scope,
      diagnostics,
      undefined,
      element.name,
      undefined,
      undefined,
      carries,
      undefined,
      isParameterDeclaration(site.node) ? { recordedAs: 'param' } : {},
    );
    if (!bound) return false;
    if (statesNoGpuType(site.type) && f32OriginOf(read, scope) === 'chosen')
      markChosenBinding(bound);
    const ir = irNameOf(bound);
    const stmt = withSpan(
      isConst
        ? ({ s: 'let', name: ir, expr: read } as Stmt)
        : ({ s: 'var', name: ir, type: read.type, init: read } as Stmt),
      sourceFile,
      spanNode,
    );
    if (isConst && buildsFreshValueOfPattern(source, read.type))
      becomesVarOnWrite(bound, stmt, read.type);
    out.push(stmt);
  }
  return true;
}

interface PatternSite {
  readonly node: VariableDeclaration | ParameterDeclaration;
  readonly type: TypeNode | undefined;
  readonly value: Expression | undefined;
}

function readField(
  base: Expr,
  field: string,
  at: Node,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (base.type.kind === 'struct') {
    const type = visibleField(base.type.name, field, at, scope);
    if (type && !checkFieldAccess(base.type.name, field, at, sourceFile, scope, diagnostics)) {
      return undefined;
    }
    if (!type) {
      const read = destructuredGetter(
        base.type.name,
        field,
        base,
        at,
        sourceFile,
        scope,
        diagnostics,
      );
      if (read !== 'none') return read;
      if (scope.isWithheld(base.type.name, emittedMemberName(field))) return undefined;
      pushDiag(
        diagnostics,
        sourceFile,
        at,
        unknownNameSentence(`"${authorTypeText(base.type)}" has no field "${field}".`, field, [
          publicFieldNames(base.type.name, scope),
        ]),
        TS_CODES.UNKNOWN_NAME,
      );
      return undefined;
    }
    const read: Expr = { op: 'member', type, base, field };
    const emitted = emittedMemberName(field);
    const inferred = inferredFieldUp(base.type.name, emitted, sourceFile, scope);
    return untypedFieldRead(read, base.type.name, emitted, at, inferred);
  }
  const sw = parseSwizzle(base.type, field);
  if (!sw.ok) {
    pushDiag(diagnostics, sourceFile, at, sw.message, TS_CODES.UNKNOWN_NAME);
    return undefined;
  }
  return swizzle(base, sw.lanes);
}
