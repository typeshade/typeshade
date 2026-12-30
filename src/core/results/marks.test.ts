import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { compileModuleJs } from '../cpu-codegen.js';
import { emitModule } from '../backends/wgsl.js';
import { machineFor } from './machine.js';
import { markBranches } from './marks.js';

const SHADER = `"use typeshade";
export function f(x: f32): f32 {
  let s = 0.;
  for (let i = 0; i < 3; i++) { if (x > 0.) { s += x; } }
  return x > 1. ? s : -s;
}
`;

describe('the marks of typeshade results stay in their own copy', () => {
  it('changes nothing of the module that another compile reads', () => {
    const { module } = compile(SHADER, { fileName: '/a.shade.ts' });
    const before = JSON.stringify(module);
    const wgsl = emitModule(module);
    machineFor(module, () => false);
    expect(markBranches(module, () => false).marks.length).toBeGreaterThan(3);
    expect(JSON.stringify(module)).toBe(before);
    expect(emitModule(module)).toBe(wgsl);
    expect(compileModuleJs(module).fns['f']!(2)).toBe(6);
  });
});
