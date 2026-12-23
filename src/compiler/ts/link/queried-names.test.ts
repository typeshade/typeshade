import { describe, expect, it, spyOn } from 'bun:test';
import { linkProgram } from '../link.js';
import { withSharedApi } from '../program/session.js';
import type { Files } from './differential-link.fixture.js';

interface Client {
  apiRequest(method: string, params: { locations?: unknown[] }): unknown;
  apiRequestBinary(method: string, params: unknown): unknown;
}

function requestsOf(files: Files) {
  const client = withSharedApi((api) => (api as unknown as { client: Client }).client);
  const plain = spyOn(client, 'apiRequest');
  const binary = spyOn(client, 'apiRequestBinary');
  try {
    const result = linkProgram(
      [{ fileName: '/w/main.shade.ts', text: files['/w/main.shade.ts']! }],
      { readDocument: (fileName) => files[fileName] },
    );
    const calls = [...plain.mock.calls, ...binary.mock.calls];
    return {
      result,
      count: (method: string): number => calls.filter(([called]) => called === method).length,
      locations: plain.mock.calls
        .filter(([method]) => method === 'getSymbolsAtLocations')
        .map(([, params]) => params.locations!.length),
    };
  } finally {
    plain.mockRestore();
    binary.mockRestore();
  }
}

const D = '"use typeshade";\n';

const main = (body: string): string =>
  `${D}import { a } from "./a.shade.ts";\nimport { b } from "./b.shade.ts";\n${body}`;

const library = (name: string, body: string): string =>
  `${D}export function ${name}(x: f32): f32 { ${body} }\n`;

const files = (body: string, a = 'return x;', b = 'return x;'): Files => ({
  '/w/main.shade.ts': main(body),
  '/w/a.shade.ts': library('a', a),
  '/w/b.shade.ts': library('b', b),
});

describe('the requests of a link', () => {
  it('parse each imported file once', () => {
    const { result, count } = requestsOf(
      files('export function f(): f32 { return a(1.) + b(2.); }\n'),
    );
    expect(result.diagnostics).toEqual([]);
    expect(count('createSourceFile')).toBe(3);
  });

  it('ask for symbols in one batch when no local is renamed', () => {
    const { count } = requestsOf(
      files(
        'export function f(p: f32): f32 { const q = a(p); return q + b(q); }\n',
        'const r = x * 2.; return r;',
      ),
    );
    expect(count('getSymbolsAtLocations')).toBe(1);
    expect(count('getSymbolAtLocation')).toBe(0);
  });

  it('do not ask for locals or member names', () => {
    const short = requestsOf(files('export function f(p: f32): f32 { return a(p) + b(p); }\n'));
    const long = requestsOf(
      files(
        'export function f(p: f32): f32 { const q = p; const r = q * q; { let s = r.x + q.y; s = s + p; } return a(p) + b(p); }\n',
      ),
    );
    expect(long.locations).toEqual(short.locations);
  });

  it('ask for the renamed locals in one further batch', () => {
    const { result, count } = requestsOf(
      files(
        'export function f(p: f32): f32 { return a(p) + b(p); }\n',
        'const f = x; return f + f + f;',
        'const a = x; return a + a + a;',
      ),
    );
    expect(result.source).toContain('b_a');
    expect(count('getSymbolsAtLocations')).toBe(2);
    expect(count('getSymbolAtLocation')).toBe(0);
  });

  it('ask for the members of a module namespace in the batch', () => {
    const { result, count } = requestsOf({
      '/w/main.shade.ts': `${D}import * as ns from "./a.shade.ts";\nimport { again } from "./b.shade.ts";\nexport function f(): f32 { return ns.a(1.) + ns.a(2.) + ns.c() + again.a(3.) + again.c(); }\n`,
      '/w/a.shade.ts': `${library('a', 'return x;')}export function c(): f32 { return 1.; }\n`,
      '/w/b.shade.ts': `${D}import * as again from "./a.shade.ts";\nexport { again };\n`,
    });
    expect(result.diagnostics).toEqual([]);
    expect(count('getSymbolsAtLocations')).toBe(1);
    expect(count('getSymbolAtLocation')).toBe(0);
  });
});
