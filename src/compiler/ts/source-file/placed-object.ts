import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { noStructSentence } from '../link/plain/sentences.js';
import type { LinkedProgram, PlacedObject } from '../link/types.js';

export function placedObjectDiagnostic(
  d: TsCompilerDiagnostic,
  { file, read, start, end }: PlacedObject,
): TsCompilerDiagnostic {
  const s = file.sourceFile.getLineAndCharacterOfPosition(start);
  const e = file.sourceFile.getLineAndCharacterOfPosition(end);
  const own = d.code === TS_CODES.IMPORT || d.category !== 'error';
  return {
    ...d,
    ...(own ? {} : { code: TS_CODES.UNKNOWN_NAME, message: noStructSentence(read) }),
    fileName: file.name,
    start,
    length: end - start,
    line: s.line + 1,
    character: s.character + 1,
    endLine: e.line + 1,
    endCharacter: e.character + 1,
  };
}

export function repeatsPlacedObject(
  d: TsCompilerDiagnostic,
  { fileName, objects }: LinkedProgram,
  all: readonly TsCompilerDiagnostic[],
  index: number,
): boolean {
  const inside = (o: PlacedObject, x: TsCompilerDiagnostic): boolean =>
    x.fileName === fileName && x.start >= o.from && x.start < o.to;
  const object = objects.find((o) => inside(o, d));
  if (object === undefined || d.category !== 'error') return false;
  return all.findIndex((x) => x.category === 'error' && inside(object, x)) < index;
}
