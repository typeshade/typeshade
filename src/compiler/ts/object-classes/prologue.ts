import type { MethodDeclaration, SourceFile } from 'typescript/ast';
import { isParameterDeclaration } from 'typescript/ast/is';
import type { FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { irNameOf, type LoweringScope } from '../context.js';
import { classFunctionOf } from '../lower/class-methods/model.js';
import { selfRef } from '../lower/class-methods/member-lookup.js';
import { noteCelled } from '../function-values/cells/registry.js';
import { LITERAL_METHOD } from '../function-values/cells/requests.js';
import { noteCaptureInMethod } from './copied-captures.js';
import { isStructOrArray } from './known-uses.js';
import { markChosenBinding } from '../chosen-f32/origin.js';
import { literalClassByName } from './registry.js';
import { readsByName } from '../lower/closures.js';
import { withOuterNames } from '../lower/local-functions/block-names.js';

export function literalCapturePrologue(
  stub: FuncDecl,
  scope: LoweringScope,
  sourceFile: SourceFile,
): Stmt[] {
  const cf = classFunctionOf(stub);
  if (cf?.receiver === undefined || cf.kind !== 'method') return [];
  const literal = literalClassByName(sourceFile, cf.struct.decl.name);
  if (literal === undefined) return [];
  const out: Stmt[] = [];
  if (literal.localFunctions !== undefined) {
    scope.setLocalFunctions(withOuterNames(scope.localFunctions(), literal.localFunctions));
  }
  for (const c of literal.captures) {
    const type = literal.fields.find((f) => f.name === c.field)!.type;
    const byName = !scope.hasInCurrent(c.name) && readsByName(cf.node as MethodDeclaration, c.decl);
    const stored = scope.define({
      kind: 'local',
      name: byName ? c.name : `#${c.field}`,
      irName: c.name,
      type: c.cell ?? type,
      mutable: c.cell !== undefined && c.cellOfConst === undefined,
      ...c.facts,
    });
    if (literal.chosenF32.has(c.field)) markChosenBinding(stored);
    if (c.cellOfConst?.writableThrough === true || c.copyOfShared === true) {
      (stored as { toVar?: () => void }).toVar = (): void => {
        (stored as { mutable: boolean }).mutable = true;
      };
    }
    scope.bindDeclaration(c.decl, stored);
    if (isStructOrArray(c.cell ?? type))
      noteCaptureInMethod(sourceFile, {
        method: stub.name,
        irName: irNameOf(stored),
        decl: c.decl,
      });
    if (c.cell !== undefined) {
      noteCelled(stub.name, {
        irName: irNameOf(stored),
        type: c.cell,
        site: c.decl,
        existing: true,
        ...(isParameterDeclaration(c.decl) ? { checked: LITERAL_METHOD } : {}),
      });
    }
    out.push({
      s: 'let',
      name: irNameOf(stored),
      expr: { op: 'member', type, field: c.field, base: selfRef(cf.receiver.type, scope) },
    });
  }
  return out;
}
