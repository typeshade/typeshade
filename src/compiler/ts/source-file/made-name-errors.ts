import type { TsCompilerDiagnostic } from '../diagnostic.js';
import type { MadeNames } from '../link/types.js';

export interface MappedError {
  readonly raised: TsCompilerDiagnostic;
  readonly mapped: TsCompilerDiagnostic;
}

const UNKNOWN = /^Unknown identifier "([^"]+)"/;

const startsWithin = (inner: TsCompilerDiagnostic, outer: TsCompilerDiagnostic): boolean =>
  inner.fileName === outer.fileName &&
  inner.start >= outer.start &&
  inner.start < outer.start + outer.length;

export function withoutMadeNames(
  errors: readonly MappedError[],
  { names }: MadeNames,
): MappedError[] {
  const madeIn = ({ raised }: MappedError) => names.get(UNKNOWN.exec(raised.message)?.[1] ?? '');
  const causes = errors.filter((e) => e.raised.category === 'error' && madeIn(e) === undefined);
  const said = new Set<string>();
  return errors.flatMap((error) => {
    const made = madeIn(error);
    if (made === undefined) return [error];
    const { raised, mapped } = error;
    if (causes.some((cause) => startsWithin(cause.mapped, mapped))) return [];
    const message = raised.message.replace(UNKNOWN, () => `Unknown identifier "${made.value}"`);
    const key = `${mapped.fileName} ${String(mapped.start)} ${message}`;
    if (said.has(key)) return [];
    said.add(key);
    return [{ raised: { ...raised, message }, mapped: { ...mapped, message } }];
  });
}
