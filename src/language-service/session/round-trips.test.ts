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
