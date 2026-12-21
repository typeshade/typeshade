import type { PropertyAccessExpression, SourceFile } from 'typescript/ast';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import { boolT, structT, voidT } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import type { AccessorTarget } from '../lower/class-access/accessor-target.js';
import { callOf } from '../lower/class-access/accessor-call.js';
import { pushDiag } from '../lower/class-access/checks.js';
import { mutatingReceiver } from '../lower/class-methods/mutating.js';
import { contractGetterRead } from './contract-member.js';
import { dispatchDecl } from './dispatch.js';
import { hierarchyOf } from './hierarchy.js';

export function contractSetterTarget(
  node: PropertyAccessExpression,
  struct: string,
  reads: boolean,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): AccessorTarget | undefined | 'not-an-accessor' {
  const member = node.name.text;
  const members = scope.classOrigins().find((s) => s.decl.name === struct)?.contract ?? [];
  const declared = members.find((m) => m.name === member && m.kind === 'set');
  const type = declared?.params?.[0];
  if (type === undefined) return 'not-an-accessor';
  const shown = `${struct}.${member}`;
  if (reads && !members.some((m) => m.name === member && m.kind === 'get')) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `"${shown}" has a setter and no getter, so there is nothing for this assignment to read. ` +
        `Declare "get ${member}()" beside the setter, or assign it with "=".`,
    );
    return undefined;
  }
  const template: FuncDecl = {
    name: shown,
    params: [
      { name: 'self', type: structT(struct), mode: 'inout' },
      { name: 'value', type },
    ],
    ret: voidT,
    body: [],
  };
  const place = mutatingReceiver(node, node.expression, shown, sourceFile, scope, diagnostics);
  if (place === undefined) return undefined;
  const none = hierarchyOf(struct, scope.classOrigins()).length === 1;
  const via = none
    ? undefined
    : dispatchDecl(struct, member, template, node, sourceFile, scope, diagnostics, 'set');
  if (!none && via === undefined) return undefined;
  const got = reads
    ? contractGetterRead(node, struct, place, sourceFile, scope, diagnostics)
    : undefined;
  if (reads && (got === undefined || got === 'none')) return undefined;
  const read = got === 'none' ? undefined : got;
  return {
    type,
    read,
    write: (value) =>
      via === undefined
        ? { s: 'if', arms: [{ cond: { op: 'lit', type: boolT, value: false }, body: [] }] }
        : { s: 'call', expr: callOf(via, [place, value], sourceFile, node) },
  };
}
