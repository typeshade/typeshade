---
id: '0208'
title: A shader module imports the value of a constant from a plain TypeScript file
status: accepted
rules:
- '3.9'
surface:
- 68
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The text on imports says that a shader module imports only another shader module. It needs the plain-file form. Not searched. compiler-changes.md records 0208
  - repo: vscode-typeshade
    what: A host that serves only files that begin with the directive must serve a plain file that a shader imports, and check the shader again when that file changes. The skill's text on imports changes. Not searched. compiler-changes.md records 0208
---

<!-- doc-refs: skip-file — a proposal names the files it will add, which this tree does not have -->

**Document control**

| Field                         | Record                                                                                                                                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change 0208, `accepted`.                                                                                                                                                        |
| Date and attribution          | 2026-12-22, KST (authorship). Written by an agent session for item 2 of issue #2638. The owner opened that issue, and asked for this draft in the conversation on the same day. |
| Applicability / Effectivity   | Rule 3.9, surface §68; the linker of `src/compiler/ts/`; the language service; the Vite plugin; `tshc`. All targets. No release version is assigned.                            |
| Review baseline               | `main` at `cf31201d`. The measurements below ran at that commit.                                                                                                                |
| Review and revision authority | Pull request #2802. Git records the revisions.                                                                                                                                  |

## What changes

A host file and a shader often need one set of numbers. Today the shader cannot read the host's file.

```ts
// layout.ts, plain TypeScript that host code also uses
export const LAYOUT = { shift: 8, mask: (1 << 8) - 1 } as const;
```

```ts
"use typeshade";
import { LAYOUT } from "./layout";

export function plane(id: u32): u32 {
  return (id >> LAYOUT.shift) & LAYOUT.mask;
}
```

|        | The shader file                                                                                                                          |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Before | `TS8072`: "./layout" is not a shader module: it does not begin with "use typeshade". A shader module imports only another shader module. |
| After  | It compiles, and means `(id >> 8) & 255`. The host file does not change.                                                                 |

**The rule in one sentence: the shader takes the value that the constant has in TypeScript, and reads it as if the
author had written that value there.**

A plain file is one that does not begin with `"use typeshade"`. The compiler computes the value from
the declaration. It never runs the file.

### How the value is computed

- With the meaning of ECMAScript, not of a shader: a number is a double, `/` divides doubles, `<<` works on 32 bits, and
  `Math.round(2.5)` is 3.
- With the scope of the plain file. A `Math` or a `round` that the file declares or imports is that one, and never the
  shader's.
- From literals, the operators of ECMAScript, `?:`, literals of arrays and objects, a spread of a
  constant, enum members, the constants and functions of the global `Math` except `Math.random`, and other constants.
- Another constant may be in the same file or in a file it imports, by the resolution of Rule 3.9. A re-export is
  followed.
- `as const`, `satisfies` and a type annotation do not change the value. `: number` says nothing about a width.
- In the order that the host runs. A constant that is read before its declaration, or through a cycle, within a file or
  across files, has no value and is refused.
- A getter, and every call except one of the functions of the global `Math` named above, need a run. A value that depends on
  one is refused.

### How the shader reads it

- **A number** is the literal of its value, at each use. A whole number is an integer-written literal, and any other
  number is a float-written one. So Rule 5.1 and the width checks apply as they do to a written literal: `id & LAYOUT.mask` is a `u32` operation,
  and `uv.x * LAYOUT.mask` is an `f32` one.
- **A boolean** is `true` or `false`.
- **A field of an object** (`LAYOUT.shift`, also of a nested one) and **a member of an enum** are the value they hold. A
  field read makes no struct, and no struct of the shader changes its type.
- **An object that is read as a whole** (Amendment 1), as in `get(word, PLANE.layer)`, is a module constant, as
  `const PLANE_layer = { at: 13, bits: 11 }` in the shader module would be. The one struct of the program that has its
  fields is its type, as for that written constant. It is refused where no struct or more than one has them, and where a
  function writes its parameter. Each field is read, so each needs a value that a shader can hold.
- **An array** is the list of its values, as `const XS = [1, 2, 3]` in the shader module would be. An index may be
  computed at run time.
  A list that holds a fraction is a list of float-written values, so `[1, 2.5]` is `[1.0, 2.5]`.

### What stays refused

Each refusal is `TS8072`, on the import, or on the read for one field of an object. The words are a proposal. The implementation chooses the
final ones (OD-14, change 3).

| The shader imports or reads                                              | The sentence                                                                                                           |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| a function or a class                                                    | `"pack" is a function of "./layout.ts", a plain TypeScript file. A shader module imports only constants from one.`     |
| a `let` or a `var`                                                       | `"scale" is a variable of "./layout.ts", and host code can change it. Declare it with const, or pass it as a uniform.` |
| a value that needs a run                                                 | `"SIZE" of "./layout.ts" has no value at compile time: it calls "readSize()".`                                         |
| a string, `null`, a `bigint` or another value with no meaning on the GPU | `"LAYOUT.name" of "./layout.ts" is a string, which a shader has no value for.`                                         |
| a `NaN` or an infinity                                                   | `"RATIO" of "./layout.ts" is NaN, which is not a constant a shader can hold.`                                          |
| a constant that is read too early                                        | `"K" of "./layout.ts" has no value at compile time: it reads "B" before its declaration.`                              |
| a list or an object that its file writes                                 | `"LAYOUT" of "./layout.ts" is not constant: line 9 writes "LAYOUT.shift".`                                             |
| a type, with `import type`                                               | the sentence of today, with "type" named                                                                               |

A field that the shader does not read is never reported. So a host object may keep a `name: "id"` beside its
numbers, and an enum may hold a string member.
Every remedy that a sentence names must be one that the author can write in the shader file, or in the plain file as
TypeScript.

These forms have one meaning, and are "not supported yet" with that sentence: an enum object as a
whole, an object as a whole that no one struct of the program takes, a computed key of an object (`LAYOUT[k]`), and a list that holds objects.

A package file follows the same rule. The specifier resolves as today (the conditions `typeshade`, `import` and
`default`), and a `.js` file it reaches is read as a plain file. Rule 3.9 reads `./b.js` as `./b.ts`; where that file is
missing, the written `./b.js` is tried, since a published package holds only that. A `.d.ts` file has no values, so its constants are
refused as having none.

### What does not change

- A plain file is not a shader module. It gives no function, type or entry point to a shader. An imported enum gives its members' values and is
  not a type (`mode: Mode` is refused).
- What else the file holds is not read, not checked and not in the program: functions, side effects, and imports
  that no constant reads.
- The direction that works today: a host file imports a constant from a `.shade.ts` file through the Vite plugin.
- An object literal inside a shader module. `const L = { shift: 8 } as const` there is `TS8022` today, and it stays gap
  G-08 of `docs/gap-register.md`.

## Why

Issue #2638 comes from a large shader port. That project runs a generator before each build, which copies the host's
constants into a `"use typeshade"` file. A copy can be stale.

Measured on 2026-12-22 at `cf31201d`, Bun 1.5.0, `compile()` only. The rows are why the value is computed as ECMAScript does,
and not by reading the declaration as a shader module would.

| The declaration, in a shader module today                                            | TypeScript's value | What the shader module does today     |
| ------------------------------------------------------------------------------------ | ------------------ | ------------------------------------- |
| `enum E { A = 5 }` with `const K = E.A / 2`                                          | 2.5                | 2, no diagnostic                      |
| `Math.round(2.5)`                                                                    | 3                  | 2, no diagnostic                      |
| `const K = (1 << 8) - 1`, then `id & K` with a `u32`                                 | 255                | `TS8003`: cannot bitwise u32 and i32  |
| `{ shift: 8, mask: 255 } as const`                                                   | the object         | `TS8022`                              |
| the literals `8`, `255` and `4294967295`, written where they are used beside a `u32` | the same           | compiles, `8u`, `255u`, `4294967295u` |

The first two rows come from the independent review. They are a question about shader modules, and this proposal does not change them.

There is a way around the refusal today, observed on the same day: put the constants in a `"use typeshade"` file, one
`const` for each, and let the host import that file through the Vite plugin. It does not serve host code that runs
with no plugin, or a file that a project already shares with other tools.

Alternatives considered:

- **Read the declaration as a shader module's constant.** The first draft of this proposal said so. The host and the shader could then hold
  different values with no word, as the table shows.
- **Run the host file at build time and take its values.** It would take any value, and a call too. The build would
  run host code for each compile, and the editor on each key press. The result could depend on the machine.
- **Keep the refusal and document the way around it.** OD-12 does not allow it.
- **A new form that marks a host constant.** It adds a thing to learn, and the import already says it.

## Owner's decisions

This proposal rests on:

- OD-12: a form that TypeScript accepts is not refused for the compiler's convenience.
- OD-13: a form with one meaning is read, never in a way that is not its meaning, and one with none is refused with its
  reason.
- OD-9: what the compiler can decide at compile time, it may replace with a constant.
- OD-7: a number's type comes from its uses.
- OD-3: the author writes nothing new.

It reverses no entry.

**Question 1. A list or an object that is not `as const`.** Host code can write `LAYOUT.shift = 9` or `XS.push(3)` while it
runs. The shader keeps the declared value.

1. **Recommended: read it with or without `as const`,** as issue #2638 asks. Refuse it, and each constant whose
   value reads it, where the declaring file writes it by its own name: an
   assignment, `++`, `--` or `delete` on it or on what it holds, or a call of an array method that changes it. Risk: a write through another name,
   through `Object.assign` or in another file is not seen, and the shader keeps the declared value with no word.
2. Read only `as const`, and refuse the others with a sentence that says to add it. TypeScript itself then refuses a write, unless a
   cast goes around it. Cost: a host file without `as const` must change.

OD-13 says that nothing is dropped with no word, and choice 1 leaves a case where a later write is. So the owner decides it.

**Question 2. The order of the work.** An addition to OD-5 (2026-12-07) puts stages 2 and 3 of proposal 0142 before the closure of
the other gaps of OD-12. Proposal 0142 is still `accepted` and not `implemented`. This change closes a refusal of that
kind, which an issue of the owner asks for.

1. **Recommended: implement 0208 when it is accepted.** It is in the linker, away from the work of 0142. Risk: it takes time from 0142.
2. Implement 0208 after stages 2 and 3 of 0142.

**The owner's answer, 2026-12-22.** The session showed the example, both questions with their risks, and the cost of `2.0`. It then asked: "1번과 2번을
추천대로 정하고, 제안서 0208을 새 브랜치 `proposal-0208-host-constants`에 푸시해 PR을 열까요?" English: "Shall 1 and 2 be decided as recommended, and proposal
0208 be pushed to the new branch and a pull request opened?" The owner answered "네" ("yes"). So choice 1 holds for both questions.

## Why the compiler cannot do it

The proposal adds no name, no code and no spelling. It changes a refusal into a reading of an import that TypeScript
already takes. The author still writes the import, because only the author knows which host constant the shader means.
With choice 2 of question 1, the author also writes `as const`.

## What it touches

- **Rule 3.9.** It gains the value of a constant of a plain file, and how the value is computed. Its list of refusals names what a
  plain file cannot give, in place of "a file that does not begin with the directive (Rule 3.1)".
- **Surface §68.** The import, its table of refusals, and the sentence on a host that serves only files that begin with the directive.
- **`src/compiler/ts/link.ts` and `src/compiler/ts/link/`.** A new file evaluates a plain file's constant from its syntax. It uses the 7.1 syntax tree
  (change 0198).
- **`src/language-service/`.** Both halves give one answer (Rule 12.7). A report stands in the shader file, since the editor shows
  no TypeShade report in a plain file.
- **`src/vite.ts` and `src/vite-cache-key.ts`.** A change of a plain file that a shader imports must compile the shader again, and
  must change its cache key. Neither is tested today.

Rules that it uses and does not change: 5.1 (the type of an integer-written literal), 6.3 (a list constant) and 12.4
(one report for one mistake).

### Draft impact estimate

- Known: a program that compiles today keeps its meaning. The change turns a refusal into a program.
- Known: the texts of `TS8072` for a plain file change, for a relative path and for a package.
- Known: a whole number that an `f32` cannot hold, such as 16777217, rounds with no word, as the written literal does.
- Known: `2.0` and `2` are one value in TypeScript, so a host's `SCALE = 2.0` reaches the shader as `2`. With an `i32` named
  `i`, `i / SCALE` is then an integer division, as the written `i / 2` is. The written `i / 2.0` is `TS8003` in a shader module.
  The author writes `f32(i) / SCALE` for the other meaning.
- Known: `-0` is `0.0` in WGSL and `-0` on the CPU tier, as a written `-0` is today.
- Estimate: the runtime bundles do not change, since they do not hold the front end.
- Unknown: a function such as `Math.sin` is not exact in ECMAScript, so the host's engine may give another last bit of the
  double than the compiler's. After the rounding to `f32` the two are almost always equal. The implementation measures it.
- Unknown: the time and the cost of the implementation.

Validation that the implementation will need:

1. Assert each accepted form and each refusal with `bothTake` or `bothRefuse`.
2. Run each plain file of the tests in Bun, and assert that the compiler computes the same double for each constant.
3. Generate random constant expressions and make the same comparison.
4. Assert that a plain file with side effects, a DOM call and an unresolved import still gives its constants.
5. Assert that a name such as `Math` or `round`, declared or imported in the plain file, is never read as the shader's.
   Assert the same refusal as the host's failure for a constant that is read too early.
6. Assert that a change of the plain file compiles the shader again in the Vite plugin.
7. Assert that `tshc check` and the editor give the same report for each refusal.

### Independent review record

A sub-agent that did not write the proposal reviewed the first draft on 2026-12-22, by
argument and by running programs. That draft and the second one are not in Git. It read the declaration as a shader module's constant, and it also added
object constants to shader modules. The review found it not ready. The same reviewer
read the second draft and asked for the four changes 9 to 12. It read commit
`4cff7d2d` too, asked for three edits (a contradiction on calls of `Math`, a missing row for a written object, and the number of the pull
request), and found the text ready with them made. They are made.

|     | Finding                                                                                                                              | Answer                                                                                                                                                               |
| --- | ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | A constant could differ between host and shader with no word (`E.A / 2`, `Math.round(2.5)`, a declared `Math`, an imported `round`). | Fixed: the value is computed as ECMAScript does, in the file's own scope.                                                                                            |
| 2   | The order that OD-5 gives to the work was not named.                                                                                 | Fixed: question 2.                                                                                                                                                   |
| 3   | The question to the owner covered objects only, did not define the write check, and overstated `as const`.                           | Fixed: question 1.                                                                                                                                                   |
| 4   | A struct of the shader could match the object by its field names and change a field's type.                                          | Fixed: no struct matches it.                                                                                                                                         |
| 5   | The table of forms that compile did not test `u32` operands, where `(1 << 4) - 1` is refused.                                        | Fixed: the value is a literal, and the table shows the case.                                                                                                         |
| 6   | The sentence on `src/vite-cache-key.test.ts` was false.                                                                              | Fixed.                                                                                                                                                               |
| 7   | The front matter missed rules 5.1, 5.2, 12.7 and 3.2, and surface §16.                                                               | Kept out, with the reason: the object constant for shader modules is gone from the proposal, and none of these texts changes.                                        |
| 8   | Packages, string enum members, quoted keys, `as number`, and the departure from G-08's remedy were not specified.                    | Fixed for the first two and `as number` (an assertion does not change the value). A quoted key is a field, read as TypeScript reads it. G-08 is out of the proposal. |
| 9   | The order of evaluation was not specified (`K = B * 2` before `const B`).                                                            | Fixed: refused, with a row in the table.                                                                                                                             |
| 10  | A written object that a constant reads on the way was not refused (`A.s = 2; const K = A.s`).                                        | Fixed: question 1.                                                                                                                                                   |
| 11  | The value loses the spelling `2.0`, for a division and for a list.                                                                   | Recorded as a cost for the division. Fixed for a list.                                                                                                               |
| 12  | A published package's `./b.js` did not resolve.                                                                                      | Fixed: the written file is tried.                                                                                                                                    |

### Amendments

**Amendment 1.** 2026-12-23, KST. The text listed the object as a whole as one of the forms that have one meaning and
are "not supported yet". Item 1 of issue #2638 needs that form, so that one definition of a bit layout serves the host
and the shader:

```ts
// layout.ts, a plain file
export const PLANE = { layer: { at: 13, bits: 11 } };

// the shader module
function get(word: u32, f: { at: u32; bits: u32 }): u32 {
  return extractBits(word, f.at, f.bits);
}
const layer = get(word, PLANE.layer);
```

Before, `PLANE.layer` was refused, and the author wrote `get(word, { at: PLANE.layer.at, bits: PLANE.layer.bits })`.
The amendment moves the form to "How the shader reads it". The answer to finding 4 of the review stands for a field
read: `LAYOUT.shift` never takes a type from a struct. No rule number, surface section, export, code, name or example
is added. The session asked the owner on 2026-12-23 whether item 1 goes on with this improvement, one of the WebGL2
output and an example in the documents, in place of a proposal for a `bits` helper. The owner answered "네" ("yes").

### Approval and plan record

- **Decision.** The owner's answer of 2026-12-22, as quoted under Owner's decisions. Under OD-14, change 4, it covers the merge
  once the review and the required checks pass.
- **Approved scope.** The design of this file, with choice 1 of both questions.
- **Responsibility.** Not assigned.
- **Milestone.** Not set. No implementation starts before this text is on `main`.

### Configuration and validation record

**Delivered configuration.** The commits of the implementing pull request, on `main` at `12e5d9c4`, Bun 1.5.0.

**Deviations from the approved text.**

| Difference                                                                                                                                                                                                                | Disposition |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| A shader module's re-export from a plain file (`export … from`, `export *`, `export {N}`) is refused as not supported yet. The text does not cover it.                                                                    | Open        |
| A plain file with a syntax error gives no constant. The text does not cover it.                                                                                                                                           | Open        |
| The text calls `Math.sin` and the like inexact and asks for a measurement. Node 22.24 against Bun 1.5.0, 14 functions, 28,000 inputs: 1,112 doubles differ, none after rounding to `f32`.                                 | Closed      |
| A write through another name or from another file is not seen (accepted risk of the text).                                                                                                                                | Accepted    |
| `Math` is refused where a plain file writes it or passes it on as a value. The member `E.A` of an imported enum is an array size. A default import has its own sentence.                                                  | Open        |
| A plain file that re-exports a CommonJS file with `export *` gives only the names that it exports itself. The text does not cover it.                                                                                     | Open        |
| The editor does not report a wrong enum value that shares one error with an optional field, as in `i > 2 ? CFG.size : F.C` for a parameter of the enum `E`. `compile()` takes the program too.                            | Open        |
| Where a plain file declares wide element types for a list, such as `(number \| string)[]`, the editor reports no mismatch with the parameter, for a list and for an object that holds one. `compile()` checks the values. | Open        |

**Observed checks.** A differential test generates plain files, with namespace imports of files that lack the member and
CommonJS files, and runs them in Bun. Seeds 20261223 and 5150, 11,000 programs each: no value differed from the host's
(58,630 and 57,627 equal values, 17,917 and 17,892 refused reads; 2,639 and 2,762 programs threw in the host and were not
compared). The gate results are on the pull request.

## What it owes downstream

- **`typeshade.github.io`.** The text on imports gains the plain-file form. The pages are not searched yet, because no downstream
  repository is attached to this session.
- **`vscode-typeshade`.** Its host must serve a plain file that a shader imports, and check the shader again when that file changes. The
  skill's text on imports changes.
