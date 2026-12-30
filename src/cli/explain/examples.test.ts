import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { renderPart } from '../../compiler/ts/render-part.js';
import { emitGlslEntries } from '../../core/backends/glsl.js';
import { emitModule } from '../../core/backends/wgsl.js';
import { explainModule } from '../../core/explain/explain.js';
import { operationOf, type OperationKind } from '../../core/explain/operations.js';
import { wgslPrograms } from '../../core/explain/targets.js';
import { turnsOf } from '../../core/explain/turns.js';
import { isBuiltinCall } from '../../core/builtin-ids.js';
import type { Expr, FuncDecl, Stmt } from '../../core/ir/index.js';
import { eachStmtExpr, mapChildren } from '../../core/ir/visit.js';
import { fnWrites } from '../../core/passes/effects.js';
import { intConsts } from '../../core/passes/opt/unroll.js';
import { recordingInlinedCalls } from '../../core/explain/inlined.js';
import { markOrigins } from '../../core/explain/origins.js';
import { ownersIn } from '../../core/explain/owners.js';
import { stageOf, type ModuleDecl } from '../../core/ir/index.js';
import { functionsOf, wgslFunctionsOf } from '../../testing/emitted-functions.js';
import { readsObserved } from '../../testing/observed-reads.js';
import { emittedLoops, type EmittedLoop } from '../../testing/emitted-loops.js';
import { namesFrom } from '../../compiler/explain/names.js';
import {
  fileRecord,
  type LoopRow,
  type TargetRecord,
  type TargetTable,
} from '../../compiler/explain/report.js';
import { compareText } from '../../compiler/explain/text-compare.js';
import { explainText } from '../../compiler/explain/text.js';

const EXAMPLES = fileURLToPath(new URL('../../../examples/', import.meta.url));

const read = (path: string): string | undefined =>
  existsSync(path) && statSync(path).isFile() ? readFileSync(path, 'utf8') : undefined;

function shaderFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return shaderFiles(path);
    return entry.name.endsWith('.shade.ts') ? [path] : [];
  });
}

const glslTexts = (m: ModuleDecl, names: readonly { stage: string; name: string }[]) => {
  const drawn = names.flatMap(({ stage, name }) =>
    stage === 'vertex' || stage === 'fragment' ? [{ stage, name } as const] : [],
  );
  if (drawn.length === 0) return new Map<string, string | Error>();
  const { programs } = emitGlslEntries(renderPart(m), drawn);
  return new Map(drawn.map(({ name }, i) => [name, programs[i]!]));
};

const sources = new Map<string, string>();
const readSource = (path: string): string | undefined => {
  const text = read(path);
  if (text !== undefined) sources.set(relative(EXAMPLES, path), text);
  return text;
};

const nameOf = namesFrom(read);

type Totals = Record<OperationKind, number>;

function turnByTurn(
  module: ModuleDecl,
  entry: FuncDecl,
  turnsInSource: (s: Stmt) => number,
): Totals {
  const writes = fnWrites(module);
  const consts = intConsts(module);
  const functions = new Map(module.funcs.map((f) => [f.name, f]));
  const totals: Totals = { mathCalls: 0, arithmetic: 0 };
  const node = (n: Expr | Stmt): void => {
    const kind = operationOf(n);
    if (kind !== undefined) totals[kind]++;
  };
  const expr = (e: Expr): void => {
    if (e.op === 'call' && e.fn.startsWith('console.')) return;
    node(e);
    mapChildren(e, (c) => {
      expr(c);
      return c;
    });
    if (e.op !== 'call' || isBuiltinCall(e) || e.host === true) return;
    functions.get(e.fn)?.body.forEach(stmt);
  };
  const stmt = (s: Stmt): void => {
    node(s);
    if (s.s !== 'for') {
      eachStmtExpr(s, expr, stmt);
      return;
    }
    const counted = turnsOf(s, writes, consts);
    const turns = typeof counted === 'number' ? counted : turnsInSource(s);
    stmt(s.init);
    for (let turn = 0; turn < Math.max(turns, 0) || (turns < 0 && turn === 0); turn++) {
      expr(s.cond);
      s.body.forEach(stmt);
      stmt(s.update);
    }
    if (turns >= 0) expr(s.cond);
  };
  entry.body.forEach(stmt);
  return totals;
}

const explainedFiles = shaderFiles(EXAMPLES).map((path) => {
  const file = relative(EXAMPLES, path);
  const { module, wgsl } = compile(readSource(path)!, {
    fileName: path,
    readDocument: readSource,
  });
  const cost = explainModule(module, renderPart);
  const names = cost.entries.map((e) => ({ stage: e.stage, name: e.decl.name }));
  const program = markOrigins(module);
  const { lowered: recorded } = recordingInlinedCalls(program, ownersIn(program), () => ({
    wgsl: emitModule(program.module),
    glsl: glslTexts(program.module, names),
  }));
  return {
    file,
    module,
    names,
    cost,
    record: fileRecord(file, cost, nameOf, (p) => relative(EXAMPLES, p)),
    wgsl: wgsl!,
    glsl: glslTexts(module, names),
    recorded,
  };
});

interface Checked {
  readonly where: string;
  readonly table: TargetTable;
  readonly rows: readonly LoopRow[];
  readonly functions: readonly string[];
  readonly emitted: readonly EmittedLoop[];
}

const tableOf = (t: TargetRecord): TargetTable | undefined => ('loops' in t ? t : undefined);

const checked: readonly Checked[] = explainedFiles.flatMap(({ file, names, record, wgsl, glsl }) =>
  record.entries.flatMap((entry, i) => {
    const { name } = names[i]!;
    const glslText = glsl.get(name);
    const texts = [
      ['WGSL', tableOf(entry.wgsl), wgsl, () => wgslFunctionsOf(wgsl, name)],
      ['GLSL', tableOf(entry.glsl), glslText, () => functionsOf(String(glslText))],
    ] as const;
    return texts.flatMap(([target, table, program, textsOf]) => {
      if (table === undefined || typeof program !== 'string') return [];
      const functions = textsOf();
      return [
        {
          where: `${file} ${name} ${target}`,
          table,
          rows: table.loops,
          functions,
          emitted: emittedLoops(functions.join('\n'), program),
        },
      ];
    });
  }),
);

function without(all: readonly number[], taken: readonly number[]): number[] {
  const left = [...all];
  for (const n of taken) {
    const at = left.indexOf(n);
    if (at >= 0) left.splice(at, 1);
  }
  return left;
}

describe('the report of each example', () => {
  it('gives rows that add up to the operations of each target', () => {
    for (const { where, table } of checked)
      for (const kind of ['mathCalls', 'arithmetic'] as const) {
        const inRows = table.functions.reduce(
          (n, f) => n + f.operations[kind].value!,
          table.noSourceLineOperations[kind].value!,
        );
        expect({ where, kind, inRows }).toEqual({
          where,
          kind,
          inRows: table.operations[kind].value!,
        });
      }
  });

  it('counts the operations of each WGSL entry as a walk that runs each turn counts them', () => {
    let counted = 0;
    for (const { file, module, record } of explainedFiles) {
      const program = markOrigins(module);
      const programs = wgslPrograms(program, ownersIn(program));
      const entries = program.module.funcs.filter((f) => stageOf(f) !== undefined);
      for (const [i, entry] of entries.entries()) {
        const target = programs(entry);
        const table = record.entries[i]!.wgsl;
        if (!('module' in target) || !('loops' in table)) continue;
        const inSource = (s: Stmt): number => {
          const turns = program.loopOf(s)?.turns;
          return typeof turns === 'number' ? turns : -1;
        };
        const { mathCalls, arithmetic } = table.operations;
        expect({ file, ...turnByTurn(target.module, target.entry, inSource) }).toEqual({
          file,
          mathCalls: mathCalls.value!,
          arithmetic: arithmetic.value!,
        });
        counted++;
      }
    }
    expect(counted).toBeGreaterThan(130);
  });

  it('reads each example, and its marks and its record of inlined calls change no emitted byte', () => {
    expect(explainedFiles.length).toBeGreaterThan(120);
    for (const { file, wgsl, glsl, recorded } of explainedFiles) {
      expect(recorded.wgsl === wgsl, `WGSL of ${file}`).toBe(true);
      expect([...recorded.glsl].map(String), file).toEqual([...glsl].map(String));
    }
  });

  it('gives rows that add up to the length of the emitted text of the functions', () => {
    const lengths = (texts: readonly string[]): number => texts.reduce((n, t) => n + t.length, 0);
    for (const { where, table, functions } of checked) {
      const inRows = table.functions.reduce((n, f) => n + f.characters, table.noSourceLine);
      expect({ where, inRows, characters: table.characters }).toEqual({
        where,
        inRows: lengths(functions),
        characters: lengths(functions),
      });
      expect(table.noSourceLine, where).toBeGreaterThanOrEqual(0);
    }
    expect(checked.length).toBeGreaterThan(270);
  });

  it('gives no negative number, and characters to each function that is in the text', () => {
    for (const { where, table, functions } of checked) {
      const { characters, noSourceLine } = table;
      const inTheText = table.functions.filter((f) => f.emittedFunctions > 0);
      const numbers = table.functions.flatMap((f) => [
        f.characters,
        f.emittedFunctions,
        f.callSitesInlined,
      ]);
      expect(Math.min(characters, noSourceLine, ...numbers), where).toBeGreaterThanOrEqual(0);
      expect(
        inTheText.filter((f) => f.characters === 0),
        where,
      ).toEqual([]);
      const emitted = inTheText.reduce((n, f) => n + f.emittedFunctions, 0);
      expect(functions.length, where).toBeGreaterThanOrEqual(emitted);
    }
  });

  it('gives two bounds of the texture reads, and a reason for each that is unknown', () => {
    for (const { where, table } of checked) {
      const { atLeast, atMost, unknown } = table.textureReads;
      expect(atLeast, where).toBeGreaterThanOrEqual(0);
      expect(atMost ?? Infinity, where).toBeGreaterThanOrEqual(atLeast);
      expect(atMost === null, where).toBe(unknown.length > 0);
    }
  });

  it('holds the reads that the CPU makes between the bounds', () => {
    const ran = { entries: 0, withReads: 0 };
    const notRun: string[] = [];
    for (const { file, module, cost } of explainedFiles)
      for (const { decl, wgsl, glsl } of cost.entries)
        for (const [target, t] of [
          ['wgsl', wgsl],
          ['glsl', glsl],
        ] as const) {
          if (!('loops' in t)) continue;
          const { atLeast, atMost } = t.textureReads;
          let seen: readonly number[];
          try {
            seen = readsObserved(module, decl.name, target, 3);
          } catch (e) {
            notRun.push((e as Error).message);
            continue;
          }
          ran.entries++;
          if (atMost.value !== 0) ran.withReads++;
          for (const n of seen) {
            expect(n, `${file} ${decl.name} ${target}`).toBeGreaterThanOrEqual(atLeast);
            expect(n, `${file} ${decl.name} ${target}`).toBeLessThanOrEqual(
              atMost.value ?? Infinity,
            );
          }
        }
    expect(
      notRun.filter((m) => !/Barrier\(\) waits|missing capabilities/.test(m)),
      'why an entry did not run',
    ).toEqual([]);
    expect(ran.entries).toBeGreaterThan(300);
    expect(ran.withReads).toBeGreaterThan(35);
  }, 90_000);

  it('leaves text with the function around it, because a mark changes the text, at four places', () => {
    const left = explainedFiles.flatMap(({ file, cost }) =>
      cost.entries.flatMap((e) =>
        (['wgsl', 'glsl'] as const).flatMap((target) => {
          const t = e[target];
          return 'loops' in t && t.unmarked > 0 ? [[file, target, t.unmarked] as const] : [];
        }),
      ),
    );
    expect(left).toEqual([
      ['gallery/capsule-corp-namek-class/capsule-corp-namek-class.shade.ts', 'wgsl', 4],
    ]);
  });

  it('lists the functions by their characters, most first', () => {
    for (const { where, table } of checked) {
      const sizes = table.functions.map((f) => f.characters);
      expect(sizes, where).toEqual([...sizes].sort((a, b) => b - a));
    }
  });

  it('counts each loop of the emitted text, and no other', () => {
    const copies = (rows: readonly LoopRow[]): number => rows.reduce((n, r) => n + r.copies, 0);
    expect(checked.map((c) => [c.where, copies(c.rows)])).toEqual(
      checked.map((c) => [c.where, c.emitted.length]),
    );
    expect(checked.reduce((n, c) => n + c.emitted.length, 0)).toBeGreaterThan(90);
  });

  it('gives the turns that the header of each emitted loop makes when it runs', () => {
    let ran = 0;
    for (const { where, rows, emitted } of checked) {
      const kept = rows.flatMap((r) => Array.from({ length: r.copies }, () => r.turns));
      const known = kept.filter((n) => n !== null);
      const made = emitted.flatMap((l) => (l.turns === undefined ? [] : [l.turns]));
      ran += made.length;
      expect({ where, notReported: without(made, known) }).toEqual({ where, notReported: [] });
      expect({ where, notEmitted: without(known, made) }).toEqual({ where, notEmitted: [] });
    }
    expect(ran).toBeGreaterThan(80);
  });

  it('points at a loop of the source, and gives a reason for each unknown and each loop that stays', () => {
    for (const { where, rows } of checked)
      for (const row of rows) {
        const line = sources.get(row.file)!.split('\n')[row.line - 1]!;
        if (!row.byCompiler) expect(line, where).toMatch(/\b(?:for|while)\b/);
        expect(row.why === null, where).toBe(row.form !== 'loop' && row.form !== 'in-recursion');
        expect(row.unknown.length > 0, where).toBe(
          row.turns === null || row.atMostInOneRun === null,
        );
      }
  });

  it('names only what the source names', () => {
    const vocabulary = /^(?:new|get|set|arrow|function|class|line|\d+)$/;
    for (const { file, record } of explainedFiles)
      for (const e of record.entries)
        for (const f of 'functions' in e.wgsl ? e.wgsl.functions : []) {
          const words = f.name.split(/\W+/).filter((w) => w !== '' && !vocabulary.test(w));
          const text = sources.get(f.file)!;
          for (const w of words)
            expect(text, `${file}: ${f.name}`).toMatch(new RegExp(`\\b${w}\\b`));
          const line = text.split('\n')[f.line - 1]!;
          const last = f.name.startsWith('new ') ? '(?:constructor|class)' : (words.at(-1) ?? '=>');
          expect(line, `${file}: ${f.name}`).toMatch(new RegExp(last));
        }
  });

  it('prints no name that the compiler made', () => {
    const declared = /\b(?:fn|var|let|const|struct)\b(?:<[^>]*>)? (\w+)/g;
    for (const { file, module, record, wgsl } of explainedFiles) {
      const own = [...sources.values()].join('\n');
      const written = new Set(own.match(/\w+/g));
      const made = [
        ...module.funcs.map((f) => f.name),
        ...[...wgsl.matchAll(declared)].map((m) => m[1]!),
      ];
      const generated = new Set(made.filter((n) => !written.has(n)));
      const same = compareText(record, structuredClone(record), 'before.json');
      expect({ file, moved: same.includes('->') || same.includes('fs, @') }).toEqual({
        file,
        moved: false,
      });
      if (record.entries.length > 0) expect(same).toContain('no number of WGSL or GLSL changed: ');
      const printed = new Set(explainText(record, Infinity).match(/\w+/g));
      expect({ file, names: [...printed].filter((w) => generated.has(w)) }).toEqual({
        file,
        names: [],
      });
    }
  });
});
