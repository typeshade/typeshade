import { describe, expect, it } from 'bun:test';
import { withSharedApi } from '../../compiler/ts/program/session.js';
import { countRequests, requestTotal } from '../../testing/typescript-api-handles.js';
import { createTypeshadeLanguageService } from '../service.js';

const URI = '/w/picks.shade.ts';

const shaderWith = (uses: number): string =>
  `"use typeshade";\nclass U { tint: vec4 = vec4(1.); }\ndeclare const u: uniform<U>;\n` +
  `function f(v: vec3): vec2 {\n  let s = u.tint.xy;\n` +
  '  s = s + v.xy;\n'.repeat(uses) +
  '  return s;\n}\n';

type Service = ReturnType<typeof createTypeshadeLanguageService>;

const requestsOf = (uses: number, ask: (service: Service, offset: number) => unknown): number => {
  const service = createTypeshadeLanguageService();
  const source = shaderWith(uses);
  service.openDocument(URI, source);
  try {
    service.getDiagnostics(URI);
    return withSharedApi((api) =>
      requestTotal(countRequests(api, () => ask(service, source.indexOf('v.xy') + 2)).requests),
    );
  } finally {
    service.closeDocument(URI);
  }
};

const references = (service: Service, offset: number): unknown =>
  service.getReferences(URI, service.positionAt(URI, offset));
const definition = (service: Service, offset: number): unknown =>
  service.getDefinition(URI, service.positionAt(URI, offset));
const hover = (service: Service, offset: number): unknown =>
  service.getHover(URI, service.positionAt(URI, offset));

describe('the round trips of a request on a pick', () => {
  it('do not grow with the uses of the pick in the file', () => {
    expect(requestsOf(40, references)).toBe(requestsOf(1, references));
  });

  it.each([
    ['references', references, 14],
    ['definition', definition, 5],
    ['hover', hover, 12],
  ] as const)('stay under a bound for %s', (_what, ask, bound) => {
    const found = requestsOf(3, ask);
    expect(found).toBeGreaterThan(0);
    expect(found).toBeLessThanOrEqual(bound);
  });
});
