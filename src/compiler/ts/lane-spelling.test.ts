import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import { lowerForGlsl } from '../../core/backends/glsl/lowering.js';
import { wgslBackend } from '../../core/backends/wgsl.js';
import { lowerForBackend } from '../../core/emit.js';
import { isCanonicalLane, isSwizzle } from '../../core/ir/lanes.js';
import type { ModuleDecl } from '../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../core/ir/visit.js';
import { bothTake } from '../../testing/both-halves.js';
import { compile } from './compile.js';

const EXAMPLES = fileURLToPath(new URL('../../../examples/', import.meta.url));

const read = (path: string): string | undefined =>
  existsSync(path) && statSync(path).isFile() ? readFileSync(path, 'utf8') : undefined;

const programs = readdirSync(EXAMPLES, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.shade.ts') && !file.includes('node_modules'))
  .sort();

function lanesIn(m: ModuleDecl): { swizzles: number; other: string[] } {
  let swizzles = 0;
  const other: string[] = [];
  for (const f of m.funcs)
    for (const s of f.body)
      eachStmtExpr(s, (root) =>
        eachExpr(root, (e) => {
          if (isSwizzle(e)) swizzles++;
          if (e.op === 'member' && !isCanonicalLane(e)) other.push(`${f.name}: .${e.field}`);
        }),
      );
  return { swizzles, other };
}

const SPELLED = ['vec4', 'vec4f64'].map(
  (type) => `"use typeshade";
interface S { c: ${type} }
let kept: ${type};
function pick(v: ${type}): ${type} { return v.abgr; }
export function f(v: ${type}, i: i32): ${type} {
  let s: S = { c: v.bgra };
  const c = v.abgr;
  const { r, g } = c.bgr;
  let n = pick(s.c.wzyx.rgba);
  s.c.bgr.r = r + c.rgb.b;
  n.gr[1] += g;
  n.ab[i] = c.bgr[0];
  n.wzy.xy = s.c.bg.gr;
  kept.rgb.g = n.zyx.zyx.r;
  return n.rgba + s.c.bgra.bgra + kept.rgba;
}`,
);

describe('each lane of a vector in the IR is one step in the canonical letters', () => {
  it.each(SPELLED)('in a program that spells them each way', (source) => {
    const { module } = bothTake(source).result;
    for (const m of [module, lowerForBackend(module, wgslBackend), lowerForGlsl(module)]) {
      const { swizzles, other } = lanesIn(m);
      expect(other).toEqual([]);
      expect(swizzles).toBeGreaterThan(5);
    }
  });

  it('in every example, before and after it is lowered', () => {
    let swizzles = 0;
    const other: string[] = [];
    for (const file of programs) {
      const path = join(EXAMPLES, file);
      const { module, diagnostics } = compile(readFileSync(path, 'utf8'), {
        fileName: path,
        readDocument: (name) => read(join(dirname(path), name)) ?? read(name),
      });
      if (diagnostics.some((d) => d.category === 'error')) continue;
      for (const m of [module, lowerForBackend(module, wgslBackend)]) {
        const found = lanesIn(m);
        swizzles += found.swizzles;
        other.push(...found.other.map((lane) => `${file} ${lane}`));
      }
    }
    expect(other).toEqual([]);
    expect(swizzles).toBeGreaterThan(1000);
  });
});
