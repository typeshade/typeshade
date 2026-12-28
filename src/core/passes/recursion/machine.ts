import type { FuncDecl, ModuleVarDecl, StructDecl } from '../../ir/index.js';
import { boolT, u32T, voidT } from '../../ir/types.js';
import { Blocks } from './blocks.js';
import type { Ctx, Group } from './context.js';
import { flatten } from './flatten.js';
import { runsCycle } from './written.js';
import { framedType, Frames, RecursionRefusal, type ArrayBoxes, type Field } from './frames.js';

export interface Lowered {
  readonly funcs: ReadonlyMap<string, FuncDecl>;
  readonly added: readonly FuncDecl[];
  readonly vars: readonly ModuleVarDecl[];
}

const lit = (value: number) => ({ op: 'lit', type: u32T, value }) as const;

function refuse(members: readonly FuncDecl[]): void {
  for (const f of members) {
    if (f.stage !== undefined || f.kernel === true)
      throw new RecursionRefusal(
        f.name,
        { kind: 'entry' },
        `Recursion runs through the entry "${f.name}"`,
      );
  }
  const writes = members.flatMap((f) =>
    f.params.flatMap((p, param) =>
      p.mode === 'inout' || p.builtin !== undefined ? [{ fn: f.name, param }] : [],
    ),
  );
  if (writes.length > 0) {
    const { fn, param } = writes[0]!;
    const name = members.find((f) => f.name === fn)!.params[param]!.name;
    throw new RecursionRefusal(
      fn,
      { kind: 'writes', writes },
      `Recursion in "${fn}" writes the parameter "${name}"`,
    );
  }
  for (const f of members) {
    for (const p of f.params) framedType(f.name, p.type);
    if (f.ret.kind !== 'void') framedType(f.name, f.ret);
  }
}

export function lowerGroup(
  members: readonly FuncDecl[],
  structs: ReadonlyMap<string, StructDecl>,
  fresh: (base: string) => string,
  boxes: ArrayBoxes,
  nextSite: () => number,
): Lowered {
  refuse(members);
  const frames = new Frames(fresh, boxes);
  const blocks = new Blocks(frames);
  const entry = new Map(members.map((f) => [f.name, blocks.open()]));
  const params = new Map(
    members.map((f) => [
      f.name,
      f.params.map((p) => frames.field(`_rs_p_${f.name}_${p.name}`, p.type)),
    ]),
  );
  const result = new Map(
    members
      .filter((f) => f.ret.kind !== 'void')
      .map((f) => [f.name, frames.register(`_rs_ret_${f.name}`, f.ret)]),
  );
  const group: Group = {
    members,
    names: new Set(members.map((f) => f.name)),
    frames,
    blocks,
    entry,
    params,
    result,
    structs,
    temps: new Map(),
    locals: new Set(),
    nextSite,
  };
  for (const f of members) {
    const scope = new Map<string, Field>(f.params.map((p, i) => [p.name, params.get(f.name)![i]!]));
    blocks.begin(entry.get(f.name)!);
    flatten({ group, fn: f, scopes: [scope], loops: [], used: new Map() } satisfies Ctx);
  }
  const live = blocks.reachable([...entry.values()]);
  const run = fresh('_rs_run');
  const start = fresh('_rs_entry');
  const machine: FuncDecl = {
    name: run,
    params: [{ name: start, type: u32T }],
    ret: voidT,
    body: [
      { s: 'var', name: frames.sp, type: u32T, init: lit(0) },
      { s: 'var', name: frames.pc, type: u32T, init: { op: 'param', type: u32T, name: start } },
      {
        s: 'for',
        init: { s: 'assign', target: frames.pcRef(), expr: frames.pcRef() },
        cond: { op: 'lit', type: boolT, value: true },
        update: { s: 'assign', target: frames.pcRef(), expr: frames.pcRef() },
        body: [
          {
            s: 'switch',
            scrut: frames.pcRef(),
            cases: [...live]
              .sort((a, b) => a - b)
              .map((id) => ({ values: [id], body: blocks.bodies[id]! })),
            defaultBody: [{ s: 'return' }],
          },
        ],
      },
    ],
  };
  const wrappers = new Map(
    members.map((f) => {
      const stores = f.params.map((p, i) => ({
        s: 'assign' as const,
        target: frames.at(params.get(f.name)![i]!, lit(0)),
        expr: { op: 'param' as const, type: p.type, name: p.name },
      }));
      const enter = {
        s: 'call' as const,
        expr: {
          op: 'call' as const,
          type: voidT,
          fn: run,
          args: [lit(entry.get(f.name)!)],
        },
      };
      const out =
        f.ret.kind === 'void'
          ? []
          : [
              {
                s: 'return' as const,
                expr: { op: 'varref' as const, type: f.ret, name: result.get(f.name)! },
              },
            ];
      return [f.name, { ...f, body: [...stores, enter, ...out] }] as const;
    }),
  );
  return { funcs: wrappers, added: [runsCycle(machine, members)], vars: frames.vars };
}
