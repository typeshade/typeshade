import { describe, expect, it } from 'bun:test';
import { withSharedApi } from '../../compiler/ts/program/session.js';
import { countRequests, requestTotal } from '../../testing/typescript-api-handles.js';
import { createTypeshadeLanguageService } from '../service.js';

const SHADER = `"use typeshade";
export function lit(n: vec3, l: vec3, albedo: vec3): vec3 {
  const d = max(dot(n, l), 0.);
  return albedo * d + albedo * 0.1;
}
`;

const requestsOf = <T>(run: () => T): number =>
  withSharedApi((api) => requestTotal(countRequests(api, run).requests));

describe('the round trips of a diagnostics request', () => {
  it('make none when nothing changed since the last answer', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument('/w/a.shade.ts', SHADER);
    service.getDiagnostics('/w/a.shade.ts');
    expect(requestsOf(() => service.getDiagnostics('/w/a.shade.ts'))).toBe(0);
  });

  it.each([
    ['refuses', 'export function f(): i32 { return zzz; }', 'zzz'],
    [
      'refuses with an import that the projection rewrites',
      'import { lit } from "./a.shade.ts";\nexport const x = zzz;',
      'zzz',
    ],
  ])('keep the analysis of a file that the compiler %s', (_, body, name) => {
    const service = createTypeshadeLanguageService();
    const uri = '/w/b.shade.ts';
    const text = `"use typeshade";\n${body}\n`;
    service.openDocument(
      '/w/a.shade.ts',
      '"use typeshade";\nexport function lit(a: vec2<f32>): f32 { return a.x; }\n',
    );
    service.openDocument(uri, text);
    try {
      const first = service.getDiagnostics(uri);
      expect(first.map((d) => d.source)).toContain('typeshade');
      expect(first.some((d) => d.message.includes(name))).toBe(true);
      expect(requestsOf(() => expect(service.getDiagnostics(uri)).toEqual(first))).toBe(0);
    } finally {
      service.closeDocument(uri);
      service.closeDocument('/w/a.shade.ts');
    }
  });

  it('read both lists of TypeScript diagnostics in one batch', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument('/w/a.shade.ts', SHADER);
    const { requests } = withSharedApi((api) =>
      countRequests(api, () => service.getDiagnostics('/w/a.shade.ts')),
    );
    expect(requests.get('batchRequests')).toBe(1);
    expect(requests.get('getSemanticDiagnostics') ?? 0).toBe(0);
  });

  it('stay under a bound for a small document after one edit', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument('/w/a.shade.ts', SHADER);
    service.getDiagnostics('/w/a.shade.ts');
    service.updateDocument('/w/a.shade.ts', `${SHADER}\n`);
    expect(requestsOf(() => service.getDiagnostics('/w/a.shade.ts'))).toBeLessThanOrEqual(40);
  });
});
