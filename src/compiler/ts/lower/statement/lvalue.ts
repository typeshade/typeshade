import { type Expr } from '../../../../core/ir/nodes.js';
import {
  LoweringScope,
  authorTypeText,
  dropsRecoveredUse,
  irNameOf,
  readOnlyPhrase,
  refusesWrite,
  writableRemedy,
  writeRules,
} from '../../context.js';
import { TS_CODES } from '../../codes.js';
import { type TsCompilerDiagnostic } from '../../diagnostic.js';
import {
  checkRootMutable,
  checkRootNamed,
  checkRootWritable,
  refuseParamWrite,
} from './writable.js';
import { constCopyWrite, isComposite } from './composite.js';
import { lowerStaticFieldTarget } from '../class-access.js';
import { getterInChain, refuseWriteThroughGetter } from '../class-access/getter-use.js';
import { heldRefusal } from '../pending-shares.js';
import { recordLoweredExpression } from '../../symbols.js';
import { isSwizzle, isVectorType } from '../../../../core/ir/lanes.js';
import { unknownIdentifierSentence } from '../../unknown-sentences.js';
import { pushDiag } from '../push-diag.js';
import { recordOf } from '../../key-types.js';
import { SyntaxKind } from 'typescript/ast';
import { wantStoredField } from '../../structs/stored-fields.js';
import { wholeUnion } from '../../union/read.js';
import type { Expression, PropertyAccessExpression, SourceFile } from 'typescript/ast';
import {
  isElementAccessExpression,
  isIdentifier,
  isParenthesizedExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { writesHeldConstant } from '../../function-constants/held-writes.js';
import { unknownNameAlreadyReported } from '../../refused-names.js';
import { unwrapParens } from './roots.js';
import { chosenLane, refuseRepeatedLane } from './swizzle-place.js';
import { truncate } from './truncate.js';
import { withSpan } from '../../span.js';

export function lowerLValue(
  expression: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  into = false,
  multiSwizzle = false,
): Expr | undefined {
  const node = isParenthesizedExpression(expression) ? unwrapParens(expression) : expression;
  const alias = scope.chainAlias(node);
  if (alias !== undefined) return alias();
  if (isPropertyAccessExpression(node)) {
    const statik = lowerStaticFieldTarget(node, sourceFile, scope, diagnostics, into);
    if (statik === 'refused') return undefined;
    if (statik !== undefined) return statik;
    return lowerMemberLValue(node, sourceFile, scope, diagnostics, into, multiSwizzle);
  }
  if (node.kind === SyntaxKind.ThisKeyword) {
    if (!checkRootWritable(node, sourceFile, scope, diagnostics)) return undefined;
    const b = scope.resolve('this')!;
    return withSpan({ op: 'varref', type: b.type, name: irNameOf(b) } as Expr, sourceFile, node);
  }
  if (isElementAccessExpression(node)) {
    if (!checkRootNamed(node, sourceFile, scope, diagnostics)) return undefined;
    const idx = scope.lower.expression(node, sourceFile, scope, diagnostics);
    if (!idx) return undefined;
    if (idx.op !== 'index' && !isSwizzle(idx)) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `Cannot assign to "${truncate(node.getText(sourceFile))}" — it is not a place.`,
        TS_CODES.ASSIGN_TARGET,
      );
      return undefined;
    }
    const getter = getterInChain(idx);
    if (getter !== undefined) {
      refuseWriteThroughGetter(node, getter, sourceFile, diagnostics);
      return undefined;
    }
    if (isVectorType(idx.base.type) && refuseRepeatedLane(node, sourceFile, scope, diagnostics))
      return undefined;
    if (!checkRootMutable(node, sourceFile, scope, diagnostics)) return undefined;
    return withSpan(idx.op === 'index' ? chosenLane(idx) : idx, sourceFile, node);
  }
  if (!isIdentifier(node)) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      'Assignment target must be a name, or a field, component or element of one.',
      TS_CODES.ASSIGN_TARGET,
    );
    return undefined;
  }
  const binding = scope.resolve(node.text);
  if (!binding && scope.declarationRefused(node.text)) return undefined;
  if (!binding) {
    if (writesHeldConstant(node, sourceFile, diagnostics)) return undefined;
    if (unknownNameAlreadyReported(node, node.text, sourceFile, diagnostics)) return undefined;
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      unknownIdentifierSentence(node, `Cannot assign to unknown name "${node.text}".`),
      TS_CODES.UNKNOWN_NAME,
    );
    return undefined;
  }
  const rules = writeRules(binding);
  if (!rules.mutable && into && rules.toVar !== undefined) rules.toVar();
  if (refusesWrite(rules, into)) {
    if (
      into &&
      rules.kind === 'local' &&
      isComposite(rules.type) &&
      heldRefusal(diagnostics, node.text, rules.type)
    )
      return undefined;
    const ro = readOnlyPhrase(rules.kind);
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      into && rules.kind === 'local' && isComposite(rules.type)
        ? constCopyWrite(node.text, rules.type)
        : `Cannot assign to "${node.text}" — it is ${ro}.${writableRemedy(rules, sourceFile)}`,
      TS_CODES.CONST_ASSIGN,
    );
    return undefined;
  }
  if (rules.kind === 'param') {
    refuseParamWrite(node, node.text, sourceFile, diagnostics);
    return undefined;
  }
  if (dropsRecoveredUse(sourceFile, binding)) return undefined;
  binding.capture?.byRef();
  const target = withSpan(
    {
      op: binding.kind === 'param' ? 'param' : 'varref',
      type: binding.type,
      name: irNameOf(binding),
    } as Expr,
    sourceFile,
    node,
  );
  recordLoweredExpression(sourceFile, node, target);
  return target;
}

function lowerMemberLValue(
  node: PropertyAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  into: boolean,
  multiSwizzle: boolean,
): Expr | undefined {
  if (!checkRootNamed(node.expression, sourceFile, scope, diagnostics, true)) return undefined;
  if (wantStoredField(node, sourceFile, scope)) return undefined;
  const read = scope.lower.expression(node, sourceFile, scope, diagnostics);
  if (!read) return undefined;
  const target = into ? read : wholeUnion(read);
  const getter = getterInChain(target);
  if (getter !== undefined) {
    refuseWriteThroughGetter(node, getter, sourceFile, diagnostics);
    return undefined;
  }
  if (target.op === 'index' && recordOf(target.base.type) !== undefined) {
    if (!checkRootMutable(node.expression, sourceFile, scope, diagnostics, true)) return undefined;
    return target;
  }
  if (target.op !== 'member') {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `Cannot assign to "${truncate(node.getText(sourceFile))}" — it is not a field, component or element.`,
      TS_CODES.ASSIGN_TARGET,
    );
    return undefined;
  }
  const base = target.base.type;
  const lanes = isVectorType(base);
  if (lanes && refuseRepeatedLane(node, sourceFile, scope, diagnostics)) return undefined;
  if (lanes && target.field.length > 1 && !multiSwizzle) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `Cannot write through the swizzle ".${node.name.text}" here — only "=" and "op=" write ` +
        `several components. Write each component (e.g. v.x), or the whole ${authorTypeText(base)}.`,
      TS_CODES.ASSIGN_TARGET,
    );
    return undefined;
  }
  if (!checkRootMutable(node.expression, sourceFile, scope, diagnostics, true)) return undefined;
  return target;
}
