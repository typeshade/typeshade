// Implements: Rule 8.17, Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { Expression, SourceFile } from 'typescript/ast';
import { madeName } from '../../../core/ir/marked-names.js';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { u32T, type ShaderType } from '../../../core/ir/types.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import { zeroOfInner } from '../optional/values.js';
import { holdsItself } from './held-types.js';
import { newCell } from './cells/registry.js';
import { memberOrigin, noteMember } from './identity/members.js';
import {
  functionValueCaptures,
  functionValueMembers,
  functionValueTag,
  slotLayoutOf,
  wantFunctionValue,
  type CaptureSlot,
} from './state.js';

const HELD = madeName('callback_held');
const MADE = 'same_value';

const nameOf = (t: ShaderType): string => (t as { name: string }).name;

function bodyOf(
  from: ShaderType,
  to: ShaderType,
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): Stmt[] {
  const [source, target] = [nameOf(from), nameOf(to)];
  const held: Expr = { op: 'param', type: from, name: HELD };
  const [theirs, mine] = [slotLayoutOf(sourceFile, source), slotLayoutOf(sourceFile, target)];
  const valueOf = (member: string | undefined): Stmt => {
    const [reads, writes] = [theirs, mine].map(({ of }) => of.get(member ?? '') ?? []);
    const [own, shape] = [source, target].map((name) =>
      functionValueCaptures(sourceFile, name, member ?? ''),
    );
    const tag = member === undefined ? 0 : functionValueTag(sourceFile, target, member);
    const slots = mine.slots.map((slotType, slot): Expr => {
      const i = writes!.indexOf(slot);
      const at = reads![i];
      const taken = shape![i];
      if (at === undefined || taken === undefined) {
        return zeroOfInner(slotType, (n) => scope.structByName(n));
      }
      const type = theirs.slots[at]!;
      const read: Expr = { op: 'member', type, base: held, field: `c${String(at)}` };
      const moves = taken.cell !== undefined && own![i]?.cell === undefined;
      return moves ? newCell(taken.cell, read, node) : read;
    });
    const args: Expr[] = [{ op: 'lit', type: u32T, value: tag }, ...slots];
    return { s: 'return', expr: { op: 'construct', type: to, args } };
  };
  const members = functionValueMembers(sourceFile, source);
  if (members.length < 2) return [valueOf(members[0])];
  const last = members.length - 1;
  return [
    {
      s: 'switch',
      scrut: { op: 'member', type: u32T, base: held, field: 'tag' },
      cases: members.slice(0, last).map((m, tag) => ({ values: [tag], body: [valueOf(m)] })),
      defaultBody: [valueOf(members[last])],
    },
  ];
}

export function inOtherStruct(
  value: Expr,
  to: ShaderType,
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): Expr | undefined {
  const [source, target] = [nameOf(value.type), nameOf(to)];
  const inTarget = (slot: CaptureSlot): CaptureSlot => {
    const read: Expr = { op: 'param', type: slot.type, name: HELD };
    const loops = holdsItself([read], target, sourceFile, (n) => scope.structByName(n));
    return slot.cell === undefined && loops ? { type: u32T, cell: slot.type } : slot;
  };
  for (const member of functionValueMembers(sourceFile, source)) {
    const captured = functionValueCaptures(sourceFile, source, member).map(inTarget);
    wantFunctionValue(sourceFile, target, member, captured);
    noteMember(sourceFile, target, member, memberOrigin(sourceFile, source, member));
  }
  const built = scope.buildFunction(
    `same|${source}|${target}`,
    MADE,
    authorTypeText(to),
    [],
    (name): FuncDecl => ({
      name,
      params: [{ name: HELD, type: value.type }],
      ret: to,
      body: bodyOf(value.type, to, node, sourceFile, scope),
    }),
  );
  if (built === undefined) return undefined;
  return { op: 'call', type: to, fn: built.name, args: [value], declRef: built };
}
