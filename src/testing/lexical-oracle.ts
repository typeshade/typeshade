import { ScriptTarget, type Node } from "typescript/ast";
import {
  isBlock,
  isCallExpression,
  isCaseClause,
  isDefaultClause,
  isForOfStatement,
  isForStatement,
  isFunctionLike,
  isPropertyAccessExpression,
} from "typescript/ast/is";
import { compile } from "../compiler/ts/compile.js";
import { withSharedApi } from "../compiler/ts/program/session.js";
import { parseSourceFile } from "../compiler/ts/program/source-file.js";
import type { CpuValue } from "../core/cpu-runtime.js";
import { startDebugSession } from "../debug/session.js";
import type { DebugSession } from "../debug/session/types.js";
import { localReads } from "./debug-reads.js";
import { NAMES, UNIFORMS, type ShadowedProgram } from "./shadowed-programs.js";

export interface Verdict {
  readonly refused: boolean;
  readonly checked: number;
  readonly wrong: readonly string[];
}

type Seen = ReadonlyMap<string, unknown>;

interface Hook {
  readonly reads: readonly string[];
  readonly loop: boolean;
  readonly hits: Seen[];
}

interface Pause {
  readonly start: number;
  readonly line: number;
  readonly answers: readonly (readonly (CpuValue | undefined)[])[];
}

const PAUSES = 4000;

const same = (a: unknown, b: unknown): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

function loops(at: Node): boolean {
  if (isFunctionLike(at) || isBlock(at)) return false;
  if (isForStatement(at) || isForOfStatement(at)) return true;
  if (isCallExpression(at) && isPropertyAccessExpression(at.expression))
    return true;
  return at.forEachChild((child) => loops(child) || undefined) === true;
}

interface Ran {
  readonly hooks: Map<number, Hook>;
  readonly ended: unknown;
}

function javascript(source: string, args: readonly unknown[]): Ran {
  const file = parseSourceFile("x.ts", source);
  const hooks = new Map<number, Hook>();
  const inserts: [number, string][] = [];
  const getters = `{${NAMES.map((n) => `${n}: () => ${n}`).join(", ")}}`;
  const walk = (at: Node): void => {
    if (isBlock(at) || isCaseClause(at) || isDefaultClause(at))
      for (const statement of at.statements) {
        const start = statement.getStart(file);
        const reads = localReads(file, statement);
        hooks.set(start, { reads, loop: loops(statement), hits: [] });
        inserts.push([start, `__hit(${String(start)}, ${getters});`]);
      }
    at.forEachChild(walk);
  };
  walk(file);
  let hooked = source;
  for (const [at, text] of inserts.sort((a, b) => b[0] - a[0]))
    hooked = hooked.slice(0, at) + text + hooked.slice(at);
  const typed = hooked
    .replace(/declare const (\w+): uniform<f32>;/g, "const $1 = __u.$1;")
    .replace(/export /g, "");
  const compilerOptions = { target: ScriptTarget.ES2022 };
  const script = withSharedApi((api) =>
    api.transpileModule(typed, { compilerOptions }),
  ).outputText;
  const hit = (at: number, read: Record<string, () => unknown>): void => {
    const seen = new Map<string, unknown>();
    for (const name of NAMES) {
      try {
        const value = read[name]!();
        if (typeof value !== "function") seen.set(name, value);
      } catch {
        seen.delete(name);
      }
    }
    hooks.get(at)!.hits.push(seen);
  };
  const run = new Function(
    "__hit",
    "__u",
    "f32",
    "i32",
    "__args",
    `${script}\nreturn k(...__args);`,
  ) as (...all: unknown[]) => unknown;
  const given = structuredClone(args);
  const result = run(hit, UNIFORMS, Number, Math.trunc, given);
  return { hooks, ended: [result, given] };
}

function watched(session: DebugSession, name: string): CpuValue | undefined {
  try {
    return session.evaluate(name).value;
  } catch {
    return undefined;
  }
}

export function judge(program: ShadowedProgram): Verdict {
  const source = `"use typeshade";\n${program.source}`;
  const { module, diagnostics } = compile(source);
  if (diagnostics.some((d) => d.category === "error")) {
    return { refused: true, checked: 0, wrong: [] };
  }
  const { hooks, ended } = javascript(source, program.args);
  const given = structuredClone(program.args) as CpuValue[];
  const session = startDebugSession(module, "k", given, {
    bindings: UNIFORMS,
    precision: "f64",
    stopOnEntry: true,
  });
  const pauses: Pause[] = [];
  for (let i = 0; session.pause && i < PAUSES; i++, session.stepIn()) {
    const { start, line } = session.pause.span;
    const listed = session.pause.frames[0]!.locals;
    const answers = NAMES.map((name) => [
      watched(session, name),
      listed.get(name),
    ]);
    pauses.push({ start, line, answers });
  }
  const { checked, wrong } = compare(hooks, pauses);
  const got = [session.result, given];
  if (!session.pause && !same(got, ended))
    wrong.push(
      `at the end: JavaScript ${JSON.stringify(ended)}, debugger ${JSON.stringify(got)}`,
    );
  return { refused: false, checked, wrong };
}

function compare(hooks: ReadonlyMap<number, Hook>, pauses: readonly Pause[]) {
  const total = new Map<number, number>();
  for (const { start } of pauses) total.set(start, (total.get(start) ?? 0) + 1);
  const passed = new Map<number, number>();
  const wrong: string[] = [];
  let checked = 0;
  for (const { start, line, answers } of pauses) {
    const hook = hooks.get(start);
    if (hook === undefined || hook.loop) continue;
    const index = passed.get(start) ?? 0;
    passed.set(start, index + 1);
    const each = total.get(start)! / hook.hits.length;
    if (!Number.isInteger(each)) {
      const counts = `${String(total.get(start))} pauses over ${String(hook.hits.length)} runs`;
      wrong.push(`line ${String(line)}: ${counts}`);
      continue;
    }
    const expected = hook.hits[Math.floor(index / each)]!;
    NAMES.forEach((name, at) => {
      const truth = expected.get(name);
      const given = answers[at]!.filter((v) => v !== undefined);
      const read = truth !== undefined && hook.reads.includes(name);
      if (given.some((v) => !same(v, truth)) || (read && given.length < 2)) {
        const got = `JavaScript ${String(truth)}, pause ${JSON.stringify(given)}`;
        wrong.push(`line ${String(line)} ${name}: ${got}`);
      } else if (read) checked++;
    });
  }
  return { checked, wrong };
}
