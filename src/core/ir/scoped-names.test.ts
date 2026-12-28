// Verifies: Rule 3.2
import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SHADE_FILES } from '../../../examples/_example-file.js';
import { compile } from '../../compiler/ts/compile.js';
import { declaredTypes } from '../debug/interp/declared-types.js';
import { validateForCpu } from '../passes/host-lowering.js';
import { autoVars } from '../passes/opt/index.js';
import { froundF32 } from '../passes/precision.js';
import type { ModuleDecl } from './nodes.js';
import { allScopedNames } from './scoped-names.js';

const EXAMPLES = join(import.meta.dirname, '../../../examples');

const read = (path: string): string | undefined => {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return undefined;
  }
};

function unheld(module: ModuleDecl): { readonly seen: number; readonly missing: string[] } {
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
