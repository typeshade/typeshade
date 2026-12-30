import type { Expr, ModuleDecl, ShaderType, Stmt } from '../../core/ir/index.js';
import type { Choice, Form } from '../../core/results/shape.js';
import { eachExpr, eachStmtExpr } from '../../core/ir/visit.js';
import { optionalAbsence, optionalInner } from '../ts/optional/registry.js';
import { TAG_FIELD } from '../ts/tagged/hierarchy.js';
import { unionAbsence, unionMembers } from '../ts/union/registry.js';

type Structs = ReadonlyMap<string, ModuleDecl['structs'][number]>;

function literal(e: Expr | undefined): number | undefined {
  return e?.op === 'lit' && typeof e.value === 'number' ? e.value : undefined;
}

function expressions(body: readonly Stmt[], see: (e: Expr) => void): void {
  const visit = (s: Stmt): void => eachStmtExpr(s, (e) => eachExpr(e, see), visit);
  body.forEach(visit);
}

function formOf(
  name: string,
  args: readonly Expr[],
  struct: string,
  structs: Structs,
): Form | undefined {
  const source = structs.get(name)?.fields ?? [];
  const fields = (structs.get(struct)?.fields ?? []).flatMap((held, i) => {
    const arg = args[i];
    const from =
      arg?.op === 'member' && arg.base.op === 'param'
        ? source.find((f) => f.name === arg.field)
        : undefined;
    return from === undefined ? [] : [[from.name, held.name, held.type] as const];
  });
  return fields.length === 0 ? undefined : { name, fields };
}

function tagged(m: ModuleDecl, structs: Structs): ReadonlyMap<string, Choice> {
  const bases = m.structs.filter((s) => s.fields.some((f) => f.name === TAG_FIELD));
  return new Map(
    bases.map((base) => {
      const at = base.fields.findIndex((f) => f.name === TAG_FIELD);
      const tags = new Set<number>();
      const forms = new Map<number, Form>();
      for (const f of m.funcs) {
        const from = f.name.endsWith(`_as_${base.name}`)
          ? f.name.slice(0, -`_as_${base.name}`.length)
          : undefined;
        expressions(f.body, (e) => {
          if (e.op === 'compare' && e.a.op === 'member' && e.a.field === TAG_FIELD) {
            const tag = literal(e.b);
            if (tag !== undefined) tags.add(tag);
          }
          if (e.op !== 'construct' || e.type.kind !== 'struct' || e.type.name !== base.name) return;
          const tag = literal(e.args[at]);
          if (tag === undefined) return;
          tags.add(tag);
          if (from === undefined) return;
          const form = formOf(from, e.args, base.name, structs);
          if (form !== undefined) forms.set(tag, form);
        });
      }
      const found = tags.size === 0 ? [0] : [...tags];
      return [
        base.name,
        {
          kind: 'tagged',
          field: TAG_FIELD,
          tags: found,
          forms,
        } satisfies Choice,
      ] as const;
    }),
  );
}

export function choicesOf(m: ModuleDecl): (type: ShaderType) => Choice | undefined {
  const structs: Structs = new Map(m.structs.map((s) => [s.name, s]));
  const hierarchies = tagged(m, structs);
  return (type) => {
    if (type.kind !== 'struct') return undefined;
    const inner = optionalInner(type);
    if (inner !== undefined)
      return { kind: 'optional', inner, absence: optionalAbsence(type) ?? 1 };
    const members = unionMembers(type);
    if (members !== undefined) return { kind: 'union', members, absence: unionAbsence(type) };
    return hierarchies.get(type.name);
  };
}
