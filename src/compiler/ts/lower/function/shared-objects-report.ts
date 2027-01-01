import type { Node, SourceFile } from 'typescript/ast';
import { TS_CODES, type TsCode } from '../../codes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import { spreadObjects } from '../expression-prop/spread-fields.js';
import { sharedObjects, type SharedObject } from '../../object-share.js';
import { reassignedObjects } from '../../object-share/reassigned.js';
import { recordedValueType } from '../optional-values/value-types.js';
import { deferRefusal } from '../pending-shares.js';
import { pushDiag } from '../push-diag.js';
import type { FunctionNode } from '../function-signature/workgroup.js';

const errorsOf = (diagnostics: readonly TsCompilerDiagnostic[]): number =>
  diagnostics.filter((d) => d.category === 'error').length;

export function reportSharedObjects(
  node: FunctionNode,
  stub: FuncDecl,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): void {
  let reported = SHARED_REPORTED.get(diagnostics);
  if (reported === undefined) SHARED_REPORTED.set(diagnostics, (reported = new Set()));
  const say = (
    at: Node,
    message: string,
    code: TsCode = TS_CODES.UNSUPPORTED,
    store?: SharedObject['store'],
  ): void => {
    const within = store?.ofDefault === true ? stub : undefined;
    const key = `${at.getStart(sourceFile)}:${within?.name ?? ''}:${message}`;
    if (reported.has(key)) return;
    reported.add(key);
    if (store !== undefined)
      deferRefusal(diagnostics, { sourceFile, node: at, message, code, type: store.type, within });
    else pushDiag(diagnostics, sourceFile, at, message, code);
  };
  for (const again of reassignedObjects(node, sourceFile)) {
    say(
      again.node,
      `This statement may put another object in "${again.array}" inside the loop that ` +
        `names its elements "${again.name}". A loop that must keep the array and the ` +
        `objects it found is not supported yet (change 0142, stage 2). Loop over the ` +
        `indexes, for (let i = 0; i < ${again.array}.length; i++), and read ` +
        `${again.array}[i].`,
    );
  }
  const clean = errorsOf(diagnostics) === 0;
  const objectsIn = (spread: ShaderType): readonly string[] | undefined =>
    spreadObjects(spread, scope);
  for (const shared of sharedObjects(node, sourceFile, recordedValueType, clean, objectsIn))
    say(
      shared.node,
      shared.text,
      shared.pairing === true ? TS_CODES.REFERENCE_ALIAS : TS_CODES.UNSUPPORTED,
      shared.store,
    );
}
const SHARED_REPORTED = new WeakMap<TsCompilerDiagnostic[], Set<string>>();
