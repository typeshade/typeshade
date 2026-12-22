import type { SourceFile } from 'typescript/ast';
import { ScriptKind } from 'typescript/ast';
import { API } from 'typescript/sync';

export function parseSource(fileName: string, text: string): SourceFile {
  const api = new API();
  try {
    const retained = api.createSourceFile(fileName, text, { scriptKind: ScriptKind.TS });
    try {
      return retained.sourceFile;
    } finally {
      retained.dispose();
    }
  } finally {
    api.close();
  }
}
