import { describe, expect, it } from 'bun:test';
import type { API } from 'typescript/sync';
import { withSourceUnit } from '../compiler/ts/program/compile-unit.js';
import { withSharedApi } from '../compiler/ts/program/session.js';
import { countRequests, requestTotal } from './typescript-api-handles.js';

const SHADER = `"use typeshade";
export function f(x: f32): f32 { return x; }
`;

const transportOf = (api: API): unknown =>
  Reflect.get(Reflect.get(api, 'client') as object, 'transport');

describe('countRequests', () => {
  it('counts each request of the client once', () => {
    withSourceUnit('warm.ts', SHADER, () => undefined);
    withSharedApi((api) => {
      const { requests } = countRequests(api, () =>
        withSourceUnit('counted.ts', SHADER, () => undefined),
      );
      expect(requests.get('createSnapshot')).toBe(1);
      expect(requestTotal(requests)).toBe(4);
    });
  });

  it('gives the client its own transport back, also after a throw', () => {
    withSharedApi((api) => {
      const before = transportOf(api);
      countRequests(api, () => undefined);
      expect(transportOf(api)).toBe(before);
      expect(() =>
        countRequests(api, () => {
          throw new Error('inside');
        }),
      ).toThrow('inside');
      expect(transportOf(api)).toBe(before);
    });
  });
});
