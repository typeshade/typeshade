import type { FuncDecl, ModuleDecl, ShaderType } from '../../core/ir/index.js';
import { sourceSpanOf } from '../../core/ir/span.js';
import type { Shapes } from '../../core/results/shape.js';
import type { NameOf } from './names.js';
import { showType } from './show-type.js';
import type { WrittenNames } from './written-names.js';

export interface Listed {
  readonly decl: FuncDecl;
  readonly written: FuncDecl;
  readonly name: string;
  readonly base: string;
  readonly path: string;
  readonly line: number;
}

export function listedFunctions(
  m: ModuleDecl,
  nameOf: NameOf,
  names: WrittenNames,
  shapes: Shapes,
): readonly Listed[] {
  const found = m.funcs.flatMap((decl) => {
    const span = sourceSpanOf(decl);
    if (span === undefined) return [];
    const name = nameOf(decl);
    const line = (decl.nameSpan ?? span).line + 1;
    return [
      {
        decl,
        written: names.decl(decl),
        name,
        base: name,
        path: span.file,
        line,
      },
    ];
  });
  const counts = new Map<string, number>();
  for (const f of found) {
    const key = `${f.path}\0${f.name}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const params = (types: readonly ShaderType[]): string =>
    types.map((t) => showType(t, shapes)).join(', ');
  return found.map((f) =>
    counts.get(`${f.path}\0${f.name}`)! < 2
      ? f
      : {
          ...f,
          name: `${f.name} (${params(f.decl.params.map((p) => p.type))})`,
        },
  );
}
