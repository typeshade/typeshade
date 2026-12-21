import { describe, expect, it } from "vitest";
import { withSharedApi } from "../../compiler/ts/program/session.js";
import {
  countRequests,
  requestTotal,
} from "../../testing/typescript-api-handles.js";
import { createTypeshadeLanguageService } from "../service.js";

const SHADER = `"use typeshade";
class Light {
  power: f32;
}
const light = uniform<Light>(0, 0);
function lit(n: vec3, l: vec3, albedo: vec3, k: f32): vec3 {
  const d = max(dot(n, l), 0.);
  const e = d * k + light.power;
  return albedo * e + albedo * 0.1;
}
@fragment
export function fs(): vec4 {
  const c = lit(vec3(0., 1., 0.), vec3(1., 0., 0.), vec3(1., 1., 1.), 0.5);
  return vec4(c, 1.);
}
`;

describe("the round trips of a semantic tokens request", () => {
  it("batch the symbols, the aliases and the types of every identifier", () => {
    const service = createTypeshadeLanguageService();
    service.openDocument("/w/a.shade.ts", SHADER);
    service.getDiagnostics("/w/a.shade.ts");
    const { requests } = withSharedApi((api) =>
      countRequests(api, () => service.getSemanticTokens("/w/a.shade.ts")),
    );
    expect(requests.get("getSymbolAtLocation") ?? 0).toBe(0);
    expect(requests.get("getSymbolsAtLocations") ?? 0).toBeLessThanOrEqual(4);
    expect(requestTotal(requests)).toBeLessThanOrEqual(4);
  });

  it("stay within six batches for an import alias and a union", () => {
    const service = createTypeshadeLanguageService({
      readDocument: (uri) =>
        uri.endsWith("b.shade.ts")
          ? "export function twice(x: f32): f32 { return x * 2.; }\n"
          : undefined,
    });
    const source = `"use typeshade";
import { twice } from './b.shade.ts';
export function g(a: f32 | undefined, b: f32): f32 {
  return twice(a ?? b);
}
`;
    service.openDocument("/w/a.shade.ts", source);
    service.getDiagnostics("/w/a.shade.ts");
    const { requests } = withSharedApi((api) =>
      countRequests(api, () => service.getSemanticTokens("/w/a.shade.ts")),
    );
    expect(requestTotal(requests)).toBeLessThanOrEqual(6);
  });
});
