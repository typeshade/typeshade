import type { ScriptKind, SourceFile } from 'typescript/ast';
import type { RetainedSourceFile } from 'typescript/sync';
import { sharedApi } from './session.js';

const leases: RetainedSourceFile[] = [];

export function parseSourceFile(
  fileName: string,
  text: string,
  scriptKind?: ScriptKind,
): SourceFile {
  const options = scriptKind === undefined ? undefined : { scriptKind };
  const retained = sharedApi().createSourceFile(fileName, text, options);
  leases.push(retained);
  return retained.sourceFile;
}

export function releaseSourceFiles(): void {
  for (const lease of leases.splice(0)) lease.dispose();
}
