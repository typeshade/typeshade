import type { CheckDiagnostic } from '../language-service/check.js';
import { formatCheckReport } from './format.js';
import { resolvePath } from './paths.js';
import type { CliHost } from './run.js';

export const sameDiagnostic = (a: CheckDiagnostic, b: CheckDiagnostic): boolean =>
  a.file === b.file && a.offset === b.offset && a.code === b.code && a.message === b.message;

export function printDiagnostics(
  host: CliHost,
  files: readonly string[],
  diagnostics: readonly CheckDiagnostic[],
): void {
  const texts = new Map<string, string>();
  for (const path of files) {
    const text = host.readFile(resolvePath(host.cwd, path));
    if (text !== undefined) texts.set(path, text);
  }
  const count = (severity: string): number =>
    diagnostics.filter((d) => d.severity === severity).length;
  host.stdout(
    formatCheckReport(
      { files, diagnostics, errors: count('error'), warnings: count('warning') },
      'text',
      texts,
    ),
  );
}
