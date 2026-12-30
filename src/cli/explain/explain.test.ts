import { describe, expect, it } from 'bun:test';
import { NOT_LISTED } from '../../compiler/explain/report.js';
import { runCli, type CliHost } from '../run.js';
import { USAGE } from '../usage.js';

const REPLICA = `"use typeshade";
class U { steps: i32; res: vec2; k: f32; }
declare const u: uniform<U>;
declare const t: texture_2d<f32>;
declare const s: sampler;
function resolveColour(v: vec3, m: f32): vec3 {
  let c = v;
  if (m > 0.5) { c = c * sin(c.x * u.k) + cos(c.y); } else if (m > 0.4) { c = c.zyx * exp(c.z); } else { c = abs(c) ** vec3(2.2); }
  const l = dot(c, vec3(0.2, 0.7, 0.1));
  if (l > 1.) { return mix(c, vec3(l), 0.3) / l; }
  for (let i = 0; i < 12; i++) { c = c * 0.9 + sin(c.yzx * f32(i)); }
  return clamp(c, vec3(0.), vec3(1.));
}
@fragment
export function fs(pos: builtin<"position">): vec4 {
  let a = vec3(0.);
  for (let i = 0; i < 264; i++) { a = a + resolveColour(a * f32(i), a.x); if (a.x > 9.) { break; } }
  a = a + resolveColour(a.yzx, 0.1) + resolveColour(a.zyx, 0.45) + resolveColour(a.xxy, 0.7);
  for (let i = 0; i < 2000; i++) { a = a * 0.99 + sin(a); }
  return vec4(a, 1.);
}
`;

const MIXED = `"use typeshade";
import { noise } from "./lib.shade.ts";
declare const xs: storage<f32[], "read_write">;
declare const t: texture_multisampled_2d<f32>;
@fragment
export function fs(p: builtin<"position">): vec4 {
  let a = textureLoad(t, vec2i(p.xy), 0);
  while (a.x < 4.) { a += vec4(noise(a.x)); }
  return a;
}
@compute([64])
export function cs(id: builtin<"global_invocation_id">): void { xs[id.x] = noise(f32(id.x)); }
export function total(values: f32[]): f32 { let s = 0.; for (const v of values) { s += v; } return s; }
`;

const LIB = `"use typeshade";
export function noise(x: f32): f32 {
  const ys = Array.from({ length: 12 }, (_, i) => f32(i) * x);
  let s = 0.;
  for (let i = 0; i < 3; i++) { s += sin(ys[i] * x); }
  return s;
}
`;

const NO_ENTRY = `"use typeshade";\nexport function twice(x: f32): f32 { return x * 2.; }\n`;
const NO_GLSL = `"use typeshade";
declare const scale: uniform<array<array<vec4, 2>, 2>>;
@fragment
export function a(): vec4 { return scale[0][0]; }
`;
const BAD = `"use typeshade";\nexport function f(x: f32): f32 { return colr; }\n`;

function run(argv: readonly string[], files: Readonly<Record<string, string>>) {
  const out: string[] = [];
  const err: string[] = [];
  const host: CliHost = {
    cwd: '/p',
    readFile: (path) => files[path],
    writeFile: () => {
      throw new Error('typeshade explain writes no file');
    },
    isSymbolicLink: () => false,
    realPath: (path) => path,
    kind(path) {
      if (files[path] !== undefined) return 'file';
      return Object.keys(files).some((f) => f.startsWith(`${path}/`)) ? 'directory' : undefined;
    },
    list(path) {
      const inside = Object.keys(files).filter((f) => f.startsWith(`${path}/`));
      return [...new Set(inside.map((f) => f.slice(path.length + 1).split('/')[0]!))];
    },
    stdout: (text) => void out.push(text),
    stderr: (text) => void err.push(text),
  };
  const status = runCli(argv, host, { version: '9.9.9' });
  return { status, stdout: out.join(''), stderr: err.join('') };
}

const FILES = {
  '/p/src/map.shade.ts': REPLICA,
  '/p/src/mixed.shade.ts': MIXED,
  '/p/src/lib.shade.ts': LIB,
};

interface Sized {
  readonly characters: number;
  readonly noSourceLine: number;
  readonly functions: readonly {
    readonly id: number;
    readonly name: string;
    readonly characters: number;
    readonly emittedFunctions: number;
    readonly callSitesInlined: number;
  }[];
}

const ADDED = new Set([
  'operations',
  'noSourceLineOperations',
  'operationsInOneTurn',
  'writtenOperations',
]);

const parsedWithoutOperations = (json: string): unknown =>
  JSON.parse(json, (key, value: unknown) => (ADDED.has(key) ? undefined : value));

describe('typeshade explain', () => {
  it('finds the costly helper and the loops of the program of the issue', () => {
    const { status, stdout, stderr } = run(['explain', 'src/map.shade.ts'], FILES);
    expect({ status, stderr }).toEqual({ status: 0, stderr: '' });
    expect(stdout).toMatchInlineSnapshot(`
      "src/map.shade.ts

      fs, @fragment, line 15

                                                as written   WGSL   GLSL
        math calls in one run, at most                6272   6272   6272
        arithmetic in one run, at most               26947  26947  26947
        characters in the functions it reaches                989    871
        texture reads in one run, at least                      0      0
        texture reads in one run, at most                       0      0

        one run, by branch     in             math calls  arithmetic
        line 8   if            resolveColour        6272       26947
        line 8   else if       resolveColour        6005       26680
        line 8   else          resolveColour        6272       26413
        line 10  if            resolveColour        3068       10927
        line 10  if not taken  resolveColour        6272       26947
        and 1 branch with no operation; --format json gives all

        loops    turns  at most in one run  math calls in one turn  arithmetic in one turn    WGSL    GLSL  why it stays a loop
        line 17    264                 264                      16                      71  1 loop  1 loop  more than 8 turns
        line 11     12                3204                       1                       5  1 loop  1 loop  more than 8 turns
        line 19   2000                2000                       1                       4  1 loop  1 loop  more than 8 turns

        functions             line  at most in one run  math calls  arithmetic      WGSL      GLSL  called at line    in the text
        resolveColour            6                 267        4272       17622  508  51%  456  52%  17, 18 (3 times)  1 function
        fs                      15                   1        2000        9325  481  49%  415  48%  the entry         1 function
        no source line known                                     0           0    0   0%    0   0%

      A generic function, a member of a generic class and a function that takes a function are not listed when nothing calls them, because the compiled program does not hold them.

      "
    `);
  });

  it('names what it does not know, what a target refuses and what is not reported yet', () => {
    const { status, stdout } = run(['explain', 'src/mixed.shade.ts'], FILES);
    expect(status).toBe(0);
    expect(stdout).toMatchInlineSnapshot(`
      "src/mixed.shade.ts

      fs, @fragment, line 6

        GLSL cannot hold this entry: backend 'glsl-es300' cannot emit this module — missing capabilities: msaaTextureLoad

                                                as written  WGSL
        math calls, unknown loops once                  3+    3+
        arithmetic, unknown loops once                 53+   45+
        characters in the functions it reaches               606
        texture reads in one run, at least                     1
        texture reads in one run, at most                      1

        loops                           turns  at most in one run  math calls in one turn  arithmetic in one turn         WGSL  why it stays a loop
        line 8                        unknown             unknown                       3                      45       1 loop  the compiler cannot count its turns
        line 3 of src/lib.shade.ts *       12             unknown                       0                       3       1 loop  more than 8 turns
        line 5 of src/lib.shade.ts          3             unknown                       -                       -  written out
        * the compiler wrote this loop for the code at that line, such as an array method

        no source line known has the most operations: the compiler wrote that code, or shared it with a function that this entry does not reach
        functions                                  line  at most in one run  math calls  arithmetic      WGSL  called at line         in the text
        (arrow function, line 3)  3 of src/lib.shade.ts             unknown           0         12+   10   2%  3 of src/lib.shade.ts  1 call site inlined
        noise                     2 of src/lib.shade.ts             unknown          3+          5+  197  33%  8                      1 function
        fs                                            6                   1           0          3+  238  39%  the entry              1 function
        no source line known                                                          0         25+  161  27%

        unknown, line 8: the compiler cannot count its turns

      cs, @compute, line 12

        GLSL cannot hold this entry: backend 'glsl-es300' cannot emit this module — missing capabilities: msaaTextureLoad

                                                as written  WGSL
        math calls in one run, at most                   3     3
        arithmetic in one run, at most                  50    42
        characters in the functions it reaches               483
        texture reads in one run, at least                     0
        texture reads in one run, at most                      0

        loops                         turns  at most in one run  math calls in one turn  arithmetic in one turn         WGSL  why it stays a loop
        line 3 of src/lib.shade.ts *     12                  12                       0                       3       1 loop  more than 8 turns
        line 5 of src/lib.shade.ts        3                   3                       -                       -  written out
        * the compiler wrote this loop for the code at that line, such as an array method

        no source line known has the most operations: the compiler wrote that code, or shared it with a function that this entry does not reach
        functions                                  line  at most in one run  math calls  arithmetic      WGSL  called at line         in the text
        (arrow function, line 3)  3 of src/lib.shade.ts                  12           0          12   10   2%  3 of src/lib.shade.ts  1 call site inlined
        noise                     2 of src/lib.shade.ts                   1           3           5  197  41%  12                     1 function
        cs                                           12                   1           0           0  115  24%  the entry              1 function
        no source line known                                                          0          25  161  33%

      + after a number: a loop whose turns are unknown, or a recursion, counts as one turn, so the number is neither a maximum nor a minimum

      not reported yet: total, line 13, a function that a host calls as a kernel

      A generic function, a member of a generic class and a function that takes a function are not listed when nothing calls them, because the compiled program does not hold them.

      src/mixed.shade.ts:1:1 - warning TS8015: Backend emit failed: backend 'glsl-es300' cannot emit this module — missing capabilities: msaaTextureLoad

      1 "use typeshade";
        ~~~~~~~~~~~~~~~~

      Found 0 errors and 1 warning in 1 file (2 files checked).
      "
    `);
  });

  it('gives the same record as JSON with a version', () => {
    const { status, stdout } = run(['explain', '--format=json', 'src/map.shade.ts'], FILES);
    expect(status).toBe(0);
    const report = parsedWithoutOperations(stdout) as {
      version: number;
      files: { entries: { wgsl: Sized; glsl: Sized }[] }[];
    };
    expect(report.version).toBe(2);
    const [entry] = report.files[0]!.entries;
    const sizes = ({ characters, noSourceLine, functions }: Sized) => ({
      characters,
      noSourceLine,
      functions: functions.map((f) => [f.characters, f.emittedFunctions, f.callSitesInlined]),
    });
    expect(sizes(entry!.wgsl)).toEqual({
      characters: 989,
      noSourceLine: 0,
      functions: [
        [508, 1, 0],
        [481, 1, 0],
      ],
    });
    expect(sizes(entry!.glsl)).toEqual({
      characters: 871,
      noSourceLine: 0,
      functions: [
        [456, 1, 0],
        [415, 1, 0],
      ],
    });
    delete (report.files[0]!.entries[0] as { glsl?: object }).glsl;
    expect(report).toMatchInlineSnapshot(`
      {
        "diagnostics": [],
        "files": [
          {
            "entries": [
              {
                "file": "src/map.shade.ts",
                "id": 1,
                "line": 15,
                "name": "fs",
                "stage": "fragment",
                "wgsl": {
                  "characters": 989,
                  "functions": [
                    {
                      "atMostInOneRun": 267,
                      "callSitesInlined": 0,
                      "calledAt": [
                        {
                          "file": "src/map.shade.ts",
                          "line": 17,
                        },
                        {
                          "file": "src/map.shade.ts",
                          "line": 18,
                        },
                        {
                          "file": "src/map.shade.ts",
                          "line": 18,
                        },
                        {
                          "file": "src/map.shade.ts",
                          "line": 18,
                        },
                      ],
                      "characters": 508,
                      "emittedFunctions": 1,
                      "file": "src/map.shade.ts",
                      "id": 2,
                      "inRecursion": false,
                      "line": 6,
                      "name": "resolveColour",
                      "unknown": [],
                    },
                    {
                      "atMostInOneRun": 1,
                      "callSitesInlined": 0,
                      "calledAt": [],
                      "characters": 481,
                      "emittedFunctions": 1,
                      "file": "src/map.shade.ts",
                      "id": 1,
                      "inRecursion": false,
                      "line": 15,
                      "name": "fs",
                      "unknown": [],
                    },
                  ],
                  "loops": [
                    {
                      "alsoAt": [],
                      "atMostInOneRun": 3204,
                      "byCompiler": false,
                      "copies": 1,
                      "depth": 1,
                      "file": "src/map.shade.ts",
                      "form": "loop",
                      "inFunction": 2,
                      "line": 11,
                      "turns": 12,
                      "unknown": [],
                      "why": "more than 8 turns",
                    },
                    {
                      "alsoAt": [],
                      "atMostInOneRun": 2000,
                      "byCompiler": false,
                      "copies": 1,
                      "depth": 1,
                      "file": "src/map.shade.ts",
                      "form": "loop",
                      "inFunction": 1,
                      "line": 19,
                      "turns": 2000,
                      "unknown": [],
                      "why": "more than 8 turns",
                    },
                    {
                      "alsoAt": [],
                      "atMostInOneRun": 264,
                      "byCompiler": false,
                      "copies": 1,
                      "depth": 1,
                      "file": "src/map.shade.ts",
                      "form": "loop",
                      "inFunction": 1,
                      "line": 17,
                      "turns": 264,
                      "unknown": [],
                      "why": "more than 8 turns",
                    },
                  ],
                  "noSourceLine": 0,
                  "textureReads": {
                    "atLeast": 0,
                    "atMost": 0,
                    "includes": [],
                    "unknown": [],
                  },
                },
                "writtenBranches": [
                  {
                    "arms": [
                      {
                        "column": 3,
                        "kind": "if",
                        "line": 8,
                      },
                      {
                        "column": 55,
                        "kind": "else if",
                        "line": 8,
                      },
                      {
                        "column": 99,
                        "kind": "else",
                        "line": 8,
                      },
                    ],
                    "column": 3,
                    "file": "src/map.shade.ts",
                    "function": 2,
                    "kind": "if",
                    "line": 8,
                  },
                  {
                    "arms": [
                      {
                        "column": 3,
                        "kind": "if",
                        "line": 10,
                      },
                      {
                        "column": 3,
                        "kind": "if not taken",
                        "line": 10,
                      },
                    ],
                    "column": 3,
                    "file": "src/map.shade.ts",
                    "function": 2,
                    "kind": "if",
                    "line": 10,
                  },
                  {
                    "arms": [
                      {
                        "column": 75,
                        "kind": "if",
                        "line": 17,
                      },
                      {
                        "column": 75,
                        "kind": "if not taken",
                        "line": 17,
                      },
                    ],
                    "column": 75,
                    "file": "src/map.shade.ts",
                    "function": 1,
                    "kind": "if",
                    "line": 17,
                  },
                ],
              },
            ],
            "file": "src/map.shade.ts",
            "notReported": [],
            "reachedByNoEntry": [],
          },
        ],
        "notListed": "A generic function, a member of a generic class and a function that takes a function are not listed when nothing calls them, because the compiled program does not hold them.",
        "typeshade": "9.9.9",
        "version": 2,
      }
    `);
  });

  it('gives null for unknown in JSON, with the line and the reason', () => {
    const { stdout } = run(['explain', '--format', 'json', 'src/mixed.shade.ts'], FILES);
    const [file] = (
      parsedWithoutOperations(stdout) as { files: { entries: Record<string, unknown>[] }[] }
    ).files;
    expect(file).toMatchInlineSnapshot(`
      {
        "entries": [
          {
            "file": "src/mixed.shade.ts",
            "glsl": {
              "refused": "backend 'glsl-es300' cannot emit this module — missing capabilities: msaaTextureLoad",
            },
            "id": 1,
            "line": 6,
            "name": "fs",
            "stage": "fragment",
            "wgsl": {
              "characters": 606,
              "functions": [
                {
                  "atMostInOneRun": 1,
                  "callSitesInlined": 0,
                  "calledAt": [],
                  "characters": 238,
                  "emittedFunctions": 1,
                  "file": "src/mixed.shade.ts",
                  "id": 1,
                  "inRecursion": false,
                  "line": 6,
                  "name": "fs",
                  "unknown": [],
                },
                {
                  "atMostInOneRun": null,
                  "callSitesInlined": 0,
                  "calledAt": [
                    {
                      "file": "src/mixed.shade.ts",
                      "line": 8,
                    },
                  ],
                  "characters": 197,
                  "emittedFunctions": 1,
                  "file": "src/lib.shade.ts",
                  "id": 2,
                  "inRecursion": false,
                  "line": 2,
                  "name": "noise",
                  "unknown": [
                    {
                      "file": "src/mixed.shade.ts",
                      "line": 8,
                      "reason": "the compiler cannot count its turns",
                    },
                  ],
                },
                {
                  "atMostInOneRun": null,
                  "callSitesInlined": 1,
                  "calledAt": [
                    {
                      "file": "src/lib.shade.ts",
                      "line": 3,
                    },
                  ],
                  "characters": 10,
                  "emittedFunctions": 0,
                  "file": "src/lib.shade.ts",
                  "id": 3,
                  "inRecursion": false,
                  "line": 3,
                  "name": "(arrow function, line 3)",
                  "unknown": [
                    {
                      "file": "src/mixed.shade.ts",
                      "line": 8,
                      "reason": "the compiler cannot count its turns",
                    },
                  ],
                },
              ],
              "loops": [
                {
                  "alsoAt": [],
                  "atMostInOneRun": null,
                  "byCompiler": true,
                  "copies": 1,
                  "depth": 1,
                  "file": "src/lib.shade.ts",
                  "form": "loop",
                  "inFunction": null,
                  "line": 3,
                  "turns": 12,
                  "unknown": [
                    {
                      "file": "src/mixed.shade.ts",
                      "line": 8,
                      "reason": "the compiler cannot count its turns",
                    },
                  ],
                  "why": "more than 8 turns",
                },
                {
                  "alsoAt": [],
                  "atMostInOneRun": null,
                  "byCompiler": false,
                  "copies": 0,
                  "depth": 1,
                  "file": "src/lib.shade.ts",
                  "form": "written-out",
                  "inFunction": 2,
                  "line": 5,
                  "turns": 3,
                  "unknown": [
                    {
                      "file": "src/mixed.shade.ts",
                      "line": 8,
                      "reason": "the compiler cannot count its turns",
                    },
                  ],
                  "why": null,
                },
                {
                  "alsoAt": [],
                  "atMostInOneRun": null,
                  "byCompiler": false,
                  "copies": 1,
                  "depth": 1,
                  "file": "src/mixed.shade.ts",
                  "form": "loop",
                  "inFunction": 1,
                  "line": 8,
                  "turns": null,
                  "unknown": [
                    {
                      "file": "src/mixed.shade.ts",
                      "line": 8,
                      "reason": "the compiler cannot count its turns",
                    },
                  ],
                  "why": "the compiler cannot count its turns",
                },
              ],
              "noSourceLine": 161,
              "textureReads": {
                "atLeast": 1,
                "atMost": 1,
                "includes": [],
                "unknown": [],
              },
            },
            "writtenBranches": [],
          },
          {
            "file": "src/mixed.shade.ts",
            "glsl": {
              "refused": "backend 'glsl-es300' cannot emit this module — missing capabilities: msaaTextureLoad",
            },
            "id": 4,
            "line": 12,
            "name": "cs",
            "stage": "compute",
            "wgsl": {
              "characters": 483,
              "functions": [
                {
                  "atMostInOneRun": 1,
                  "callSitesInlined": 0,
                  "calledAt": [
                    {
                      "file": "src/mixed.shade.ts",
                      "line": 12,
                    },
                  ],
                  "characters": 197,
                  "emittedFunctions": 1,
                  "file": "src/lib.shade.ts",
                  "id": 2,
                  "inRecursion": false,
                  "line": 2,
                  "name": "noise",
                  "unknown": [],
                },
                {
                  "atMostInOneRun": 1,
                  "callSitesInlined": 0,
                  "calledAt": [],
                  "characters": 115,
                  "emittedFunctions": 1,
                  "file": "src/mixed.shade.ts",
                  "id": 4,
                  "inRecursion": false,
                  "line": 12,
                  "name": "cs",
                  "unknown": [],
                },
                {
                  "atMostInOneRun": 12,
                  "callSitesInlined": 1,
                  "calledAt": [
                    {
                      "file": "src/lib.shade.ts",
                      "line": 3,
                    },
                  ],
                  "characters": 10,
                  "emittedFunctions": 0,
                  "file": "src/lib.shade.ts",
                  "id": 3,
                  "inRecursion": false,
                  "line": 3,
                  "name": "(arrow function, line 3)",
                  "unknown": [],
                },
              ],
              "loops": [
                {
                  "alsoAt": [],
                  "atMostInOneRun": 12,
                  "byCompiler": true,
                  "copies": 1,
                  "depth": 1,
                  "file": "src/lib.shade.ts",
                  "form": "loop",
                  "inFunction": null,
                  "line": 3,
                  "turns": 12,
                  "unknown": [],
                  "why": "more than 8 turns",
                },
                {
                  "alsoAt": [],
                  "atMostInOneRun": 3,
                  "byCompiler": false,
                  "copies": 0,
                  "depth": 1,
                  "file": "src/lib.shade.ts",
                  "form": "written-out",
                  "inFunction": 2,
                  "line": 5,
                  "turns": 3,
                  "unknown": [],
                  "why": null,
                },
              ],
              "noSourceLine": 161,
              "textureReads": {
                "atLeast": 0,
                "atMost": 0,
                "includes": [],
                "unknown": [],
              },
            },
            "writtenBranches": [],
          },
        ],
        "file": "src/mixed.shade.ts",
        "notReported": [
          {
            "file": "src/mixed.shade.ts",
            "line": 13,
            "name": "total",
            "what": "a function that a host calls as a kernel",
          },
        ],
        "reachedByNoEntry": [],
      }
    `);
  });

  it('says that a file has no entry', () => {
    const { status, stdout } = run(['explain', 'a.shade.ts'], { '/p/a.shade.ts': NO_ENTRY });
    expect(status).toBe(0);
    expect(stdout).toMatchInlineSnapshot(`
      "a.shade.ts

      no entry: nothing in this file runs without a call from another file or a host

      no entry reaches these functions: twice, line 2

      A generic function, a member of a generic class and a function that takes a function are not listed when nothing calls them, because the compiled program does not hold them.

      "
    `);
  });

  it('names each function that no entry reaches', () => {
    const { stdout } = run(['explain', '--format', 'json', 'a.shade.ts'], {
      '/p/a.shade.ts': NO_ENTRY,
    });
    const [file] = (JSON.parse(stdout) as { files: { reachedByNoEntry: unknown }[] }).files;
    expect(file!.reachedByNoEntry).toEqual([{ name: 'twice', file: 'a.shade.ts', line: 2 }]);
  });

  it('says which functions its lists cannot hold, once for a report', () => {
    const generic = `${NO_ENTRY}function gen<Q>(q: Q): Q { return q; }
function hof(f: (x: f32) => f32): f32 { return f(1.); }
`;
    const files = { '/p/a.shade.ts': generic, '/p/b.shade.ts': NO_ENTRY };
    const { stdout } = run(['explain', '.'], files);
    expect(stdout).not.toMatch(/\b(?:gen|hof)\b/);
    expect(stdout.split(NOT_LISTED)).toHaveLength(2);
    const json = JSON.parse(run(['explain', '--format', 'json', '.'], files).stdout) as object;
    expect(json).toHaveProperty('notListed', NOT_LISTED);
  });

  it('prints a warning of check after the report, also in JSON, and exits 0', () => {
    const files = { '/p/a.shade.ts': NO_GLSL };
    const { status, stdout } = run(['explain', 'a.shade.ts'], files);
    expect(status).toBe(0);
    expect(stdout).toStartWith('a.shade.ts\n\na, @fragment, line 4');
    const checked = run(['check', 'a.shade.ts'], files).stdout;
    expect(checked).toContain('warning');
    expect(stdout).toEndWith(checked);
    const of = (command: string) =>
      (
        JSON.parse(run([command, '--format', 'json', 'a.shade.ts'], files).stdout) as {
          diagnostics: unknown[];
        }
      ).diagnostics;
    expect(of('explain')).toHaveLength(1);
    expect(of('explain')).toEqual(of('check'));
  });

  it('gives two arrow functions and two loops of one line a row each, with the numbers of each', () => {
    const source = `"use typeshade";
declare const k: uniform<f32>;
@fragment
export function fs(p: builtin<"position">): vec4 {
  const xs: array<f32, 4> = [p.x, p.y, 1., 2.];
  const s = xs.map((x) => x + k * sin(x * k) + cos(x)).reduce((a, x) => a * x, 1.);
  let t = s; for (let i = 0; i < 20; i++) { t += sin(t); } for (let i = 0; i < 9; i++) { t *= cos(t); }
  return vec4(t);
}
`;
    const files = { '/p/a.shade.ts': source };
    const { files: records } = JSON.parse(
      run(['explain', '--format', 'json', 'a.shade.ts'], files).stdout,
    ) as { files: { entries: { wgsl: Sized; glsl: Sized }[] }[] };
    const { wgsl, glsl } = records[0]!.entries[0]!;
    const arrows = wgsl.functions.filter((f) => f.name === '(arrow function, line 6)');
    expect(new Set(arrows.map((f) => f.characters)).size).toBe(2);
    const { stdout } = run(['explain', 'a.shade.ts'], files);
    const shown = [
      ...stdout.matchAll(/^  \(arrow function, line 6\) +6 +4 +\d+ +\d+ +(\d+) +\d+% +(\d+) /gm),
    ];
    expect(shown.map((m) => [Number(m[1]), Number(m[2])]).sort()).toEqual(
      arrows
        .map((f) => [f.characters, glsl.functions.find((g) => g.id === f.id)!.characters])
        .sort(),
    );
    expect(stdout.match(/^  line 7 +\d+ +\d+ .*$/gm)).toEqual([
      expect.stringMatching(/^  line 7 +20 +20 +\d+ +\d+ +1 loop +1 loop /),
      expect.stringMatching(/^  line 7 +9 +9 +\d+ +\d+ +1 loop +1 loop /),
    ]);
  });

  it('gives the texture reads of each target, what they include, and why a bound is unknown', () => {
    const source = `"use typeshade";
declare const xs: storage<f32[]>;
declare const t: texture_2d<f32>;
@fragment
export function fs(p: builtin<"position">): vec4 {
  let a = textureLoad(t, vec2i(p.xy), 0).x + xs[2];
  for (let i = 0; f32(i) < p.y; i++) { a += sin(a) + xs[i]; }
  return vec4(a);
}
`;
    const files = { '/p/a.shade.ts': source };
    const { stdout } = run(['explain', 'a.shade.ts'], files);
    expect(stdout).toMatch(/^  texture reads in one run, at least +1 +2$/m);
    expect(stdout).toMatch(/^  texture reads in one run, at most +1  unknown$/m);
    expect(stdout).toContain(
      '\n  the texture reads of GLSL include the reads of storage buffers, because WebGL2 holds a storage buffer in a texture\n',
    );
    expect(stdout.match(/unknown, line 7: the compiler cannot count its turns/g)).toHaveLength(1);
    const { files: records } = JSON.parse(
      run(['explain', '--format', 'json', 'a.shade.ts'], files).stdout,
    ) as { files: { entries: { glsl: { textureReads: object } }[] }[] };
    expect(records[0]!.entries[0]!.glsl.textureReads).toEqual({
      atLeast: 2,
      atMost: null,
      unknown: [{ file: 'a.shade.ts', line: 7, reason: 'the compiler cannot count its turns' }],
      includes: [
        'the reads of storage buffers, because WebGL2 holds a storage buffer in a texture',
      ],
    });
  });

  it('says that a function of a recursion runs in the loop of the recursion', () => {
    const source = `"use typeshade";
declare const n: uniform<i32>;
function even(i: i32): f32 { if (i < 1) { return 1.; } return odd(i - 1); }
function odd(i: i32): f32 { if (i < 1) { return 0.; } return even(i - 1); }
@fragment
export function fs(): vec4 { return vec4(even(n)); }
`;
    const { stdout } = run(['explain', 'a.shade.ts'], { '/p/a.shade.ts': source });
    expect(stdout).toMatch(/^  even .* 1 function, in the loop of its recursion$/m);
    expect(stdout).toMatch(/^  odd .*  in the loop of its recursion$/m);
    expect(stdout).not.toContain('0 functions');
  });

  it('shows the entry among the functions, however many there are', () => {
    const names = Array.from({ length: 14 }, (_, i) => `f${String(i)}`);
    const source = `"use typeshade";
declare const k: uniform<f32>;
${names
  .map(
    (n, i) =>
      `function ${n}(x: f32): f32 { let s = x; for (let i = 0; i < 20; i++) { s = ${'sin('.repeat(9)}s * k${')'.repeat(9)} * ${String(i)}. + exp(s * k + x) * cos(s * x + k) + sqrt(abs(s)) * tan(k) + s * s * s; } return s; }`,
  )
  .join('\n')}
@fragment
export function fs(): vec4 { return vec4(${names.map((n) => `${n}(1.)`).join(' + ')}); }
`;
    const { stdout } = run(['explain', 'a.shade.ts'], { '/p/a.shade.ts': source });
    const rows = stdout.split('\n').filter((l) => /^  f\w+ +\d/.test(l));
    expect(rows).toHaveLength(12);
    expect(rows.at(-1)).toContain('the entry');
    expect(stdout).toContain('  and 3 more functions; --format json gives all\n');
  });

  it('prints the diagnostics of check for a file with an error, reports the others, and exits 1', () => {
    const files = { '/p/a.shade.ts': NO_ENTRY, '/p/b.shade.ts': BAD };
    const { status, stdout } = run(['explain', '.'], files);
    expect(status).toBe(1);
    expect(stdout).toStartWith('a.shade.ts\n\nno entry');
    expect(stdout).toEndWith(run(['check', '.'], files).stdout);
    const json = run(['explain', '--format', 'json', '.'], files);
    const checked = run(['check', '--format', 'json', '.'], files);
    expect(json.status).toBe(1);
    const of = (text: string) => (JSON.parse(text) as { diagnostics: unknown }).diagnostics;
    expect(of(json.stdout)).toEqual(of(checked.stdout));
  });

  it('exits 2 for a bad option, a missing path and no path', () => {
    const file = { '/p/a.shade.ts': NO_ENTRY };
    const refused = (...argv: string[]) => {
      const { status, stdout, stderr } = run(['explain', ...argv], file);
      expect({ status, stdout }).toEqual({ status: 2, stdout: '' });
      return stderr.split('\n')[0];
    };
    expect(refused()).toBe('typeshade explain: name at least one file or directory.');
    expect(refused('b.shade.ts')).toBe('typeshade: no file or directory at b.shade.ts.');
    expect(refused('--format', 'short', 'a.shade.ts')).toBe(
      'typeshade: --format takes one of text, json; got "short".',
    );
    expect(refused('--limit', 'a.shade.ts')).toBe('typeshade: Unknown option --limit.');
    for (const option of ['--check', '--allow-empty', '--deprecations'])
      expect(refused(option, 'a.shade.ts')).toBe(
        'typeshade explain: use paths and optional --format <text|json>.',
      );
    expect(run(['--format', 'short', 'explain', 'a.shade.ts'], file).status).toBe(2);
    expect(refused('--project', 'x', 'a.shade.ts')).toBe(
      'typeshade: --project belongs to typeshade init.',
    );
  });

  it('is in the help text, which says that a driver may still unroll a loop', () => {
    expect(USAGE).toContain('typeshade explain [--format <text|json>] [--driver fxc] <paths...>');
    expect(USAGE).toContain('a driver may still unroll a loop that TypeShade keeps');
  });
});

const TWO_LOOPS = `"use typeshade";
function cheap(v: vec3): vec3 { return abs(v) + v; }
function costly(v: vec3): vec3 { return cos(sin(v)) / (1. + exp(v)); }
@fragment
export function fs(uv: location<0, vec2>): vec4 {
  let a = vec3(uv, 1.);
  for (let i = 0; i < 100; i++) { a = cheap(a) * 0.5; }
  for (let i = 0; i < 100; i++) { a = costly(a); }
  return vec4(a, 1.);
}
`;

describe('the operations in the report of typeshade explain', () => {
  const files = { '/p/a.shade.ts': TWO_LOOPS };
  const json = () => JSON.parse(run(['explain', '--format', 'json', 'a.shade.ts'], files).stdout);

  it('gives the entry as written and as emitted, and each function and loop', () => {
    const { stdout } = run(['explain', 'a.shade.ts'], files);
    expect(stdout).toMatch(/^ +as written +WGSL +GLSL$/m);
    expect(stdout).toMatch(/^ {2}math calls in one run, at most +400 +400 +400$/m);
    expect(stdout).toMatch(/^ {2}arithmetic in one run, at most +802 +802 +802$/m);
    expect(stdout).toMatch(/^ {2}fs +5 +1 +0 +502 /m);
    expect(stdout).toMatch(/^ {2}costly +3 +100 +300 +200 /m);
    expect(stdout).toMatch(/^ {2}cheap +2 +100 +100 +100 /m);
    expect(stdout).toMatch(/^ {2}line 8 +100 +100 +3 +4 +1 loop/m);
    expect(stdout.indexOf('  fs  ')).toBeLessThan(stdout.indexOf('  costly  '));
    expect(stdout.indexOf('  line 8 ')).toBeLessThan(stdout.indexOf('  line 7 '));
  });

  it('gives each number of the JSON with its value, its loops counted once and its reasons', () => {
    const entry = json().files[0].entries[0];
    const count = (value: number) => ({ value, countedOnce: [], unknown: [] });
    const both = (math: number, arithmetic: number) => ({
      mathCalls: count(math),
      arithmetic: count(arithmetic),
    });
    expect(json().version).toBe(2);
    expect(entry.writtenOperations).toEqual(both(400, 802));
    expect(entry.wgsl.operations).toEqual(both(400, 802));
    expect(entry.wgsl.noSourceLineOperations).toEqual(both(0, 0));
    expect(entry.wgsl.functions.map((f: { operations: object }) => f.operations)).toContainEqual(
      both(300, 200),
    );
    expect(
      entry.wgsl.loops.map((l: { operationsInOneTurn: object }) => l.operationsInOneTurn),
    ).toEqual([both(1, 4), both(3, 4)]);
  });

  it('keeps the order of the fields of the JSON, with each new field after them', () => {
    const entry = json().files[0].entries[0];
    expect(Object.keys(entry)).toEqual([
      'id',
      'name',
      'file',
      'line',
      'stage',
      'wgsl',
      'glsl',
      'writtenOperations',
      'writtenBranches',
    ]);
    expect(Object.keys(entry.wgsl)).toEqual([
      'characters',
      'noSourceLine',
      'textureReads',
      'loops',
      'functions',
      'operations',
      'noSourceLineOperations',
    ]);
    expect(Object.keys(entry.wgsl.functions[0]).at(-1)).toBe('operations');
    expect(Object.keys(entry.wgsl.loops[0]).at(-1)).toBe('operationsInOneTurn');
    expect(entry.wgsl.functions.map((f: { name: string }) => f.name)).toEqual([
      'fs',
      'costly',
      'cheap',
    ]);
  });

  it('says in the help that the order of the operations is not the order of GPU time', () => {
    expect(USAGE).toMatch(/math calls and\s+arithmetic/);
    expect(USAGE).toMatch(/not the order of the time on a\s+GPU/);
  });
});
