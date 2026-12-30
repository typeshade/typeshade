// Implements: Rule 3.2, Rule 6.11, Rule 11.9 (docs/language-design.md; traced in reqs/).

import { LANE_LETTERS } from '../ir/lanes.js';
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../ir/index.js';
import { boolT, f32T, u32T, vec3uT, type ShaderType } from '../ir/types.js';
import type { SourceSpan } from '../ir/span.js';
import { stageOf } from '../ir/index.js';
import { reachFrom } from './stage-bindings.js';
import {
  familyIndices,
  namesInModule,
  nextFamilyIndex,
  ownNames,
  type IndexCounter,
} from './fresh-names.js';
import { moduleDeclaredNames } from '../ir/declared-names.js';
import { giveWay } from './console-buffer/own-names.js';
import { plannedNames, spellingsOf } from '../spelling-plan.js';
import type { ConsoleLog, ConsoleShape, ConsoleSite, ConsoleMethod } from '../console.js';
import { isConsoleCall } from '../ir/console-calls.js';
import { isReason, consoleShapeOf, consoleWordsOf } from './console-buffer/shape.js';
import { lit, call, member, index, wordsOfValue, structTable } from './console-buffer/words.js';
export { consoleShapeOf, consoleWordsOf } from './console-buffer/shape.js';

export const CONSOLE_NAMES = {
  binding: '_console',
  struct: '_Console',
  invocation: '_console_inv',
  reserve: '_console_reserve',
} as const;

export const CONSOLE_ENTRY_HEADER = 4;

export const DEFAULT_STORAGE_BUFFERS_PER_STAGE = 8;

export interface ConsoleNotRecorded {
  readonly span?: SourceSpan | undefined;
  readonly method: string;
  readonly reason: string;
}

export interface ConsoleBufferResult {
  readonly module: ModuleDecl;
  readonly log?: ConsoleLog;
  readonly notRecorded: readonly ConsoleNotRecorded[];
}

const wordsT: ShaderType = { kind: 'array', elem: u32T };
const NONE = 0xffffffff;
const ref = (name: string, type: ShaderType): Expr => ({ op: 'varref', type, name });
const add = (a: Expr, b: Expr): Expr => ({ op: 'binop', type: u32T, bop: '+', a, b });
const cmp = (cop: string, a: Expr, b: Expr): Expr =>
  ({ op: 'compare', type: boolT, cop, a, b }) as Expr;

const buffer = (): Expr =>
  ref(CONSOLE_NAMES.binding, { kind: 'struct', name: CONSOLE_NAMES.struct });
const words = (): Expr => member(buffer(), 'words', wordsT);
const word = (at: Expr): Expr => index(words(), at, u32T);

function reserveFn(): FuncDecl {
  const at = ref('at', u32T);
  const len = ref('len', u32T);
  const site = { op: 'param', type: u32T, name: 'site' } as Expr;
  const n = { op: 'param', type: u32T, name: 'n' } as Expr;
  const inv = ref(CONSOLE_NAMES.invocation, vec3uT);
  const cursor = member(buffer(), 'cursor', { kind: 'atomic', elem: 'u32' } as ShaderType);
  const dropped = member(buffer(), 'dropped', { kind: 'atomic', elem: 'u32' } as ShaderType);
  const body: Stmt[] = [
    { s: 'let', name: 'at', expr: call('atomicAdd', u32T, [cursor, n]) },
    { s: 'let', name: 'len', expr: call('arrayLength', u32T, [words()]) },
    {
      s: 'if',
      arms: [{ cond: cmp('<', at, len), body: [{ s: 'assign', target: word(at), expr: site }] }],
    },
    {
      s: 'if',
      arms: [
        {
          cond: {
            op: 'logical',
            type: boolT,
            lop: '||',
            a: cmp('>', n, len),
            b: cmp('>', at, { op: 'binop', type: u32T, bop: '-', a: len, b: n }),
          },
          body: [
            { s: 'call', expr: call('atomicAdd', u32T, [dropped, lit(1)]) },
            { s: 'return', expr: lit(NONE) },
          ],
        },
      ],
    },
    ...[...LANE_LETTERS].slice(0, 3).map((c, k): Stmt => ({
      s: 'assign',
      target: word(add(at, lit(k + 1))),
      expr: member(inv, c, u32T),
    })),
    { s: 'return', expr: add(at, lit(CONSOLE_ENTRY_HEADER)) },
  ];
  return {
    name: CONSOLE_NAMES.reserve,
    params: [
      { name: 'site', type: u32T },
      { name: 'n', type: u32T },
    ],
    ret: u32T,
    body,
  };
}

export function hasConsoleCall(m: ModuleDecl): boolean {
  return m.funcs.some((f) =>
    JSON.stringify(f.body, (k, v) => (k === 'declRef' ? undefined : v)).includes('"fn":"console.'),
  );
}

export function consoleBuffer(m: ModuleDecl): ConsoleBufferResult {
  structTable.current = new Map(m.structs.map((s) => [s.name, s]));
  const notRecorded: ConsoleNotRecorded[] = [];
  const entries = m.funcs.filter((f) => stageOf(f) !== undefined);
  const reach = new Map(entries.map((e) => [e.name, reachFrom(m, [e])]));
  const reachedBy = (fn: string): FuncDecl[] =>
    entries.filter((e) => reach.get(e.name)!.fns.has(fn));

  const wanted: ReadonlySet<string> = new Set(Object.values(CONSOLE_NAMES));
  const declared = moduleDeclaredNames(m);
  const taken = [...wanted].find((n) => declared.has(n));
  const used = new Set([...namesInModule(m), ...plannedNames(spellingsOf(m).wgsl)]);
  const freeName = ownNames(used);
  const renames = new Map([...wanted].map((n) => [n, freeName(n)]));
  const local = m.funcs.map((f) => giveWay(f, wanted, (n) => renames.get(n)!));
  let invocationParam: string | undefined;

  const storageCount = (e: FuncDecl): number =>
    m.bindings.filter((b) => b.space === 'storage' && reach.get(e.name)!.bindings.has(b.name))
      .length;

  const fnReason = (fn: string): string | undefined => {
    if (taken !== undefined)
      return `the module declares "${taken}", the name the console buffer takes`;
    const by = reachedBy(fn);
    const vertex = by.find((e) => stageOf(e) === 'vertex');
    if (vertex)
      return `the vertex entry "${vertex.name}" reaches it, and a vertex stage cannot write a storage buffer`;
    const full = by.find((e) => storageCount(e) >= DEFAULT_STORAGE_BUFFERS_PER_STAGE);
    if (full)
      return `"${full.name}" already binds ${storageCount(full)} storage buffers, WebGPU's default limit for a stage`;
    for (const e of by) {
      const p = e.params.find((p) => wanted.has(p.name));
      if (p)
        return `the entry "${e.name}" takes a parameter "${p.name}", a name the console buffer takes`;
    }
    if (by.length === 0) return 'no entry reaches it';
    return undefined;
  };

  const sites: ConsoleSite[] = [];
  const recordedIn = new Set<string>();
  const temps: IndexCounter = {
    n: 0,
    used: familyIndices(/^_console_(\d+)(?:_\d+)?$/, [...used, ...renames.values()]),
  };

  const lowerCall = (
    c: Extract<Expr, { op: 'call' }>,
    span: SourceSpan | undefined,
    fnReasonText: string | undefined,
  ): Stmt[] | undefined => {
    const method = c.fn.slice('console.'.length) as ConsoleMethod;
    const at = span ?? c.span;
    if (fnReasonText !== undefined) {
      notRecorded.push({ span: at, method, reason: fnReasonText });
      return undefined;
    }
    const shapes: ConsoleShape[] = [];
    for (const a of c.args) {
      const s = consoleShapeOf(a.type, structTable.current);
      if (isReason(s)) {
        notRecorded.push({ span: at, method, reason: s.reason });
        return undefined;
      }
      shapes.push(s);
    }
    const id = sites.length;
    const valueWords = shapes.reduce((n, s) => n + consoleWordsOf(s), 0);
    sites.push({
      method,
      ...(at !== undefined ? { span: at } : {}),
      args: (c.labels ?? c.args.map((_, k) => k)).map((l) =>
        typeof l === 'string' ? { label: l } : { shape: shapes[l]! },
      ),
      words: CONSOLE_ENTRY_HEADER + valueWords,
    });
    const k = nextFamilyIndex(temps);
    const out: Stmt[] = [];
    const values = c.args.map((a, i): Expr => {
      const name = `_console_${k}_${i}`;
      out.push({ s: 'let', name, expr: a });
      return ref(name, a.type);
    });
    const start = `_console_${k}`;
    out.push({
      s: 'let',
      name: start,
      expr: call(CONSOLE_NAMES.reserve, u32T, [lit(id), lit(CONSOLE_ENTRY_HEADER + valueWords)]),
    });
    const stores: Stmt[] = [];
    let off = 0;
    values.forEach((v, i) => {
      for (const w of wordsOfValue(v, shapes[i]!)) {
        stores.push({ s: 'assign', target: word(add(ref(start, u32T), lit(off))), expr: w });
        off++;
      }
    });
    out.push({
      s: 'if',
      arms: [{ cond: cmp('!=', ref(start, u32T), lit(NONE)), body: stores }],
    });
    return out;
  };

  const lowerBody = (body: readonly Stmt[], reason: string | undefined, fn: string): Stmt[] =>
    body.flatMap((s): Stmt[] => {
      if (s.s === 'call' && s.expr.op === 'call' && isConsoleCall(s.expr)) {
        const lowered = lowerCall(s.expr, s.span, reason);
        if (lowered === undefined) return [s];
        recordedIn.add(fn);
        return lowered;
      }
      switch (s.s) {
        case 'if':
          return [
            {
              ...s,
              arms: s.arms.map((a) => ({ cond: a.cond, body: lowerBody(a.body, reason, fn) })),
              ...(s.elseBody ? { elseBody: lowerBody(s.elseBody, reason, fn) } : {}),
            },
          ];
        case 'for':
          return [{ ...s, body: lowerBody(s.body, reason, fn) }];
        case 'switch':
          return [
            {
              ...s,
              cases: s.cases.map((c) => ({
                values: c.values,
                body: lowerBody(c.body, reason, fn),
              })),
              ...(s.defaultBody ? { defaultBody: lowerBody(s.defaultBody, reason, fn) } : {}),
            },
          ];
        default:
          return [s];
      }
    });

  let funcs = local.map((f) => {
    const hasConsole = JSON.stringify(f.body, (k, v) => (k === 'declRef' ? undefined : v)).includes(
      '"fn":"console.',
    );
    if (!hasConsole) return f;
    return { ...f, body: lowerBody(f.body, fnReason(f.name), f.name) };
  });

  if (sites.length === 0) return { module: m, notRecorded };

  funcs = funcs.map((f) => {
    const stage = stageOf(f);
    if (stage !== 'compute' && stage !== 'fragment') return f;
    if (![...recordedIn].some((fn) => reach.get(f.name)!.fns.has(fn))) return f;
    const builtin = stage === 'compute' ? 'global_invocation_id' : 'position';
    let params = f.params;
    let source: Expr | undefined;
    const own = f.params.find((p) => p.builtin === builtin);
    if (own) source = { op: 'param', type: own.type, name: own.name } as Expr;
    for (const p of f.params) {
      if (source || p.type.kind !== 'struct') continue;
      const field = structTable.current.get(p.type.name)?.fields.find((x) => x.builtin === builtin);
      if (field)
        source = member(
          { op: 'param', type: p.type, name: p.name } as Expr,
          field.name,
          field.type,
        );
    }
    if (!source) {
      const type: ShaderType = stage === 'compute' ? vec3uT : { kind: 'vec', n: 4, elem: 'f32' };
      const name = (invocationParam ??= freeName('_console_id'));
      params = [...f.params, { name, type, builtin }];
      source = { op: 'param', type, name } as Expr;
    }
    const inv: Expr =
      stage === 'compute'
        ? source
        : {
            op: 'construct',
            type: vec3uT,
            args: [
              call('u32', u32T, [member(source, 'x', f32T)]),
              call('u32', u32T, [member(source, 'y', f32T)]),
              lit(0),
            ],
          };
    return {
      ...f,
      params,
      body: [{ s: 'assign', target: ref(CONSOLE_NAMES.invocation, vec3uT), expr: inv }, ...f.body],
    };
  });

  const g0 = m.bindings.filter((b) => b.group === 0);
  const binding = g0.length ? Math.max(...g0.map((b) => b.binding)) + 1 : 0;
  const module: ModuleDecl = {
    ...m,
    structs: [
      ...m.structs,
      {
        name: CONSOLE_NAMES.struct,
        fields: [
          { name: 'cursor', type: { kind: 'atomic', elem: 'u32' } as ShaderType },
          { name: 'dropped', type: { kind: 'atomic', elem: 'u32' } as ShaderType },
          { name: 'words', type: wordsT },
        ],
      },
    ],
    bindings: [
      ...m.bindings,
      {
        group: 0,
        binding,
        name: CONSOLE_NAMES.binding,
        space: 'storage',
        access: 'read_write',
        type: { kind: 'struct', name: CONSOLE_NAMES.struct },
      },
    ],
    vars: [...(m.vars ?? []), { name: CONSOLE_NAMES.invocation, space: 'private', type: vec3uT }],
    funcs: [reserveFn(), ...funcs],
  };
  return { module, log: { group: 0, binding, sites }, notRecorded };
}
