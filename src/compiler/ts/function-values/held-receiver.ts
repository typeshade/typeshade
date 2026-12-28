// Implements: Rule 7.9, Rule 8.8, Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { PropertyAccessExpression, SourceFile } from 'typescript/ast';
import { madeName } from '../../../core/ir/marked-names.js';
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
import { argumentNames, type MadeFunction } from './made-function.js';
import { lowerMethodCallOf } from '../lower/class-methods/call-of-parts.js';
import { nodeRunTable } from '../source-file/run-state.js';

const RECEIVER = madeName('callback_receiver');

const wrappers = nodeRunTable<PropertyAccessExpression, Map<string, MadeFunction>>();

function receiverWrapperOf(
  node: PropertyAccessExpression,
  count: number,
  passes: number,
): MadeFunction {
  const byCount = wrappers.get(node) ?? new Map<string, MadeFunction>();
  wrappers.set(node, byCount);
  const key = `${String(count)}/${String(passes)}`;
  const had = byCount.get(key);
  if (had !== undefined) return had;
  const names = argumentNames(count);
  const made: MadeFunction = {
    kind: 'made-function',
    site: node,
    parameters: [RECEIVER, ...names],
    reads: [],
    stands: () => ({ kind: 'method', name: node.name.text }),
    value: (body) =>
      lowerMethodCallOf(
        node,
        node,
        body.param(RECEIVER),
        names.slice(0, passes).map(body.param),
        body.sourceFile,
        body.scope,
        body.diagnostics,
      ),
  };
  byCount.set(key, made);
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
  const made = receiverWrapperOf(node, count, passes);
  if (signature === undefined) return undefined;
  const shape = {
    params: [receiver.type, ...signature.params],
    ret: signature.ret,
    text: authorTypeText(type),
  };
  const lifted = liftWritten(made, shape, 'value', scope, sourceFile, diagnostics);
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
