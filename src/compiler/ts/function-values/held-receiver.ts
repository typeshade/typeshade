// Implements: Rule 7.9, Rule 8.8, Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type {
  ArrowFunction,
  Expression,
  PropertyAccessExpression,
  SourceFile,
} from 'typescript/ast';
import { createIdentifier, createPropertyAccessExpression } from 'typescript/ast/factory';
import type { Expr } from '../../../core/ir/nodes.js';
import { u32T, type ShaderType } from '../../../core/ir/types.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import { liftWritten } from '../lower/function-args.js';
import { newCell } from './cells/registry.js';
import { objectWrittenAround } from '../object-share/uses.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { markValueRefusals } from './value-refusals.js';
import { isNewObject } from '../new-object.js';
import { TS_CODES } from '../codes.js';
import { functionValueSignature } from './registry.js';
import { functionValueEligible, lowerFunctionValue } from './value.js';
import { argumentNames, at, callMade, madeArrow, named, setBody } from './made-arrow.js';

const RECEIVER = 'callback_receiver';

const wrappers = new WeakMap<PropertyAccessExpression, Map<string, ArrowFunction | null>>();

function receiverWrapperOf(
  node: PropertyAccessExpression,
  count: number,
  passes: number,
): ArrowFunction | undefined {
  const byCount = wrappers.get(node) ?? new Map<string, ArrowFunction | null>();
  wrappers.set(node, byCount);
  const key = `${String(count)}/${String(passes)}`;
  const had = byCount.get(key);
  if (had !== undefined) return had ?? undefined;
  const names = argumentNames(count);
  const arrow = madeArrow(node, [RECEIVER, ...names]);
  const call = callMade(
    (made) => {
      const access = at(
        createPropertyAccessExpression(createIdentifier('_'), node.name.text),
        node,
        made,
      );
      at(access.name, node.name, access);
      (access as { expression: Expression }).expression = named(RECEIVER, node.expression, access);
      return access;
    },
    names.slice(0, passes),
    node,
    arrow,
  );
  const made = call === undefined ? undefined : setBody(arrow, call);
  byCount.set(key, made ?? null);
  return made;
}

export function lowerHeldReceiver(
  node: PropertyAccessExpression,
  receiver: Expr,
  type: ShaderType,
  count: number,
  passes: number,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const signature = functionValueSignature(type);
  const arrow = receiverWrapperOf(node, count, passes);
  if (signature === undefined || arrow === undefined) return undefined;
  const shape = {
    params: [receiver.type, ...signature.params],
    ret: signature.ret,
    text: authorTypeText(type),
  };
  const lifted = liftWritten(arrow, shape, 'value', scope, sourceFile, diagnostics);
  if (lifted === undefined || !functionValueEligible(lifted)) return undefined;
  const shown = node.getText(sourceFile);
  if (!objectWrittenAround(node, sourceFile)) {
    return lowerFunctionValue(lifted, node, sourceFile, scope, diagnostics, type, shown, {
      values: [receiver],
      slots: [{ type: receiver.type }],
    });
  }
  if (!isNewObject(node.expression, sourceFile, receiver.type)) {
    const call = node.expression.getText(sourceFile).replace(/\s+/g, ' ');
    const refusal = makeDiagnostic(
      sourceFile,
      node,
      `"${shown}" would hold the object that "${call}" gives back, which may already have a ` +
        `name, and the function writes an object after that. One object under two names is not ` +
        `supported yet (change 0142, stage 2). Read what you need from the call first, or read ` +
        `the method from the name that holds the object.`,
      TS_CODES.UNSUPPORTED,
    );
    markValueRefusals([refusal]);
    diagnostics.push(refusal);
    return undefined;
  }
  return lowerFunctionValue(lifted, node, sourceFile, scope, diagnostics, type, shown, {
    values: [newCell(receiver.type, receiver, node)],
    slots: [{ type: u32T, cell: receiver.type }],
  });
}
