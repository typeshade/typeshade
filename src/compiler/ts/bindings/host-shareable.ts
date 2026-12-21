import type { ts } from '../api/index.js';
import type { BindingDecl, StructDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { twoRowStd140Reason } from '../../../core/std140.js';
import { TS_CODES } from '../codes.js';
import { authorTypeText } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { makeDiagnostic } from '../diagnostic.js';
import { refuseFunctionValueAt } from '../function-values/refusals.js';

export function checkHostShareable(
  binding: BindingDecl,
  structs: ReadonlyMap<string, StructDecl>,
  sourceFile: ts.SourceFile,
  node: ts.Node,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const space = binding.space === 'storage' ? 'storage' : 'uniform';
  const seen = new Set<string>();
  const walk = (t: ShaderType, path: string): void => {
    if (refuseFunctionValueAt(diagnostics, sourceFile, node, path, t)) return;
    if (t.kind === 'scalar' && t.scalar === 'bool') {
      diagnostics.push(
        layoutDiag(
          sourceFile,
          node,
          `"${path}" is a bool; a ${space} struct holds numeric scalars only (WGSL's ` +
            `host-shareable rule). Use u32.`,
        ),
      );
      return;
    }
    if (t.kind === 'vec' && t.elem === 'bool') {
      diagnostics.push(
        layoutDiag(
          sourceFile,
          node,
          `"${path}" is a ${authorTypeText(t)}; a ${space} binding holds no bool, alone or in a ` +
            `vector (WGSL's host-shareable rule). Use vec${String(t.n)}u.`,
        ),
      );
      return;
    }
    if (t.kind === 'mat' && t.elem === 'f32' && t.rows === 2 && space === 'uniform') {
      diagnostics.push(
        layoutDiag(sourceFile, node, `"${path}" is in a uniform: ${twoRowStd140Reason(t.cols)}.`),
      );
      return;
    }
    if (t.kind === 'array') {
      if (t.size === undefined && space === 'uniform') {
        diagnostics.push(
          layoutDiag(
            sourceFile,
            node,
            `"${path}" is a list of no fixed length, which a uniform cannot hold: a uniform ` +
              `buffer has one size. Give it a length, array<T, N>, or declare "${binding.name}" ` +
              `as storage<T>.`,
          ),
        );
        return;
      }
      walk(t.elem, `${path}[]`);
      return;
    }
    if (t.kind !== 'struct') return;
    if (seen.has(t.name)) return;
    seen.add(t.name);
    const decl = structs.get(t.name);
    if (decl === undefined) return;
    const shown = authorTypeText(t);
    for (const [i, f] of decl.fields.entries()) {
      if (f.type.kind === 'array' && f.type.size === undefined && i !== decl.fields.length - 1) {
        diagnostics.push(
          layoutDiag(
            sourceFile,
            node,
            `"${shown}.${f.name}" is a list of no fixed length and is not the last field of ` +
              `"${shown}": nothing after it has an offset. Move it last, or give it a length.`,
          ),
        );
        continue;
      }
      walk(f.type, `${shown}.${f.name}`);
    }
  };
  walk(binding.type, binding.name);
}

function layoutDiag(
  sourceFile: ts.SourceFile,
  node: ts.Node,
  message: string,
): TsCompilerDiagnostic {
  return makeDiagnostic(sourceFile, node, message, TS_CODES.LAYOUT);
}
