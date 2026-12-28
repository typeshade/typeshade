import type { VariableDeclaration } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import { collectBindings, isResourceCall } from '../bindings.js';
import { readCallSlot } from '../bindings/call-slot.js';
import type { SlotReservation, SlotTake } from '../bindings/numbering.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { collectEnables } from '../enables.js';
import { withSourceUnit } from '../program/compile-unit.js';
import { forgetRunState } from '../source-file/run-state.js';
import { collectStructs, emittedStructDecls } from '../structs/with-shapes.js';
import { withTypeQueries } from '../type-map/type-queries.js';
import { withWrittenStructs } from '../written-context.js';
import type { LayoutFile } from './layout-files.js';

function takesOf({ aloneName, aloneText }: LayoutFile): { take: SlotTake; written?: number }[] {
  return withSourceUnit(aloneName, aloneText, (unit) =>
    withTypeQueries(unit, () =>
      withWrittenStructs(() => {
        const { sourceFile } = unit;
        forgetRunState(sourceFile);
        const unread: TsCompilerDiagnostic[] = [];
        collectEnables(sourceFile, unread);
        const structs = emittedStructDecls(collectStructs(sourceFile, unread));
        const takes: { take: SlotTake; written?: number }[] = [];
        const onTake = (take: SlotTake): void => {
          const written = writtenBinding(take.declaration);
          takes.push(written === undefined ? { take } : { take, written });
        };
        const numbering = { first: 0, reserved: [], onTake };
        collectBindings(sourceFile, unread, undefined, numbering, structs);
        return takes;
      }),
    ),
  );
}

function writtenBinding({ name, initializer }: VariableDeclaration): number | undefined {
  if (!isIdentifier(name) || initializer === undefined || !isResourceCall(initializer)) return;
  const slot = readCallSlot(name.text, initializer, initializer.getSourceFile(), [], () => 0);
  return slot === 'refused' ? undefined : slot.binding;
}

function reservationsOf(layout: LayoutFile): SlotReservation[] {
  const takes = takesOf(layout).map(({ take, written }) => {
    const position = take.declaration.pos;
    const statement = layout.statements.find((s) => s.start <= position && position < s.end);
    return { statement, group: take.group, binding: written };
  });
  const heldGroups = new Set(takes.filter((t) => t.statement?.held).map((t) => t.group));
  return takes.flatMap(({ statement, group, binding }) =>
    statement === undefined || statement.held || !heldGroups.has(group)
      ? []
      : [{ at: statement.at, group, binding }],
  );
}

export function reservedSlotsOf(layouts: readonly LayoutFile[]): SlotReservation[] {
  return layouts.flatMap(reservationsOf).sort((a, b) => a.at - b.at);
}
