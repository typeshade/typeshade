import ts from 'typescript';
import { TS_CODES, type TsCode } from '../../codes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { sharedObjects } from '../../object-share.js';
import { reassignedObjects } from '../../object-share/reassigned.js';
import { recordedValueType } from '../optional-values/value-types.js';
import { deferRefusal } from '../pending-shares.js';
import { pushDiag } from '../push-diag.js';
import type { FunctionNode } from '../function-signature/workgroup.js';

const errorsOf = (diagnostics: readonly TsCompilerDiagnostic[]): number =>
  diagnostics.filter((d) => d.category === 'error').length;

export function reportSharedObjects(
  node: FunctionNode,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  let reported = SHARED_REPORTED.get(diagnostics);
  if (reported === undefined) SHARED_REPORTED.set(diagnostics, (reported = new Set()));
  const say = (
    at: ts.Node,
    message: string,
    code: TsCode = TS_CODES.UNSUPPORTED,
    store?: { readonly type: ShaderType | undefined },
  ): void => {
    const key = `${at.getStart(sourceFile)}:${message}`;
    if (reported.has(key)) return;
    reported.add(key);
    if (store !== undefined)
      deferRefusal(diagnostics, { sourceFile, node: at, message, code, type: store.type });
    else pushDiag(diagnostics, sourceFile, at, message, code);
  };
  for (const again of reassignedObjects(node, sourceFile)) {
    say(
      again.node,
      again.array !== undefined
        ? `This statement may put another object in "${again.array}" inside the loop that ` +
            `names its elements "${again.name}". A loop that must keep the array and the ` +
            `objects it found is not supported yet (change 0142, stage 2). Loop over the ` +
            `indexes, for (let i = 0; i < ${again.array}.length; i++), and read ` +
            `${again.array}[i].`
        : again.maybe === true
          ? `"${again.name}" is assigned another object here, and a later write may still reach ` +
            `the object it named until now. A name that names one object on one path and ` +
            `another object on another is not supported yet (change 0142, stage 2). Declare a ` +
            `local for the other object.`
          : `"${again.name}" is assigned another object here, after a write to the object it ` +
            `named until now. A name that stops naming the caller's object part of the way ` +
            `through is not supported yet (change 0142, stage 2). Declare a local for the ` +
            `other object.`,
    );
  }
  const clean = errorsOf(diagnostics) === 0;
  for (const shared of sharedObjects(node, sourceFile, recordedValueType, clean))
    say(
      shared.node,
      shared.text,
      shared.pairing === true ? TS_CODES.REFERENCE_ALIAS : TS_CODES.UNSUPPORTED,
      shared.store,
    );
}
const SHARED_REPORTED = new WeakMap<TsCompilerDiagnostic[], Set<string>>();
