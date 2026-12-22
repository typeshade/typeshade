import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SyntaxKind } from 'typescript/ast';
import type { Node } from 'typescript/ast';
import {
  isCallExpression,
  isExportDeclaration,
  isImportDeclaration,
  isStringLiteral,
} from 'typescript/ast/is';
import { parseSourceFile } from '../../compiler/ts/program/source-file.js';
import { afterEach, describe, expect, it, vi } from 'bun:test';
import * as runtime from './runtime.js';
import { callCompute as programCallCompute } from './entry-program.js';
import { callDraw as drawCallDraw } from './draw.js';
import { callKernel as kernelCallKernel } from '../../core/host-kernel.js';
import { callMadeKernel as madeCallMadeKernel } from '../../core/host-kernel-made.js';
import { configure as residentConfigure } from '../../core/resident.js';
import { exportedBinding as resourceExportedBinding } from '../resource.js';
import { createCodegenRuntime } from '../../core/cpu-codegen-full-runtime.js';
import type { ConsoleEvent } from '../../core/console.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ENTRY = resolve(HERE, 'runtime.ts');

function importsOf(file: string): { relative: string[]; bare: string[] } {
  const source = parseSourceFile(file, readFileSync(file, 'utf8'));
  const found = { relative: [] as string[], bare: [] as string[] };
  const visit = (node: Node): void => {
    const specifier =
      (isImportDeclaration(node) || isExportDeclaration(node)) && node.moduleSpecifier
        ? node.moduleSpecifier
        : isCallExpression(node) && node.expression.kind === SyntaxKind.ImportKeyword
          ? node.arguments[0]
          : undefined;
    if (specifier !== undefined && isStringLiteral(specifier)) {
      const typeOnly =
        (isImportDeclaration(node) &&
          node.importClause?.phaseModifier === SyntaxKind.TypeKeyword) ||
        (isExportDeclaration(node) && node.isTypeOnly);
      if (!typeOnly) {
        if (specifier.text.startsWith('.')) {
          const target = resolve(dirname(file), specifier.text.replace(/\.js$/, '.ts'));
          if (existsSync(target)) found.relative.push(target);
        } else found.bare.push(specifier.text);
      }
    }
    node.forEachChild(visit);
  };
  visit(source);
  return found;
}

function closure(entry: string): { files: string[]; bare: string[] } {
  const seen = new Set<string>();
  const bare = new Set<string>();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const next = importsOf(file);
    next.bare.forEach((b) => bare.add(b));
    queue.push(...next.relative);
  }
  return { files: [...seen], bare: [...bare] };
}

const event = (over: Partial<ConsoleEvent> = {}): ConsoleEvent =>
  ({ method: 'log', args: ['x', 4.5], ...over }) as ConsoleEvent;

describe('runtime import closure', () => {
  const { files, bare } = closure(ENTRY);

  it('reaches no file of the compiler or the language service', () => {
    const offenders = files.filter((f) => /\/src\/(compiler|language-service|cli)\//.test(f));
    expect(offenders).toEqual([]);
  });

  it('imports no package that parses TypeScript', () => {
    expect(bare.filter((b) => b === 'typescript' || b.startsWith('typescript/'))).toEqual([]);
  });

  it('contains the runtime files it re-exports from', () => {
    expect(files.some((f) => f.endsWith('/core/cpu-codegen-runtime.ts'))).toBe(true);
    expect(files.some((f) => f.endsWith('/runtime/host/entry-program.ts'))).toBe(true);
  });
});

describe('runtime exports', () => {
  it('re-exports the call layer the generated module closes over', () => {
    expect(runtime.callCompute).toBe(programCallCompute);
    expect(runtime.callDraw).toBe(drawCallDraw);
    expect(runtime.callKernel).toBe(kernelCallKernel);
    expect(runtime.callMadeKernel).toBe(madeCallMadeKernel);
    expect(runtime.configure).toBe(residentConfigure);
    expect(runtime.exportedBinding).toBe(resourceExportedBinding);
    expect(runtime.createCodegenRuntime).toBe(createCodegenRuntime);
  });

  it('exports the host-value boundary as functions', () => {
    for (const name of [
      'toShader',
      'fromShader',
      'constantOf',
      'arity',
      'notCallable',
      'callMember',
      'fromShaderIn',
    ] as const)
      expect(typeof runtime[name]).toBe('function');
  });
});

describe('hostConsole', () => {
  afterEach(() => vi.restoreAllMocks());

  it('writes one line labelled as the CPU tier, with the event arguments after the prefix', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    runtime.hostConsole(event());
    expect(log).toHaveBeenCalledTimes(1);
    const args = log.mock.calls[0]!;
    expect(args[0]).toBe('%c CPU %c ');
    expect(args.slice(3)).toEqual(['x', 4.5]);
  });

  it('never labels a line as the GPU tier', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    runtime.hostConsole(event());
    expect(String(log.mock.calls[0]![0])).not.toContain('GPU');
  });

  it('keeps the method of the event', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    runtime.hostConsole(event({ method: 'warn' }));
    expect(warn).toHaveBeenCalledTimes(1);
    expect(log).not.toHaveBeenCalled();
  });

  it('returns undefined', () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(runtime.hostConsole(event())).toBeUndefined();
  });
});
