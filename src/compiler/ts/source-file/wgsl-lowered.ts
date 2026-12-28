import { wgslBackend } from '../../../core/backends/wgsl.js';
import { emitModuleLowered } from '../../../core/emit.js';
import { glslEs300Backend } from '../../../core/backends/glsl/backend.js';
import { errorRecord } from '../../../core/passes/error-record.js';
import { errorRecordGlsl } from '../../../core/passes/error-record/glsl.js';
import type { FuncDecl, ModuleDecl } from '../../../core/ir/nodes.js';
import type { CompileTsSourceResult } from '../source-file.js';
import { emittedStructDecls } from '../structs.js';
import { externPartOf } from '../host-functions/registry.js';

type Parts = Pick<
  CompileTsSourceResult,
  'consts' | 'structs' | 'bindings' | 'funcs' | 'overrides' | 'vars' | 'enables' | 'externs'
>;

const lowered = wgslBackend.preOptimize;

wgslBackend.preOptimize = (m) => errorRecord(lowered?.(m) ?? m).module;

const glslLowered = glslEs300Backend.preOptimize;

glslEs300Backend.preOptimize = (m) => errorRecordGlsl(glslLowered?.(m) ?? m, glslEs300Backend.id);

const kept = new WeakMap<
  readonly FuncDecl[],
  { readonly parts: Parts; readonly lowered: ModuleDecl }
>();

export function emitWgslKept(parts: Parts): string {
  const emitted = emitModuleLowered(
    {
      consts: [...parts.consts],
      structs: emittedStructDecls(parts.structs),
      bindings: [...parts.bindings],
      funcs: [...parts.funcs],
      overrides: [...parts.overrides],
      vars: [...parts.vars],
      enables: parts.enables,
      ...externPartOf(parts),
    },
    wgslBackend,
  );
  kept.set(parts.funcs, { parts, lowered: emitted.lowered });
  return emitted.code;
}

export function wgslLoweredOf(r: CompileTsSourceResult): ModuleDecl | undefined {
  const at = kept.get(r.funcs);
  if (at === undefined) return undefined;
  const held = [
    'consts',
    'structs',
    'bindings',
    'overrides',
    'vars',
    'enables',
    'externs',
  ] as const;
  const same = held.every((k) => at.parts[k] === r[k]);
  return same ? at.lowered : undefined;
}
