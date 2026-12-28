// Verifies: Rule 3.2
import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SHADE_FILES } from '../../../examples/_example-file.js';
import { compile } from '../../compiler/ts/compile.js';
import { parseSourceFile } from '../../compiler/ts/program/source-file.js';
import { startDebugSession } from '../../debug/session.js';
import { localReads, statementAt } from '../../testing/debug-reads.js';
import type { CpuValue } from '../cpu-runtime.js';
import { declaredTypes } from '../debug/interp/declared-types.js';
import { validateForCpu } from '../passes/host-lowering.js';
import { autoVars } from '../passes/opt/index.js';
import { froundF32 } from '../passes/precision.js';
import type { ModuleDecl } from './nodes.js';
import type { ShaderType } from './types.js';
import { allScopedNames, scopedNamesOf } from './scoped-names.js';

const EXAMPLES = join(import.meta.dirname, '../../../examples');

const read = (path: string): string | undefined => {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return undefined;
  }
};

function unheld(module: ModuleDecl): {
  readonly seen: number;
  readonly missing: string[];
} {
  const m = froundF32(autoVars(validateForCpu(module)));
  const shared = new Set([...m.bindings, ...(m.vars ?? [])].map((b) => b.name));
  const missing: string[] = [];
  let seen = 0;
  for (const f of m.funcs) {
    const held = declaredTypes(f);
    for (const n of allScopedNames([f])) {
      if (n.ir === undefined) continue;
      seen++;
      if (!held.has(n.ir) && !shared.has(n.ir)) missing.push(`${f.name}: ${n.source} -> ${n.ir}`);
    }
  }
  return { seen, missing };
}

describe('every IR name in a scoped-name table survives the debugger passes (Rule 3.2)', () => {
  it('holds over the example corpus', () => {
    let seen = 0;
    const missing: string[] = [];
    for (const file of SHADE_FILES.values()) {
      const path = join(EXAMPLES, file);
      const r = compile(read(path)!, { fileName: path, readDocument: read });
      const found = unheld(r.module);
      seen += found.seen;
      missing.push(...found.missing.map((line) => `${file} ${line}`));
    }
    expect(missing).toEqual([]);
    expect(seen).toBeGreaterThan(1000);
  }, 120_000);

  it('holds over a linked program, and its spans name the files they were written in', () => {
    const util = `"use typeshade";
export function half(x: f32): f32 {
  let h = x;
  {
    let h = x * 0.5;
    return h;
  }
}`;
    const main = `"use typeshade";
import { half } from "../lib/util";
export function f(a: f32): f32 {
  const b = half(a);
  return b;
}`;
    const r = compile(main, {
      fileName: 'app/main.ts',
      readDocument: (f) => (f === 'lib/util.ts' ? util : undefined),
    });
    expect(unheld(r.module).missing).toEqual([]);
    const files = new Set(allScopedNames(r.module.funcs).map((n) => `${n.source}@${n.span.file}`));
    expect([...files].sort()).toEqual([
      'a@app/main.ts',
      'b@app/main.ts',
      'h@lib/util.ts',
      'x@lib/util.ts',
    ]);
  });
});

function sample(t: ShaderType, module: ModuleDecl): CpuValue {
  switch (t.kind) {
    case 'scalar':
      return t.scalar === 'bool' ? true : 2;
    case 'vec':
      return Array.from({ length: t.n }, (_, i) => i + 1);
    case 'mat':
      return Array.from({ length: t.cols * t.rows }, (_, i) => i + 1);
    case 'array':
      return Array.from({ length: Math.min(t.size ?? 3, 16) }, () =>
        sample(t.elem, module),
      ) as unknown as CpuValue;
    case 'struct': {
      const fields = module.structs.find((s) => s.name === t.name)?.fields ?? [];
      return Object.fromEntries(fields.map((f) => [f.name, sample(f.type, module)]));
    }
    default:
      return 0;
  }
}

function unlisted(source: string, fileName: string): { reads: number; missing: string[] } {
  const { module } = compile(source, { fileName, readDocument: read });
  const file = parseSourceFile(fileName, source);
  const missing = new Set<string>();
  let reads = 0;
  for (const entry of module.funcs) {
    const args = entry.params.map((p) => sample(p.type, module));
    const bindings = Object.fromEntries(
      module.bindings.map((b) => [b.name, sample(b.type, module)]),
    );
    try {
      const s = startDebugSession(module, entry.name, args, {
        bindings,
        gpuStubs: true,
        stopOnEntry: true,
      });
      for (let i = 0; s.pause && i < 150; i++, s.stepIn()) {
        for (const frame of s.pause.frames) {
          const decl = module.funcs.find((f) => f.name === frame.fnName);
          if (decl === undefined || scopedNamesOf(decl) === undefined) continue;
          const span = frame.span;
          if (span === undefined || span.file !== fileName) continue;
          const statement = statementAt(file, span);
          if (statement === undefined) continue;
          for (const name of localReads(file, statement)) {
            reads++;
            if (!frame.locals.has(name) || !frame.localTypes.has(name))
              missing.add(`${frame.fnName} ${String(span.line)}:${String(span.character)} ${name}`);
          }
        }
      }
    } catch {
      continue;
    }
  }
  return { reads, missing: [...missing] };
}

const INLINED = [
  `export function k(a: array<f32>, out: array<f32>): void {
  const g = (u: f32, j: i32): void => { const t = u * 2.; out[j] += t; };
  a.forEach((v, i) => { a.forEach(g); out[i] += v; });
}`,
  `export function k(a: array<f32>, out: array<f32>): void {
  const g = (u: f32, j: i32): void => { const t = u * 2.; out[j] += t; };
  a.forEach(g);
  a.forEach((v, i) => { out.forEach(g); });
}`,
  `export function k(a: array<f32>, out: array<f32>): void {
  const g = (u: f32, j: i32): void => { const t = u * x; out[j] += t; };
  const x = 3.;
  a.forEach(g);
}`,
  `export function k(a: array<f32>, out: array<f32>): void {
  let t = 100.;
  const h = (u: f32, j: i32): void => { const w = u + t; out[j] += w; };
  const g = (v: f32, i: i32): void => {
    let t = v + 1.;
    a.forEach(h);
    out[i] += t;
  };
  a.forEach(g);
}`,
  `export function k(a: array<f32>, out: array<f32>): void {
  const g = (acc: f32, v: f32): f32 => {
    let r = acc + v;
    const h = (u: f32): void => { out[0] += u + r; };
    a.forEach(h);
    return r;
  };
  const s = a.reduce(g, 0.);
  out[0] += s;
}`,
];

describe('a pause lists every local that its statement reads (Rule 3.2)', () => {
  it('holds over the example corpus and over callbacks written into kernel loops', () => {
    const programs: [string, string][] = [
      ...[...SHADE_FILES.values()].map((f): [string, string] => [
        join(EXAMPLES, f),
        read(join(EXAMPLES, f))!,
      ]),
      ...INLINED.map((body, i): [string, string] => [
        `inlined-${String(i)}.shade.ts`,
        `"use typeshade";\n${body}`,
      ]),
    ];
    let reads = 0;
    const missing: string[] = [];
    for (const [path, source] of programs) {
      const found = unlisted(source, path);
      reads += found.reads;
      missing.push(...found.missing.map((line) => `${path} ${line}`));
    }
    expect(missing).toEqual([]);
    expect(reads).toBeGreaterThan(2000);
  }, 240_000);
});
