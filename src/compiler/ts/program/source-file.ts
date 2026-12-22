import type { ScriptKind, SourceFile } from 'typescript/ast';
import { openOnSharedApi } from './session.js';

export function parseSourceFile(
  fileName: string,
  text: string,
  scriptKind?: ScriptKind,
): SourceFile {
  const options = scriptKind === undefined ? undefined : { scriptKind };
  return openOnSharedApi((api) => {
    const retained = api.createSourceFile(fileName, text, options);
    try {
      return retained.sourceFile;
    } finally {
      retained.dispose();
    }
  });
}
