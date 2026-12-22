import { describe, expect, it } from 'bun:test';
import { ScriptKind } from 'typescript/ast';
import type { FunctionDeclaration, SourceFile } from 'typescript/ast';
import { isFunctionDeclaration } from 'typescript/ast/is';
import { parseSourceFile } from '../program/source-file.js';
import { lowerFunctionDeclaration, lowerSourceFunctions } from './function.js';
import type { TsCompilerDiagnostic } from '../source-file.js';
import { typeKey } from '../../../core/ir/types.js';

function parseFn(source: string): {
  node: FunctionDeclaration;
  sourceFile: SourceFile;
} {
  const sourceFile = parseSourceFile('fn-test.ts', source, ScriptKind.TS);
  const node = sourceFile.statements.find(isFunctionDeclaration);
  if (!node) throw new Error('no function');
  return { node, sourceFile };
}

describe('Phase 5 - function lowering', () => {
  it('lowers named function with params and return', () => {
    const { node, sourceFile } = parseFn(
      'export function add(a: f32, b: f32): f32 { return a + b; }',
    );
    const diagnostics: TsCompilerDiagnostic[] = [];
    const fn = lowerFunctionDeclaration(node, sourceFile, diagnostics);
    expect(diagnostics).toEqual([]);
    expect(fn!.name).toBe('add');
    expect(fn!.params.map((p) => p.name)).toEqual(['a', 'b']);
    expect(typeKey(fn!.ret)).toBe('f32');
    expect(fn!.body[0]!.s).toBe('return');
  });

  it('lowers explicit builtin parameters as entry IO metadata', () => {
    const { node, sourceFile } = parseFn(`
      @compute([64, 1, 1])
      export function main(@builtin("global_invocation_id") gid: vec3u): void {}
    `);
    const diagnostics: TsCompilerDiagnostic[] = [];
    const fn = lowerFunctionDeclaration(node, sourceFile, diagnostics);
    expect(diagnostics).toEqual([]);
    expect(fn).toBeDefined();
    expect(fn!.stage).toBe('compute');
    expect(fn!.workgroupSize).toBe(64);
    expect(fn!.params).toHaveLength(1);
    expect(fn!.params[0]!.name).toBe('gid');
    expect(fn!.params[0]!.builtin).toBe('global_invocation_id');
    expect(typeKey(fn!.params[0]!.type)).toBe('vec3<u32>');
  });

  it('does not inject implicit gid into a compute entry', () => {
    const { node, sourceFile } = parseFn(`
      @compute([64, 1, 1])
      export function main(): void { const x = gid.x; }
    `);
    const diagnostics: TsCompilerDiagnostic[] = [];
    const fn = lowerFunctionDeclaration(node, sourceFile, diagnostics);
    expect(fn).toBeDefined();
    expect(diagnostics.some((d) => /Unknown identifier/i.test(d.message))).toBe(true);
  });

  it('lowers void return', () => {
    const { node, sourceFile } = parseFn('function noop(): void { return; }');
    const diagnostics: TsCompilerDiagnostic[] = [];
    const fn = lowerFunctionDeclaration(node, sourceFile, diagnostics);
    expect(fn).toBeDefined();
    expect(typeKey(fn!.ret)).toBe('void');
  });

  it('takes a missing param type as f32', () => {
    const { node, sourceFile } = parseFn('function f(a): f32 { return a; }');
    const diagnostics: TsCompilerDiagnostic[] = [];
    const fn = lowerFunctionDeclaration(node, sourceFile, diagnostics);
    expect(fn).toBeDefined();
    expect(fn!.params[0]!.type).toEqual({ kind: 'scalar', scalar: 'f32' });
    expect(diagnostics).toEqual([]);
  });

  it('lowerSourceFunctions collects all top-level functions (export optional)', () => {
    const sourceFile = parseSourceFile(
      'multi.ts',
      `"use typeshade";
      function helper(x: f32): f32 { return x; }
      export function main(x: f32): f32 { return helper(x); }
      `,
      ScriptKind.TS,
    );
    const diagnostics: TsCompilerDiagnostic[] = [];
    const funcs = lowerSourceFunctions(sourceFile, diagnostics);
    expect(funcs.map((f) => f.name).sort()).toEqual(['helper', 'main']);
  });

  it('flags return type mismatch', () => {
    const { node, sourceFile } = parseFn('function bad(a: f32): bool { return a; }');
    const diagnostics: TsCompilerDiagnostic[] = [];
    const f = lowerFunctionDeclaration(node, sourceFile, diagnostics);
    expect(f).toBeDefined();
    expect(diagnostics.some((d) => /return type mismatch/i.test(d.message))).toBe(true);
  });

  it('reports a return of the wrong type on that return, not on the name (Rule 12.1)', () => {
    // Why: the first return is right and the second is not, which the function's name cannot say.
    const source =
      'function pick(x: f32, v: vec3): vec3 {\n  if (x > 0.) {\n    return v;\n  }\n  return x;\n}';
    const { node, sourceFile } = parseFn(source);
    const diagnostics: TsCompilerDiagnostic[] = [];
    lowerFunctionDeclaration(node, sourceFile, diagnostics);
    expect(
      diagnostics.map((d) => [d.line, d.character, source.slice(d.start, d.start + d.length)]),
    ).toEqual([[5, 3, 'return x;']]);
  });

  it('takes an optional parameter as T | undefined, and rejects one with a default beside it', () => {
    const ok = parseFn('function fine(a?: f32): f32 { return 0; }');
    const okDiagnostics: TsCompilerDiagnostic[] = [];
    const f = lowerFunctionDeclaration(ok.node, ok.sourceFile, okDiagnostics);
    expect(okDiagnostics).toEqual([]);
    expect(f?.params[0]?.type).toEqual({ kind: 'struct', name: '__opt_f32' });
    const { node, sourceFile } = parseFn('function bad(a?: f32 = 1.): f32 { return 0; }');
    const diagnostics: TsCompilerDiagnostic[] = [];
    const g = lowerFunctionDeclaration(node, sourceFile, diagnostics);
    expect(g).toBeUndefined();
    expect(diagnostics.some((d) => /two fillers/.test(d.message))).toBe(true);
  });

  it('body with const and return uses varref', () => {
    const { node, sourceFile } = parseFn(
      'function add(a: f32, b: f32): f32 { const x = a + b; return x; }',
    );
    const diagnostics: TsCompilerDiagnostic[] = [];
    const f = lowerFunctionDeclaration(node, sourceFile, diagnostics);
    expect(diagnostics).toEqual([]);
    expect(f!.body).toHaveLength(2);
    expect(f!.body[0]!.s).toBe('let');
    expect(f!.body[1]!.s).toBe('return');
    if (f!.body[1]!.s === 'return' && f!.body[1].expr) {
      expect(f!.body[1].expr.op).toBe('varref');
    }
  });
});
