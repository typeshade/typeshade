import { describe, expect, it } from 'vitest';
import { withSharedApi } from '../../compiler/ts/program/session.js';
import { countRequests, requestTotal } from '../../testing/typescript-api-handles.js';
import { createTypeshadeLanguageService } from '../service.js';

const URI = '/w/a.shade.ts';

const SHADER = `"use typeshade";
class Light { power: f32 = 1.; }
export function lit(n: vec3, l: vec3, light: Light): f32 {
  const d = max(dot(n, l), 0.);
  return d * light.power;
}
`;

const requestsOfHover = (needle: string): number => {
  const service = createTypeshadeLanguageService();
  service.openDocument(URI, SHADER);
  service.getDiagnostics(URI);
  const position = service.positionAt(URI, SHADER.indexOf(needle));
  return withSharedApi((api) =>
    requestTotal(countRequests(api, () => service.getHover(URI, position)).requests),
  );
};

describe('the round trips of the first hover after the diagnostics of its document', () => {
  it.each([
    ['a local', 'd = max'],
    ['a builtin call', 'max(dot'],
    ['a field read', 'power;'],
  ])('stay under a bound for %s', (_what, needle) => {
    expect(requestsOfHover(needle)).toBeLessThanOrEqual(12);
  });
});
