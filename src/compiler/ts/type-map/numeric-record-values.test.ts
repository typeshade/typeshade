import { describe, expect, it } from 'bun:test';
import { countRequests, requestTotal } from '../../../testing/typescript-api-handles.js';
import { withSourceUnit } from '../program/compile-unit.js';
import { withSharedApi } from '../program/session.js';
import { numericRecordValues } from './numeric-record-values.js';
import { withTypeQueries } from './type-queries.js';
import { compileTsSource } from '../source-file.js';

const ONE_RECORD = `"use typeshade";
export function f(t: Record<0 | 1, f32>): f32 { return t[0]; }
`;
const TWO_RECORDS = `"use typeshade";
export function f(t: Record<0 | 1, f32>, u: Record<0 | 1 | 2, f32>): f32 { return t[0] + u[2]; }
`;
const NO_RECORD = `"use typeshade";
export function f(t: f32): f32 { return t; }
`;

function requestsOf(source: string): ReadonlyMap<string, number> {
  compileTsSource(source);
  return withSharedApi((api) => {
    const { value, requests } = countRequests(api, () => compileTsSource(source));
    expect(value.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    return requests;
  });
}

describe('numericRecordValues inside a compile', () => {
  it('opens one snapshot and no twin of the text, with or without a Record', () => {
    for (const source of [NO_RECORD, ONE_RECORD, TWO_RECORDS]) {
      const requests = requestsOf(source);
      expect(requests.get('createSnapshot')).toBe(1);
      expect(requests.get('createSourceFile')).toBeUndefined();
    }
  });

  it('asks the checker of that snapshot twice for each Record node and for nothing else', () => {
    const none = requestsOf(NO_RECORD);
    const one = requestsOf(ONE_RECORD);
    expect(one.get('getTypeFromTypeNode')).toBe(2);
    expect(requestTotal(one) - requestTotal(none)).toBe(3);
  });

  it('gives the same array length as the key union names', () => {
    const { funcs } = compileTsSource(TWO_RECORDS);
    const sizes = funcs[0]!.params.map((p) => (p.type.kind === 'array' ? p.type.size : undefined));
    expect(sizes).toEqual([2, 3]);
  });

  it('reads a node of another tree through a twin, not through the checker of the unit', () => {
    const other = withSourceUnit('other.ts', 'type K = 1 | 2 | 3;', (unit) => unit.sourceFile);
    const alias = other.statements[0] as unknown as {
      readonly type: import('typescript/ast').TypeNode;
    };
    const values = withSourceUnit('own.ts', '"use typeshade";', (own) =>
      withTypeQueries(own, () => numericRecordValues(alias.type, other)),
    );
    expect(values).toEqual([1, 2, 3]);
  });
});
