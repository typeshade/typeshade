import type { SourceFile } from 'typescript/ast';
import type { Stmt } from '../../../../core/ir/nodes.js';
import type { LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { ctorPrologue } from '../class-methods/construct.js';
import { selfRef } from '../class-methods/member-lookup.js';
import type { ClassFunction } from '../class-methods/model.js';
import type { InitializersSaid } from './say-inherited.js';

export function fillMadeConstructor(
  ctor: ClassFunction,
  scope: LoweringScope,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  sayInitializers: InitializersSaid,
): void {
  if (ctor.receiver === undefined) return;
  scope.setOwner(ctor.stub);
  const from = diagnostics.length;
  (ctor.stub as { body: readonly Stmt[] }).body = [
    ...ctorPrologue(ctor.receiver, scope, sourceFile, diagnostics),
    { s: 'return', expr: selfRef(ctor.receiver.type, scope) },
  ];
  sayInitializers(ctor, diagnostics.splice(from));
}
