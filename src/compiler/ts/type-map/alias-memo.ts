import type { ShaderType } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { currentTypeArguments } from '../generics.js';

interface AliasMemo {
  bound: ReturnType<typeof currentTypeArguments>;
  readonly types: Map<string, ShaderType>;
}

let memo: AliasMemo | undefined;

export function withAliasMemo<T>(enabled: boolean, map: () => T): T {
  if (!enabled || memo !== undefined) return map();
  memo = { bound: currentTypeArguments(), types: new Map() };
  try {
    return map();
  } finally {
    memo = undefined;
  }
}

export function memoizedAlias(
  key: string,
  diagnostics: TsCompilerDiagnostic[] | undefined,
  map: (into: TsCompilerDiagnostic[] | undefined) => ShaderType | undefined,
): ShaderType | undefined {
  const table = memo;
  if (table === undefined) return map(diagnostics);
  const bound = currentTypeArguments();
  const fresh = (): void => {
    if (table.bound === bound) return;
    table.bound = bound;
    table.types.clear();
  };
  fresh();
  const known = table.types.get(key);
  if (known !== undefined) return known;
  const found: TsCompilerDiagnostic[] = [];
  const mapped = map(found);
  diagnostics?.push(...found);
  fresh();
  if (mapped !== undefined && found.length === 0) table.types.set(key, mapped);
  return mapped;
}
