import { SyntaxKind } from 'typescript/ast';
import { parseSourceFile } from './program/source-file.js';
import { describe, expect, it } from 'bun:test';
import { bothRefuse } from '../../testing/both-halves.js';
import { TS_CODES } from './codes.js';
import { hostFace } from './host-face.js';

const HEAD = '"use typeshade";\nexport function f(x: f32): f32 {\n  return x;\n}\n';

const HOSTILE = '"a }; globalThis.__X = 1; export { __ts_x0 as b"';

const LIB = `${HEAD}export { f as ${HOSTILE} };\n`;

function face(source: string, files: Readonly<Record<string, string>> = {}) {
  return hostFace(source, {
    fileName: '/app/m.shade.ts',
    readDocument: (name) => files[name],
  });
}

const kindsOf = (code: string): string[] =>
  parseSourceFile('m.mjs', code).statements.map((s) => SyntaxKind[s.kind]!);

describe('the host face of an export under a string name', () => {
  it('writes no module and no view for the hostile name, and names the refusal', () => {
    const r = face(LIB);
    expect(r.diagnostics.filter((d) => d.category === 'error').map((d) => d.code)).toEqual([
      TS_CODES.UNSUPPORTED,
    ]);
    expect(r.code).toBeUndefined();
    expect(r.view).toBeUndefined();
  });

  it('writes a module whose statements are the declarations and one export list', () => {
    const r = face(`${HEAD}export { f as g };\n`);
    expect(r.diagnostics).toEqual([]);
    const kinds = kindsOf(r.code!);
    expect(kinds).not.toContain('ExpressionStatement');
    expect(kinds.filter((k) => k === 'ExportDeclaration')).toHaveLength(1);
  });

  it('refuses a string name an imported file writes, where the importer re-exports its names', () => {
    const lib = '/app/lib.shade.ts';
    const r = face('"use typeshade";\nexport * from "./lib.shade.ts";\n', { [lib]: LIB });
    const errors = r.diagnostics.filter((d) => d.category === 'error');
    expect(errors.map((d) => [d.code, d.fileName])).toEqual([[TS_CODES.UNSUPPORTED, lib]]);
    expect(r.code).toBeUndefined();
  });

  it('refuses a string name the entry writes for what it imports', () => {
    const lib = '/app/lib.shade.ts';
    const source = `"use typeshade";\nimport { f } from "./lib.shade.ts";\nexport { f as ${HOSTILE} };\n`;
    const r = face(source, { [lib]: `${HEAD}` });
    expect(r.diagnostics.filter((d) => d.category === 'error').map((d) => d.code)).toEqual([
      TS_CODES.UNSUPPORTED,
    ]);
    expect(r.code).toBeUndefined();
  });

  it('refuses the same source in the editor', () => {
    const written = HOSTILE;
    bothRefuse(
      LIB,
      TS_CODES.UNSUPPORTED,
      `An export under a string name, ${written}, is not supported yet: name the export with an identifier, as in "export { f as g }".`,
    );
  });
});
