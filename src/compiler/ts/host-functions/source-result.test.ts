// Verifies: Rule 6.12

import { describe, expect, it } from 'bun:test';
import { emitModule } from '../../../core/backends/wgsl.js';
import { emitGlslFragment } from '../../../core/backends/glsl.js';
import type { ModuleDecl } from '../../../core/ir/nodes.js';
import { reflect } from '../../../core/reflect.js';
import { bothTake } from '../../../testing/both-halves.js';
import { compileTsSources } from '../module.js';
import { compileTsSource } from '../source-file.js';
import { emittedStructDecls } from '../structs.js';

const SOURCE = `"use typeshade";
declare function hostProject(x: f32): f32;
@fragment export function fs(q: location<0, f32>): location<0, vec4> {
  return vec4(hostProject(q) + hostProject(q));
}
`;

const calls = (module: ModuleDecl): readonly number[] =>
  [emitModule(module), emitGlslFragment(module, 'fragment', { entryPoints: true }).source].map(
    (text) => text.split('hostProject(q)').length - 1,
  );

describe('a module built from the result of compileTsSource (Amendment A1)', () => {
  it('keeps two equal host calls and lists the function', () => {
    bothTake(SOURCE, { allowedWarnings: ['Backend emit failed: the module needs host symbols'] });
    const r = compileTsSource(SOURCE);
    const module: ModuleDecl = {
      consts: [...r.consts],
      structs: emittedStructDecls(r.structs),
      bindings: [...r.bindings],
      funcs: [...r.funcs],
      externs: r.externs!,
    };
    expect(calls(module)).toEqual([2, 2]);
    expect(reflect(module).requires.map((x) => x.name)).toEqual(['hostProject']);
  });

  it('has the declarations for a program of several files', () => {
    const r = compileTsSources([{ fileName: 'a.shade.ts', source: SOURCE }]);
    expect(r.externs?.map((x) => x.name)).toEqual(['hostProject']);
  });

  it('has none for a file that declares none', () => {
    expect(compileTsSource('"use typeshade";\n').externs).toBeUndefined();
  });
});
