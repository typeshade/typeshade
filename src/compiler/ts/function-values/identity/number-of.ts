// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import { u32T } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import { cellRead } from '../cells/registry.js';
import { functionValueCaptures, functionValueMembers, slotLayoutOf } from '../state.js';
import { identityOf, memberOrigin, type Identity } from './members.js';

const NONE = 0xffffffff;

export const tagOf = (value: Expr): Expr => ({
  op: 'member',
  type: u32T,
  base: value,
  field: 'tag',
});

export const u32Literal = (value: number): Expr => ({
  op: 'lit',
  type: u32T,
  value,
});

export function fixedNumbers(
  sourceFile: SourceFile,
  structName: string,
): readonly (Identity | undefined)[] {
  return functionValueMembers(sourceFile, structName).map((name) => {
    const origin = memberOrigin(sourceFile, structName, name);
    return origin === undefined || origin.kind === 'held'
      ? undefined
      : identityOf(sourceFile, origin);
  });
}

function armOf(
  value: Expr,
  structName: string,
  name: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
): Expr | undefined {
  const origin = memberOrigin(sourceFile, structName, name);
  if (origin === undefined) return u32Literal(NONE);
  if (origin.kind !== 'held') return u32Literal(identityOf(sourceFile, origin));
  const layout = slotLayoutOf(sourceFile, structName);
  const slot = layout.of.get(name)?.[0];
  if (slot === undefined) return u32Literal(NONE);
  const read: Expr = {
    op: 'member',
    type: layout.slots[slot]!,
    base: value,
    field: `c${String(slot)}`,
  };
  const cell = functionValueCaptures(sourceFile, structName, name)[0]?.cell;
  const held = cell === undefined ? read : cellRead(cell, read);
  return numberOfValue(held, sourceFile, scope);
}

export function numberOfValue(
  value: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
): Expr | undefined {
  const structName = (value.type as { name: string }).name;
  const members = functionValueMembers(sourceFile, structName);
  if (members.length === 0) return u32Literal(NONE);
  const fixed = fixedNumbers(sourceFile, structName);
  const [first] = fixed;
  if (first !== undefined && !scope.runsCode(value) && fixed.every((id) => id === first)) {
    return u32Literal(first);
  }
  let failed = false;
  const built = scope.buildFunction(
    `written|${structName}|${members.join()}|${fixed.join()}`,
    `written_of${structName}`,
    'function value',
    [],
    (helper): FuncDecl => {
      const param: Expr = { op: 'param', type: value.type, name: 'value' };
      const arms = members.map((name): Stmt[] => {
        const expr = armOf(param, structName, name, sourceFile, scope);
        failed ||= expr === undefined;
        return [{ s: 'return', expr: expr ?? u32Literal(NONE) }];
      });
      const body: Stmt[] =
        arms.length === 1
          ? arms[0]!
          : [
              {
                s: 'switch',
                scrut: tagOf(param),
                cases: arms.slice(0, -1).map((arm, tag) => ({ values: [tag], body: arm })),
                defaultBody: arms[arms.length - 1]!,
              },
            ];
      return {
        name: helper,
        params: [{ name: 'value', type: value.type }],
        ret: u32T,
        body,
      };
    },
  );
  if (built === undefined || failed) return undefined;
  return {
    op: 'call',
    type: u32T,
    fn: built.name,
    args: [value],
    declRef: built,
  };
}
