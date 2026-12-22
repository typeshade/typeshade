// Why: the gate runs under Bun, and the sync API of `src/compiler/ts/program/` fails there; the
// async API of TypeScript 7.1 works (change 0198).
import { API } from 'typescript/async';
import type { ScriptKind, SourceFile } from 'typescript/ast';

let open: API | undefined;

export async function parseText(
  fileName: string,
  text: string,
  scriptKind?: ScriptKind,
): Promise<SourceFile> {
  const api = (open ??= new API());
  const retained = await api.createSourceFile(
    fileName,
    text,
    scriptKind === undefined ? undefined : { scriptKind },
  );
  try {
    return retained.sourceFile;
  } finally {
    retained.dispose();
  }
}

export async function closeParser(): Promise<void> {
  const api = open;
  open = undefined;
  await api?.close();
}
