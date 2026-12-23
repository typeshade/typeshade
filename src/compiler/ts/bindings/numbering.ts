import type { VariableDeclaration } from 'typescript/ast';

export interface SlotReservation {
  readonly at: number;
  readonly group: number;
  readonly binding: number | undefined;
}

export interface SlotTake {
  readonly declaration: VariableDeclaration;
  readonly group: number;
}

export interface SlotNumbering {
  readonly first: number;
  readonly reserved: readonly SlotReservation[];
  readonly onTake?: (take: SlotTake) => void;
}

export const OWN_NUMBERING: SlotNumbering = { first: 0, reserved: [] };

export interface SlotCounter {
  nextIn(group: number): number;
  take(declaration: VariableDeclaration, group: number, binding: number): void;
  countReservedUpTo(position: number): void;
}

export function slotCounter({ first, reserved, onTake }: SlotNumbering): SlotCounter {
  const next = new Map<number, number>();
  const nextIn = (group: number): number => next.get(group) ?? first;
  const pastSlot = (group: number, binding: number): void => {
    next.set(group, Math.max(nextIn(group), binding + 1));
  };
  let counted = 0;
  return {
    nextIn,
    take(declaration, group, binding) {
      pastSlot(group, binding);
      onTake?.({ declaration, group });
    },
    countReservedUpTo(position) {
      for (; counted < reserved.length && reserved[counted]!.at <= position; counted++) {
        const { group, binding } = reserved[counted]!;
        pastSlot(group, binding ?? nextIn(group));
      }
    },
  };
}
