import { ISOLATED_OPTIONS } from '../../program/in-memory-program.js';
import { withOpenProject } from '../../program/open-project.js';
import { programNameOf } from '../../program/program-name.js';

function parsedName(name: string): string {
  if (/\.[mc]?js$/.test(name)) return `${programNameOf(name)}x`;
  return /x$/.test(name) ? `${programNameOf(name.slice(0, -1))}x` : programNameOf(name);
}

export function hasSyntaxError(name: string, text: string): boolean {
  if (!/\.([mc]?[jt]s|[jt]sx)$/.test(name)) return false;
  const fileName = parsedName(name);
  return withOpenProject(
    {
      files: [{ fileName, text }],
      compilerOptions: ISOLATED_OPTIONS,
      disk: 'unread',
    },
    (project) => project.program.getSyntacticDiagnostics([fileName]).length > 0,
  );
}
