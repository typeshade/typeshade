import { stageOf } from '../../core/ir/index.js';
import { reflect } from '../../core/reflect.js';
import { fenced, plural } from '../format.js';
import type { ToolContext } from './context.js';
import { compileProgram, problemsByFile, sourceOf, type SourceInput } from './source.js';

export type OutputKind = 'wgsl' | 'glsl' | 'reflection' | 'determinism';

export function compileShader(
  context: ToolContext,
  input: SourceInput & { targets?: readonly OutputKind[] },
): string {
  context.documents.beginRequest();
  const entry = sourceOf(context, input);
  const result = compileProgram(context, entry);
  const out: string[] = [];
  if (result.diagnostics.length > 0) {
    out.push(problemsByFile(context, entry, result.diagnostics));
  }
  if (result.wgsl === undefined) {
    out.push(
      'Nothing was emitted: the shader did not compile. Fix the errors above; `check` also ' +
        "reports TypeScript's own type errors for the file.",
    );
    return out.join('\n\n');
  }
  for (const target of unique(input.targets ?? ['wgsl'])) {
    if (target === 'wgsl') {
      out.push(`WGSL:\n${fenced('wgsl', result.wgsl)}`);
    } else if (target === 'glsl') {
      if (result.glsl === undefined) {
        const renders = result.module.funcs.some((f) => {
          const stage = stageOf(f);
          return stage === 'vertex' || stage === 'fragment';
        });
        out.push(
          renders
            ? 'No GLSL: the GLSL ES 3.00 emitter refused this module; the warning above says why.'
            : 'No GLSL: the module has no vertex or fragment entry, and GLSL ES 3.00 has no compute stage.',
        );
      } else {
        out.push(
          `GLSL ES 3.00, vertex stage:\n${fenced('glsl', result.glsl.vertex)}`,
          `GLSL ES 3.00, fragment stage:\n${fenced('glsl', result.glsl.fragment)}`,
        );
      }
    } else if (target === 'reflection') {
      out.push(`Reflection:\n${fenced('json', JSON.stringify(reflect(result.module), null, 2))}`);
    } else {
      out.push(describeDeterminism(result.determinism));
    }
  }
  return out.join('\n\n');
}

function describeDeterminism(
  entries: readonly {
    op: string;
    elem: string;
    accuracy: string;
    count: number;
    where: readonly string[];
    note?: string;
  }[],
): string {
  if (entries.length === 0) {
    return 'Determinism: every operation has one answer, so a GPU result and the CPU run can differ only by rounding.';
  }
  const lines = entries.map(
    (e) =>
      `- ${e.op} (${e.elem}): ${e.accuracy}; ${plural(e.count, 'use')} in ${e.where.join(', ')}` +
      (e.note ? `. ${e.note}` : ''),
  );
  return `Determinism: these operations may give different results on different GPUs:\n${lines.join('\n')}`;
}

function unique<T>(items: readonly T[]): T[] {
  return [...new Set(items)];
}
