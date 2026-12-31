import { MEMBERS, type MemberKind } from './members.js';
import { BINDINGS, HOLDERS, type BindingKind, type HolderKind } from './places.js';
import { formOf, type Site } from './programs.js';
import { USES } from './uses.js';

interface Slot {
  readonly binding: BindingKind;
  readonly holder: HolderKind;
}

const SLOTS: readonly Slot[] = HOLDERS.flatMap((holder) =>
  BINDINGS.filter(({ only }) => only === undefined).map((binding) => ({ binding, holder })),
);

const isBareList = (holder: HolderKind): boolean => holder.path.startsWith('[');

const fits = (member: MemberKind, { binding, holder }: Slot): boolean => {
  if (holder.bindings !== undefined && !holder.bindings.test(binding.name)) return false;
  if (!binding.name.includes('uniform')) return true;
  return member.inUniform !== 'never' && (!isBareList(holder) || member.inUniform === 'lists');
};

const takesValue = ({ value, type }: MemberKind, { only }: BindingKind): boolean =>
  value !== undefined &&
  type?.includes('f64') !== true &&
  (only === 'values' || (only === 'scalars' && value === 'scalar'));

const RARE = 8;
const VALUES = 3;

function sitesOf(member: MemberKind, round: number, density: number): readonly Site[] {
  const m = MEMBERS.indexOf(member);
  const slots = SLOTS.filter((slot) => fits(member, slot));
  const valueBindings = BINDINGS.filter((binding) => takesValue(member, binding));
  return USES.flatMap((use, u) => {
    const isDue = (every: number, shift = 0): boolean =>
      (m + u + round + shift) % (every * density) === 0;
    const taking = (from: readonly Slot[]): readonly Site[] =>
      from
        .map((slot): Site => ({ member, use, ...slot }))
        .filter((site) => formOf(site, 0, '0') !== undefined);
    const sites = taking(slots);
    const turn = Math.floor(round / density);
    const site = sites[(m * 37 + u * 17 + turn) % sites.length];
    const values = valueBindings
      .filter((_, b) => isDue(VALUES, b) && round < VALUES * density)
      .map((binding) => ({ binding, holder: HOLDERS[0]! }));
    return [
      ...(site !== undefined && turn < sites.length && isDue(use.rare ? RARE : 1) ? [site] : []),
      ...taking(values),
    ];
  });
}

export function programsOf(
  member: MemberKind,
  round: number,
  density: number,
): readonly (readonly Site[])[] {
  const sites = sitesOf(member, round, density);
  return [
    sites.filter(({ use }) => use.writes !== true),
    sites.filter(({ use }) => use.writes === true),
  ].filter((program) => program.length > 0);
}
