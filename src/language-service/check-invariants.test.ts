import { describe, expect, it } from 'vitest';
import { checkDocuments, checkOpenDocument, type CheckDocument } from './check.js';
import { createTypeshadeLanguageService } from './service.js';

const doc = (path: string, text: string): CheckDocument => ({ path, uri: `/p/${path}`, text });

const PROGRAMS: Record<string, string> = {
  valid: '"use typeshade";\nexport function f(x: f32): f32 {\n  return x\n}\n',
  parseError: '"use typeshade";\nexport function f(x: f32): f32 {\n  return x +\n}\n',
  unknownName: '"use typeshade";\nexport function f(x: f32): f32 {\n  return sqroot(x)\n}\n',
  mismatch: '"use typeshade";\nexport function f(x: f32): f32 {\n  return true\n}\n',
  glslShortfall:
    '"use typeshade";\ndeclare const scale: uniform<array<vec4, 2>>;\n\n' +
    '@fragment export function fs(): vec4 {\n  return scale[0];\n}\n',
};

const spelled = (code: string | number): string => (typeof code === 'number' ? `TS${code}` : code);

describe('checkOpenDocument adds the backends verdict and nothing else', () => {
  for (const [name, text] of Object.entries(PROGRAMS)) {
    it(`reports the service list and at most TS8015 for ${name}`, () => {
      const service = createTypeshadeLanguageService();
      const file = doc(`${name}.shade.ts`, text);
      service.openDocument(file.uri, text);
      const editor = service
        .getDiagnostics(file.uri)
        .map((d) => `${d.range.start.line}:${spelled(d.code)}`);
      const checked = checkOpenDocument(service, file);
      const withoutBackend = checked.filter((d) => d.code !== 'TS8015');
      expect(withoutBackend.map((d) => `${d.line - 1}:${d.code}`)).toEqual(editor);
      const backend = checked.filter((d) => d.code === 'TS8015');
      expect(backend.length).toBe(name === 'glslShortfall' ? 1 : 0);
    });
  }

  it('never copies a parse error as TS8030 or keeps TS2552 beside the compiler spelling fix', () => {
    for (const name of ['parseError', 'unknownName']) {
      const report = checkDocuments([doc(`${name}.shade.ts`, PROGRAMS[name]!)]);
      const codes = report.diagnostics.map((d) => d.code);
      expect(codes).not.toContain('TS8030');
      expect(codes).not.toContain('TS2552');
      expect(new Set(codes).size).toBe(codes.length);
      expect(report.errors).toBeGreaterThan(0);
    }
  });

  it('answers the same twice for the same open document', () => {
    const service = createTypeshadeLanguageService();
    const file = doc('twice.shade.ts', PROGRAMS.glslShortfall!);
    service.openDocument(file.uri, file.text);
    expect(checkOpenDocument(service, file)).toEqual(checkOpenDocument(service, file));
  });
});
