// Verifies: Rule 12.4 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 12.7, Rule 2.1 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { DiagnosticCategory } from 'typescript/sync';
import type { Diagnostic } from 'typescript/sync';
import { typeScriptDiagnosticsFrom } from './diagnostics.js';
import { compile } from '../compiler/ts/compile.js';
import { LanguageSession } from './session/language-session.js';
import { request } from './session/request.js';
import {
  URI,
  diagnosticsOf,
  typeScriptHalfOf,
  typeScriptDiagnosticsOf,
} from './diagnostics-fixtures.js';

describe('a read of a module variable draws no TS2454 (TypeScript 5.7 and later)', () => {
  const compiled = (source: string): string[] =>
    compile(source).diagnostics.map((d) => `${d.code} ${d.message}`);

  const kernel =
    '"use typeshade"\n' +
    'declare const src: storage<array<f32>>\n' +
    'let tile: workgroup<array<f32, 64>>\n' +
    'let calls: u32\n' +
    '@compute([64, 1, 1]) export function k(lid: builtin<"local_invocation_id">): void {\n' +
    '  tile[lid.x] = src[lid.x] + f32(calls)\n' +
    '}\n';

  function withNeverAssigned(source: string, names: readonly string[]): string[] {
    const session = new LanguageSession({});
    session.openDocument(URI, source, undefined);
    return request(session, (view) => {
      const sourceFile = view.sourceFile(URI)!;
      const body = sourceFile.text.indexOf('export function k');
      const added: Diagnostic[] = names.flatMap((name) =>
        [...sourceFile.text.slice(body).matchAll(new RegExp(`\\b${name}\\b`, 'g'))].map(
          (match) => ({
            pos: body + match.index,
            end: body + match.index + name.length,
            code: 2454,
            category: DiagnosticCategory.Error,
            text: `Variable '${name}' is used before being assigned.`,
          }),
        ),
      );
      expect(added.length, 'every name should be read in the entry point').toBeGreaterThanOrEqual(
        names.length,
      );
      const raw = view.program.getSemanticDiagnostics(view.paths.programPathOf(URI));
      return typeScriptDiagnosticsFrom(
        [...raw, ...added],
        { sourceFile, checker: view.checker },
        URI,
      ).map((d) => `TS${d.code}: ${d.message}`);
    });
  }

  it('drops it on workgroup memory and on a per-invocation let nothing assigns', () => {
    expect(compiled(kernel), 'the compiler accepts the kernel').toEqual([]);
    expect(compile(kernel).wgsl).toContain('var<workgroup> tile: array<f32, 64>;');
    expect(compile(kernel).wgsl).toContain('var<private> calls: u32;');
    expect(withNeverAssigned(kernel, ['tile', 'calls'])).toEqual([]);
  });

  it('drops it on a per-invocation let, which starts at zero on GLSL ES 3.00 too', () => {
    const source =
      '"use typeshade"\n' +
      'class Acc { total: f32; count: u32 }\n' +
      'let calls: u32\n' +
      'let acc: Acc\n' +
      '@fragment export function k(uv: location<0, vec2>): vec4 {\n' +
      '  acc.total = uv.x\n' +
      '  return vec4(acc.total, f32(acc.count + calls), 0., 1.)\n' +
      '}\n';
    expect(compiled(source)).toEqual([]);
    const glsl = compile(source).glsl!.fragment;
    expect(glsl).toContain('uint calls = 0u;');
    expect(glsl).toContain('Acc acc = Acc(0.0, 0u);');
    expect(withNeverAssigned(source, ['calls', 'acc'])).toEqual([]);
  });

  it('leaves a local read before its first assignment to the compiler, which says TS8075', () => {
    const source =
      '"use typeshade"\n' +
      'declare const dst: storage<array<f32>, "read_write">\n' +
      'let tile: workgroup<array<f32, 64>>\n' +
      '@compute([64, 1, 1]) export function k(lid: builtin<"local_invocation_id">): void {\n' +
      '  tile[lid.x] = 1.\n' +
      '  let x: f32\n' +
      '  dst[lid.x] = x + tile[lid.x]\n' +
      '}\n';
    const said =
      'TS8075 "x" is read here before it is assigned on every path. Assign it before this ' +
      'read, or declare it with a value (Rule 7.6).';
    expect(compiled(source)).toEqual([said]);
    expect(typeScriptDiagnosticsOf(source)).toEqual([]);
    expect(diagnosticsOf(source).map((d) => `${String(d.code)} ${d.message}`)).toEqual([said]);
  });

  it('reads an unassigned local that shadows the workgroup name as the local', () => {
    const source =
      '"use typeshade"\n' +
      'declare const dst: storage<array<f32>, "read_write">\n' +
      'let tile: workgroup<array<f32, 64>>\n' +
      '@compute([64, 1, 1]) export function k(lid: builtin<"local_invocation_id">): void {\n' +
      '  let tile: f32\n' +
      '  dst[lid.x] = tile\n' +
      '}\n';
    expect(compiled(source)).toEqual([
      'TS8075 "tile" is read here before it is assigned on every path. Assign it before this ' +
        'read, or declare it with a value (Rule 7.6).',
    ]);
    expect(typeScriptDiagnosticsOf(source)).toEqual([]);
  });
});

describe('an override-sized workgroup array draws no TS2749', () => {
  it('accepts an override identifier as the outer array extent', () => {
    const source =
      '"use typeshade"\n' +
      'const WG_SIZE: override<u32> = 64;\n' +
      'let tile: workgroup<array<f32, WG_SIZE>>;\n' +
      '@compute([WG_SIZE]) export function k(lid: builtin<"local_invocation_id">): void {\n' +
      '  tile[lid.x] = 1.;\n' +
      '}\n';

    expect(compile(source).diagnostics).toEqual([]);
    expect(typeScriptDiagnosticsOf(source)).toEqual([]);
    expect(diagnosticsOf(source)).toEqual([]);
  });

  it('keeps TS2749 for a value used as a type outside the array extent', () => {
    const source = '"use typeshade"\n' + 'const frame: f32 = 1.;\n' + 'let bad: uniform<frame>;\n';

    expect(typeScriptHalfOf(source).some((diagnostic) => diagnostic.code === 2749)).toBe(true);
  });
});
