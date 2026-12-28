// Verifies: Rule 3.2
import { ScriptTarget } from "typescript/ast";
import { ModuleKind } from "typescript/sync";
import { describe, expect, it } from "bun:test";
import {
  NO_LIBRARY_WARNING,
  bothRefuse,
  bothTake,
} from "../../../../testing/both-halves.js";
import { TS_CODES } from "../../codes.js";
import { withSharedApi } from "../../program/session.js";

function javascript(source: string, args: readonly number[]): number {
  const js = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: {
        module: ModuleKind.CommonJS,
        target: ScriptTarget.ES2022,
      },
    }),
  ).outputText;
  const exports: Record<string, (...a: number[]) => number> = {};
  new Function("exports", "f32", "i32", js)(
    exports,
    Math.fround,
    (v: number) => v | 0,
  );
  return exports["h"]!(...args);
}

const helper = (body: string, head = ""): string =>
  `"use typeshade";\n${head}export function h(i: i32): f32 {\n${body}\n}\n`;

const loop = (cases: string): string =>
  helper(
    `  let x = 9.;\n  let s = 0.;\n  for (let n: i32 = 0; n < 2; n++) {\n` +
      `    switch (n + i) {\n${cases}\n    }\n    s += x;\n  }\n  return s;`,
  );

const flat = (decl: string, cases: string, head = ""): string =>
  helper(
    `${decl}  let s = 0.;\n  switch (i) {\n${cases}\n  }\n  s += x * 100.;\n  return s;`,
    head,
  );

const ARM = "case 0: let x = 6.; s += x; break;\ndefault: break;";

const union = (cases: string): string =>
  `"use typeshade";\ntype Shape = { kind: 'a'; r: f32 } | { kind: 'b'; w: f32 };\n` +
  `function area(sh: Shape): f32 {\n  let x = 9.;\n  let s = 0.;\n` +
  `  switch (sh.kind) {\n${cases}\n  }\n  s += x * 100.;\n  return s;\n}\n` +
  `export function h(i: i32): f32 {\n` +
  `  if (i == 0) {\n    return area({ kind: 'a', r: 1. });\n  }\n` +
  `  return area({ kind: 'b', w: 1. });\n}\n`;

const TAKEN: readonly (readonly [string, string])[] = [
  ["a let of a case in a loop body", loop(ARM)],
  [
    "a braced clause",
    loop("case 0: { let x = 6.; s += x; break; }\ndefault: break;"),
  ],
  [
    "a clause that declares nothing",
    loop("case 0: x += 1.; break;\ndefault: break;"),
  ],
  ["a switch with no loop around it", flat("  let x = 9.;\n", ARM)],
  [
    "a const",
    flat(
      "  const x = 9.;\n",
      "case 0: const x = 6.; s += x; break;\ndefault: break;",
    ),
  ],
  [
    "a let of the default clause",
    flat("  let x = 9.;\n", "default: let x = 6.; s += x;"),
  ],
  ["a let that shadows a module const", flat("", ARM, "const x = 9.;\n")],
  [
    "a const that shadows a module const",
    flat(
      "",
      "case 0: const x = 6.; s += x; break;\ndefault: break;",
      "const x = 9.;\n",
    ),
  ],
  ["a let that shadows a module variable", flat("", ARM, "let x: f32 = 9.;\n")],
  [
    "a destructured const",
    flat(
      "  let x = 9.;\n",
      "case 0: const [x] = [6.]; s += x; break;\ndefault: break;",
    ),
  ],
  [
    "two switches that declare one name",
    helper(
      `  let x = 9.;\n  let s = 0.;\n  switch (i) {\n${ARM}\n  }\n  s += x * 100.;\n` +
        `  switch (i) {\ncase 0: let x = 4.; s += x * 10000.; break;\ndefault: break;\n  }\n` +
        `  return s + x * 1000000.;`,
    ),
  ],
  [
    "nested switches that declare one name",
    flat(
      "  let x = 9.;\n",
      "case 0: let x = 6.; switch (i) { case 0: let x = 4.; s += x; break; default: break; } " +
        "s += x * 10.; break;\ndefault: break;",
    ),
  ],
  [
    "a name that a later declaration reuses",
    helper(
      `  let s = 0.;\n  switch (i) {\ncase 0: let y = 6.; s += y; break;\ndefault: break;\n  }\n` +
        `  let y = 2.;\n  return s + y * 100.;`,
    ),
  ],
  [
    "a switch over a union",
    union("case 'a': let x = 6.; s += x; break;\ndefault: break;"),
  ],
  [
    "the default of a switch over a union",
    union("case 'a': break;\ndefault: let x = 6.; s += x;"),
  ],
];

describe("a let or a const written directly in a case clause ends with its switch (#3305)", () => {
  for (const [form, source] of TAKEN) {
    it(`reads the outer binding after ${form}`, () => {
      const halves = bothTake(source, {
        allowedWarnings: [NO_LIBRARY_WARNING],
      });
      for (const i of [0, 1])
        expect(halves.result.eval("h", [i])).toBe(javascript(source, [i]));
    });
  }

  const after = helper(
    `  let s = 0.;\n  switch (i) {\ncase 0: let y = 6.; s += y; break;\ndefault: break;\n  }\n` +
      `  return s + y;`,
  );

  it("refuses a read after the switch of a name that only a clause declares", () => {
    bothRefuse(after, TS_CODES.UNKNOWN_NAME, 'Unknown identifier "y".');
  });

  it("names the outer binding in the WGSL and the GLSL of a fragment entry", () => {
    const halves = bothTake(
      `"use typeshade";\ndeclare const i: uniform<i32>;\n@fragment export function f(): vec4 {\n` +
        `  let x = 9.;\n  let s = 0.;\n  switch (i) {\n${ARM}\n  }\n  s += x;\n  return vec4(s);\n}\n`,
    );
    for (const text of [halves.result.wgsl!, halves.result.glsl!.fragment]) {
      const read = /\}\s*\}\s*s \+= (\w+);/.exec(text)?.[1];
      expect(read).toBeDefined();
      expect(text).toMatch(new RegExp(`(var|float) ${read!}(: f32)? = 9\\.0;`));
    }
  });
});
