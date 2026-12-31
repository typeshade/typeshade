import type { MemberKind } from './members.js';
import type { BindingKind, HolderKind } from './places.js';
import type { UseForm, UseKind } from './uses.js';

export interface Site {
  readonly member: MemberKind;
  readonly binding: BindingKind;
  readonly holder: HolderKind;
  readonly use: UseKind;
}

export type Owner =
  | { readonly kind: 'program' }
  | { readonly kind: 'member' }
  | { readonly kind: 'slot'; readonly slot: string }
  | { readonly kind: 'site'; readonly site: Site };

export interface MatrixProgram {
  readonly source: string;
  readonly owners: readonly Owner[];
}

export const slotOf = ({ binding, holder }: Site): string => `${binding.name} | ${holder.name}`;

export function formOf({ member, holder, use }: Site, at: number, id: string): UseForm | undefined {
  const type = member.type ?? 'A';
  const binding = `b${at}`;
  return use.form(
    {
      member,
      holder,
      type,
      made: member.made ?? `new ${type}()`,
      binding,
      holderType: holder.type(type, `H${at}`),
      path: `${binding}${holder.path}`,
    },
    id,
  );
}

const PROGRAM: Owner = { kind: 'program' };

export function programOf(sites: readonly Site[]): MatrixProgram {
  const { member } = sites[0]!;
  const type = member.type ?? 'A';
  const slots = new Map(sites.map((site) => [slotOf(site), site]));
  const slotNames = [...slots.keys()];
  const lines: [string, Owner][] = [
    ['"use typeshade";', PROGRAM],
    [member.decls, { kind: 'member' }],
    ...[...slots].map(([slot, { binding, holder }], at): [string, Owner] => {
      const name = `H${at}`;
      const bound = binding.declare(`b${at}`, holder.type(type, name));
      return [`${holder.decls?.(name, type) ?? ''} ${bound}`.trim(), { kind: 'slot', slot }];
    }),
    ...sites.map((site, k): [string, Owner] => {
      const { decls, body } = formOf(site, slotNames.indexOf(slotOf(site)), String(k))!;
      const helper = decls === undefined ? '' : `${decls} `;
      return [`${helper}function site${k}(i: i32): f32 { ${body} }`, { kind: 'site', site }];
    }),
    ['declare const out: storage<f32[]>;', PROGRAM],
    ['@compute([1])', PROGRAM],
    ['export function main(gid: builtin<"global_invocation_id">) {', PROGRAM],
    ...sites.map((site, k): [string, Owner] => [
      `  out[${k}] = site${k}(i32(gid.x));`,
      { kind: 'site', site },
    ]),
    ['}', PROGRAM],
    ['', PROGRAM],
  ];
  return {
    source: lines.map(([line]) => line).join('\n'),
    owners: lines.map(([, owner]) => owner),
  };
}
