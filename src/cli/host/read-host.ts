import type { ModuleDecl } from '../../core/ir/nodes.js';
import { parseSourceFile } from '../../compiler/ts/program/source-file.js';
import { isTypeshadeSource } from '../../compiler/ts/source-file.js';
import { checkAndCompile } from '../../language-service/check.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { formatCheckReport } from '../format.js';
import { relativeTo, resolvePath } from '../paths.js';
import { printableLines } from '../printable.js';
import type { CliHost } from '../run.js';
import { definitionsOf, type Definitions } from './exports.js';
import { refusedImports, refusedParts, type Refused } from './refused.js';

export interface HostText {
  readonly name: string;
  readonly text: string;
}

export interface ReadHost extends HostText {
  readonly label: string;
  readonly path: string;
  readonly module: ModuleDecl;
  readonly definitions: Definitions;
}

const said = (label: string, refused: readonly Refused[]): string =>
  refused.map((r) => `${label}:${String(r.line)}: ${r.text}.`).join('\n');

export function readHost(
  cli: CliHost,
  given: string | HostText,
  savedIn?: string,
): ReadHost | string {
  const name = typeof given === 'string' ? given : given.name;
  const path = resolvePath(cli.cwd, name);
  const shown = relativeTo(cli.cwd, path);
  const text =
    typeof given !== 'string'
      ? given.text
      : cli.kind(path) === 'file'
        ? cli.readFile(path)
        : undefined;
  const label =
    savedIn === undefined ? `--host ${shown}` : `--against ${savedIn}: its host file ${name}`;
  if (text === undefined) return `--host: no file at ${name}.`;
  if (!isTypeshadeSource(text)) return `${label} has no "use typeshade" directive.`;
  const sourceFile = parseSourceFile(path, text);
  const imports = refusedImports(sourceFile);
  if (imports.length > 0) return said(label, imports);
  const { report, compiled } = checkAndCompile(
    createTypeshadeLanguageService({ readDocument: () => undefined }),
    { path: shown, uri: path, text },
  );
  if (report.errors > 0) {
    const errors = report.diagnostics.filter((d) => d.severity === 'error');
    const only = { ...report, diagnostics: errors, warnings: 0 };
    const printed = formatCheckReport(only, 'text', new Map([[shown, text]])).trimEnd();
    return `${label} has errors:\n${savedIn === undefined ? printed : printableLines(printed)}`;
  }
  const refused = refusedParts(sourceFile, compiled.module);
  if (refused.length > 0) return said(label, refused);
  return {
    name: typeof given === 'string' ? shown : name,
    text,
    label,
    path,
    module: compiled.module,
    definitions: definitionsOf(sourceFile),
  };
}
