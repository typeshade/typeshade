// Implements: Rule 7.9, Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { liftWritten } from '../lower/function-args.js';
import { refuseHeldCapture } from './captured.js';
import { functionValueSignature } from './registry.js';
import { functionValueEligible, lowerFunctionValue } from './value.js';
import { argumentNames, at, callMade, madeArrow, named, setBody } from './made-arrow.js';

const RECEIVER = 'callback_receiver';

const wrappers = new WeakMap<ts.PropertyAccessExpression, Map<string, ts.ArrowFunction | null>>();

function receiverWrapperOf(
  node: ts.PropertyAccessExpression,
  count: number,
  passes: number,
): ts.ArrowFunction | undefined {
  const byCount = wrappers.get(node) ?? new Map<string, ts.ArrowFunction | null>();
  wrappers.set(node, byCount);
  const key = `${String(count)}/${String(passes)}`;
  const had = byCount.get(key);
  if (had !== undefined) return had ?? undefined;
  const names = argumentNames(count);
  const arrow = madeArrow(node, [RECEIVER, ...names]);
  const call = callMade(
    (made) => {
      const access = at(
        ts.factory.createPropertyAccessExpression(ts.factory.createIdentifier('_'), node.name.text),
        node,
        made,
      );
      at(access.name, node.name, access);
      (access as { expression: ts.Expression }).expression = named(
        RECEIVER,
        node.expression,
        access,
      );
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
  node: ts.PropertyAccessExpression,
  receiver: Expr,
  type: ShaderType,
  count: number,
  passes: number,
  writesItsObject: boolean,
  sourceFile: ts.SourceFile,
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
  const shown = node.getText(sourceFile);
  if (writesItsObject) {
    const name = node.expression.getText(sourceFile);
    refuseHeldCapture({ name, reason: 'object' }, shown, node, sourceFile, diagnostics);
    return undefined;
  }
  const lifted = liftWritten(arrow, shape, 'value', scope, sourceFile, diagnostics);
  if (lifted === undefined || !functionValueEligible(lifted)) return undefined;
  return lowerFunctionValue(lifted, node, sourceFile, scope, diagnostics, type, shown, {
    values: [receiver],
    slots: [{ type: receiver.type }],
  });
}
