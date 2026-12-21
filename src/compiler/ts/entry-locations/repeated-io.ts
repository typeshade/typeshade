// Implements: Rule 6.6, Rule 12.4 (docs/language-design.md; traced in reqs/).
import type { ts } from '../api/index.js';
import type { FuncDecl, StructDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { authorTypeText } from '../context.js';
import { structT } from '../../../core/ir/types.js';

interface IoPlace {
  readonly name: string;
  readonly plain: string;
  readonly owner: string;
  readonly builtin: string | undefined;
  readonly slot: string | undefined;
  readonly field: boolean;
  readonly struct: { readonly decl: StructDecl; readonly field: string } | undefined;
}

export interface RepeatedIoContext {
  readonly declOf: (type: ShaderType) => StructDecl | undefined;
  readonly paramAnchor: (fn: FuncDecl, name: string) => ts.Node | undefined;
  readonly resultAnchor: (fn: FuncDecl) => ts.Node | undefined;
  readonly fieldAnchor: (decl: StructDecl, field: string) => ts.Node | undefined;
  readonly say: (node: ts.Node | undefined, message: string, use?: ts.Node) => void;
}

function inputPlaces(fn: FuncDecl, context: RepeatedIoContext): IoPlace[] {
  return fn.params.flatMap((p): IoPlace[] => {
    const decl = context.declOf(p.type);
    if (decl === undefined) {
      return [
        {
          name: p.name,
          plain: p.name,
          owner: p.name,
          builtin: p.builtin,
          slot: p.location === undefined ? undefined : `${String(p.location)}:-1`,
          field: false,
          struct: undefined,
        },
      ];
    }
    return decl.fields.map((f) => ({
      name: `${p.name}.${f.name}`,
      plain: f.name,
      owner: p.name,
      builtin: f.builtin,
      slot:
        f.location === undefined ? undefined : `${String(f.location)}:${String(f.blendSrc ?? -1)}`,
      field: true,
      struct: { decl, field: f.name },
    }));
  });
}

function outputPlaces(fn: FuncDecl, context: RepeatedIoContext): IoPlace[] {
  const decl = context.declOf(fn.ret);
  if (decl === undefined) return [];
  return decl.fields.map((f) => ({
    name: f.name,
    plain: f.name,
    owner: decl.name,
    builtin: f.builtin,
    slot: undefined,
    field: true,
    struct: { decl, field: f.name },
  }));
}

export function refuseRepeatedIo(funcs: readonly FuncDecl[], context: RepeatedIoContext): void {
  const structMistakes = new Set<string>();
  for (const fn of funcs) {
    if (fn.stage === undefined) continue;
    const sets = [
      { places: inputPlaces(fn, context), anchor: context.paramAnchor.bind(null, fn), in: true },
      { places: outputPlaces(fn, context), anchor: () => context.resultAnchor(fn), in: false },
    ];
    for (const { places, anchor, in: input } of sets) {
      const builtins = new Map<string, IoPlace>();
      const slots = new Map<string, IoPlace>();
      const sameName = new Map<string, IoPlace[]>();
      for (const place of places) {
        if (place.slot === undefined) continue;
        const group = sameName.get(place.plain) ?? [];
        if (!group.some((x) => x.slot === place.slot)) group.push(place);
        sameName.set(place.plain, group);
      }
      for (const [name, group] of sameName) if (group.length < 2) sameName.delete(name);
      for (const place of places) {
        const where = anchor(place.owner);
        const same = input && fn.stage === 'fragment' ? sameName.get(place.plain) : undefined;
        if (same !== undefined && same[1] === place) {
          const at = same.map((x) => x.slot!.split(':')[0]!);
          context.say(
            where,
            `"${place.plain}" names inputs of "${fn.name}" at locations ` +
              `${at.slice(0, -1).join(', ')} and ${at[at.length - 1]!}: a value between stages is ` +
              `linked by its name, so a fragment entry has one location input of a name. ` +
              `Rename all but one of them.`,
          );
        }
        if (place.builtin !== undefined) {
          const prior = builtins.get(place.builtin);
          if (prior === undefined) builtins.set(place.builtin, place);
          else if (
            prior.struct !== undefined &&
            place.struct !== undefined &&
            prior.owner === place.owner
          ) {
            const shown = authorTypeText(structT(place.struct.decl.name));
            const key = `${shown}|${place.builtin}|${prior.struct.field}|${place.struct.field}`;
            if (!structMistakes.has(key)) {
              structMistakes.add(key);
              context.say(
                context.fieldAnchor(place.struct.decl, place.struct.field) ?? where,
                `Struct "${shown}" puts "${prior.struct.field}" and "${place.struct.field}" both at ` +
                  `builtin<"${place.builtin}">; an entry takes each built-in once.`,
                where,
              );
            }
          } else
            context.say(
              where,
              `"${fn.name}" puts "${prior.name}" and "${place.name}" both at ` +
                `builtin<"${place.builtin}">; an entry takes each built-in once.`,
            );
        }
        if (place.slot === undefined) continue;
        const prior = slots.get(place.slot);
        if (prior === undefined) {
          slots.set(place.slot, place);
          continue;
        }
        if (!prior.field && !place.field) continue;
        if (prior.owner === place.owner) continue;
        context.say(
          where,
          `"${fn.name}" puts "${prior.name}" and "${place.name}" both at location<` +
            `${place.slot.split(':')[0]!}, …>; each slot carries one value.`,
        );
      }
    }
  }
}
