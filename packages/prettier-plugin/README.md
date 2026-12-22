# @typeshade/prettier-plugin

A [Prettier](https://prettier.io) 3 plugin that formats `"use typeshade"` files. Stock Prettier
refuses a stage attribute on a function declaration (`@vertex`, `@fragment`, `@compute([8, 8])`)
and an attribute on a parameter with `Decorators are not valid here`. This plugin formats them
(change 0197, `changes/0197-prettier-plugin.md`).

The package is not released yet. It is `private`, and its entry is TypeScript source: a release
needs a build to JavaScript first (`RELEASING.md`).

## Setup

1. Install `prettier` 3 in the project. The plugin depends on `typescript` 7.1.2 itself, and
   reads the decorators through its API; it runs under Node, since the native sync transport of
   `typescript` 7.1 fails under Bun.
2. Add the plugin to `.prettierrc`:

```json
{
  "plugins": ["@typeshade/prettier-plugin"]
}
```

Prettier 3.6 and later then format every `*.shade.ts` file with the parser `typeshade`.

A `"use typeshade"` file with another name, or any shader file on Prettier 3.5, needs an
`overrides` entry. Prettier 3.5 selects its own `typescript` parser for `.shade.ts`.

```json
{
  "plugins": ["@typeshade/prettier-plugin"],
  "overrides": [{ "files": ["*.shade.ts", "src/shaders/**/*.ts"], "options": { "parser": "typeshade" } }]
}
```

## What it prints

| Input                                                         | Output                                                      |
| ------------------------------------------------------------- | ----------------------------------------------------------- |
| `@fragment export function fs(){}`                            | `@fragment` on its own line, then `export function fs() {}` |
| `@compute([8, 8]) @workgroup_size([4]) export function k(){}` | each attribute on its own line, in the order written        |
| `export   @vertex function vs(){}`                            | `export @vertex function vs() {}`                           |
| `function f(@location(0)   x: f32){}`                         | `function f(@location(0) x: f32) {}`                        |

- A comment stays beside the attribute it was written next to: before, between, after or inside
  the attributes. A comment written before `export` or `function` stays before it.
- A decorator on a class, on a class member or on a parameter of a class member is printed by
  Prettier as it is without the plugin.
- A file with no other decorator formats as the parser `typescript` formats it.
- The plugin formats text only. It does not check the program: a form that `compile()` refuses
  (for example `@vertex()`, `TS8028`) is formatted as written and stays refused.
- The plugin never drops a decorator. A decorator it cannot place (on a `const`, for example)
  makes it throw, and Prettier leaves the file as it is.

## Limits

- The plugin wraps Prettier's own `estree` printer and `typescript` parser. That is a public export
  path of Prettier 3, not a documented contract, so a minor release of Prettier can break it. The
  tests run on Prettier 3.5.3 and 3.10.3.
- TypeScript does not parse a decorator on a parameter of an arrow function, so the plugin throws
  on one.
- The plugin formats a whole file. It refuses `rangeStart` and `rangeEnd` with an error.
  With `insertPragma`, it cannot tell a range that starts at 0 from the whole file, and Prettier
  then fails on the decorators of the range with `Decorators are not valid here`.
