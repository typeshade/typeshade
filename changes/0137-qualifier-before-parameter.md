---
id: '0137'
title: A parameter that a function writes back to its caller is written `@inout a: f32` or `@out c: f32`, before the parameter, and no longer as the type `inout<T>` or `out<T>`
status: implemented
rules:
  - '1.7'
  - '1.8'
  - '6.6'
  - '6.7'
  - '7.2'
  - '7.6'
  - '8.22'
  - '8.25'
surface:
  - 6
  - 7
  - 9
  - 14
  - 26
  - 49
  - 52
  - 65
  - 70
  - 76
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The pages, the i18n strings (English and Korean), the lowering table and the GLSL migration guide that write `inout<T>` or `out<T>` show `@inout a: T` and `@out c: T`; every match is in an i18n string, an `.astro` page, a Markdown guide, a template string or JSON, so `tshc migrate` reaches none of them and each is edited by hand at the next pin move; `compiler-changes.md` records 0137 when the pin moves.
  - repo: vscode-typeshade
    what: Its skill, references, fixtures and inlay hints already write and read `@inout` and `@out` and stay; its tsserver tests follow the TS1206 filter for a parameter qualifier, which lives in this repository (`src/language-service/diagnostics.ts`); `compiler-changes.md` records 0137 when the pin moves.
  - repo: typecv
    what: Its 10 `@inout` parameters (under `src/` at review time) are the language's form and stay; the move of them to `inout<T>` that change 0111 and change 0130 list as owed is cancelled; do not run a `tshc migrate` from before this proposal's implementation, which would still rewrite them to `inout<T>`; `compiler-changes.md` records 0137 when the pin moves.
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0137, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Date and attribution          | Drafted 2026-11-09 (UTC) by an AI agent (Claude Code) at the owner's direction, revised the same day to answer the independent review of `ff9963a5`, and again to record the owner's decision on the type form and the published artifacts that bundle the compiler. The date is the drafting date. It is not an approval date. Git authorship of the containing commit is not an approval signature.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Request source                | The owner (Seungup), in a Claude Code session on 2026-11-09, in Korean: "inout, in, out 이런건 지금 앞에 따로 쓰는데 왜 타입으로 바꿔야해?". The owner chose the form written before the parameter for a parameter qualifier and kept the type form for an entry's I/O. Recorded as `docs/owner-decisions.md` OD-5 (pull request #1120, merged as `583891d2`). No GitHub issue is recorded.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Applicability / effectivity   | Expected: `docs/language-design.md` Rules 1.7 (an interim sentence, if this proposal lands before change 0130), 6.6, 6.7, 7.2, 7.6, 8.22 and 8.25, and the texts change 0130 proposes for Rules 1.7, 1.8, 6.6, 6.7, 7.6 and 8.25, its editor items 3 and 4, its "proposed rules, in short" item 3 and its typecv downstream entry; `AUTHORING.md` (the section "A function that changes its caller's variable" and the GLSL table row); `reqs/`; `docs/use-typeshade-surface.md` §6, §7, §9, §14, §26, §49, §52, §65, §70 and §76; `docs/typescript-coverage.md`; `src/compiler/ts/decorated-form.ts`, `attribute-types.ts`, `lower/references.ts`, `lower/statement.ts`, `definite.ts`, `host-face.ts`, `narrowing.ts`; `src/cli/migrate.ts`; `src/language-service/ambient.ts`, `diagnostics.ts`, `navigation.ts`, `hover.ts`, `docs.ts`; `examples/gallery/reference-parameters/reference-parameters.shade.ts`; `journeys/class-twins/units.shade.ts`; the tests listed under "What it touches"; `CHANGELOG.md`. No release version is assigned. |
| Review baseline               | `main` at `583891d2` (merge of pull request #1120, OD-5), read on 2026-11-09. Every count and measurement below was taken on that commit unless the row says otherwise. Revision 2 merges `main` at `11b6d74e` (pull request #1127, the scope of OD-5) and answers the independent review of `ff9963a5`; its added measurements were taken on `11b6d74e`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Review and revision authority | Pull request #1125 (draft). Git records the revisions of this file. The review and the merge of #1125 record the decision.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

## What changes

This proposal replaces two decisions of change 0111 for a parameter qualifier, and the
sentences of change 0130's proposed rule texts that carry them:

- Change 0111 D4 ("`@inout x: T` and `@out x: T` become the types `inout<T>` and `out<T>`") is
  replaced: the qualifier is written before the parameter.
- Change 0111 D5 (one release warns on the decorated form, the next refuses it) no longer applies
  to `@inout` and `@out`. It still applies to the other decorators of change 0111 that change
  0130 keeps scheduled (`@builtin`, `@location`, `@interpolate`, `@invariant`, `@blend_src` on a
  parameter or a field).

An entry's built-in values and inter-stage values stay in the type, `builtin<…>` and
`location<…>` (OD-5). This proposal does not touch them.

### Before and after

**Before** (`main` at `583891d2`, surface §70):

```ts
"use typeshade";

class Ray {
  origin!: vec3;
  dir!: vec3;
}
declare const rays: storage<array<Ray>, "read_write">;

function swap(a: inout<f32>, b: inout<f32>): void {
  const t = a;
  a = b;
  b = t;
}

function add(a: f32, b: f32, c: out<f32>): void {
  c = a + b;
}

function advance(r: inout<Ray>, t: f32): void {
  r.origin = r.origin + r.dir * t;
}

export const main = compute([64, 1, 1], function main(id: builtin<"global_invocation_id", vec3u>): void {
  let x: f32 = 1.;
  let y: f32 = 2.;
  swap(x, y); // x is 2., y is 1.
  let s!: f32;
  add(x, y, s); // s is 3.
  advance(rays[id.x], 2.); // the storage element itself
});
```

**After** (this proposal alone; the lines this proposal changes are the three function
headers):

```ts
"use typeshade";

class Ray {
  origin!: vec3;
  dir!: vec3;
}
declare const rays: storage<array<Ray>, "read_write">;

function swap(@inout a: f32, @inout b: f32): void {
  const t = a;
  a = b;
  b = t;
}

function add(a: f32, b: f32, @out c: f32): void {
  c = a + b;
}

function advance(@inout r: Ray, t: f32): void {
  r.origin = r.origin + r.dir * t;
}

export const main = compute([64, 1, 1], function main(id: builtin<"global_invocation_id", vec3u>): void {
  let x: f32 = 1.;
  let y: f32 = 2.;
  swap(x, y); // x is 2., y is 1.
  let s!: f32;
  add(x, y, s); // s is 3.
  advance(rays[id.x], 2.); // the storage element itself
});
```

With change 0130 implemented as accepted, the entry becomes
`@compute([64, 1, 1]) export function main(id: builtin<"global_invocation_id", vec3u>): void { … }`
and the local becomes `let s: f32;` (change 0130 D1 and D3). The function headers are as above
in both cases. The call stays unmarked: `swap(x, y)`. The emitted WGSL and GLSL ES 3.00 do not
change: `fn swap(a: ptr<function, f32>, b: ptr<function, f32>)` and
`void swap(inout float a, inout float b)`. Measured on `583891d2`: `compile()` of the decorated
`swap` and of an `@out` parameter `split(v: vec2, @out q: vec2)` gives
`fn split(v: vec2<f32>, q: ptr<function, vec2<f32>>)` and `void split(vec2 v, inout vec2 q)`.
The `swap` text is the one `src/compiler/ts/reference-parameters.test.ts` asserts for the type
form; that test asserts no `split` text.

### Every form that changes

| Form                                                                                                                                                                         | Today (`583891d2`)                                                                                                                                                                 | After                                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `@inout a: T`, `@out c: T` on a parameter of a module function                                                                                                               | compiles, with a `TS8028` warning on each decorator: `"@inout" is the decorated form, which the next release refuses: write "a: inout<f32>", or run "tshc migrate" (change 0111).` | the language's form: compiles with no diagnostic in either half                                      |
| `a: inout<T>`, `c: out<T>`                                                                                                                                                   | the language's form                                                                                                                                                                | refused at once with `TS8028` in both halves (the owner's decision of 2026-11-09)                    |
| a qualifier on a parameter of an entry, a method, a constructor, an accessor, a local function, a function written as an argument or a generic function                      | `TS8073`; on a local function the editor also shows TypeScript's TS1206 (measured)                                                                                                 | `TS8073` alone in both halves (Rule 12.4)                                                            |
| two qualifiers on one parameter, `@inout a: inout<f32>`                                                                                                                      | `TS8028` warning and `TS8073` "`"a" carries inout<T> and inout<T>`"                                                                                                                | the type form's `TS8028` alone                                                                       |
| the messages of `TS8073`, `TS8075`, the `TS8018` remedy and the host view's `never` reason                                                                                   | name the type form: `"a" is inout<T>, and …`, `"c" is an out<T> parameter, …`, `declare "r: inout<Ray>"`                                                                           | name the attribute: `"a" is @inout, and …`, `"c" is an @out parameter, …`, `declare "@inout r: Ray"` |
| hover on a qualified parameter                                                                                                                                               | `(parameter) a: inout<f32>`, and on the function `function swap(a: inout<f32>, b: inout<f32>): void`                                                                               | `(parameter) @inout a: f32`, and on the function `function swap(@inout a: f32, @inout b: f32): void` |
| hover on `@inout`                                                                                                                                                            | "The decorated form of `p: inout<T>`: …"                                                                                                                                           | what the qualifier does, with no "decorated form" wording                                            |
| signature help at a call of `swap`                                                                                                                                           | `swap(a: f32, b: f32): void` (measured on `11b6d74e`)                                                                                                                              | `swap(@inout a: f32, @inout b: f32): void`                                                           |
| go-to-definition, rename and prepare-rename on `@inout` or `@out`                                                                                                            | each throws `Debug Failure` (measured; a defect on `main` today)                                                                                                                   | answers, or answers nothing, and does not throw                                                      |
| `tshc migrate`                                                                                                                                                               | rewrites `@inout v: f32` to `v: inout<f32>`                                                                                                                                        | does not; it rewrites `v: inout<f32>` to `@inout v: f32`                                             |
| `inout<T>` or `out<T>` in any other type position: a local `let x: inout<f32>`, a return type, an alias `type R = inout<f32>` used as a parameter's type, a generic argument | compiles with no diagnostic (measured on `11b6d74e`); an alias used as a parameter's type is read as a qualifier                                                                   | `TS8028`, as on a parameter, in both halves                                                          |
| `@in a: f32`                                                                                                                                                                 | `TS8030 Expression expected.` (`in` is a keyword, so this is no decorator)                                                                                                         | unchanged: `in` is not written (OD-5)                                                                |

### The type form `inout<T>` and `out<T>`: refused at once

The owner decided on 2026-11-09 that a written `inout<T>` or `out<T>` is refused at once ("바로
거부"; Owner's decisions). `a: inout<f32>` is a `TS8028` error, in the compiler and in the
editor, with the text `write "@inout a: f32", or run "tshc migrate" (change 0137)`, in every type
position (below). `tshc migrate` rewrites it. One implementing step carries the change, and no
release has a warning window.

The cost: a downstream pin that moves past the change must rewrite the type form in the same
pull request. On `main` of the downstream repositories only typeshade.github.io writes it (What
it owes downstream). `tshc migrate` reaches none of its matches, so each is edited by hand.

**Measured facts for the decision** (2026-11-09):

- `npm view typeshade versions` lists only `0.0.0`. `npm view typeshade@0.0.0 description` is
  "TypeShade: typed shaders in TypeScript, compiled to WGSL and GLSL ES 3.00. Placeholder ahead
  of the first release.", published 2026-09-07, 2 files.
- `gh api repos/typeshade/typeshade/releases` and `…/tags` each return an empty list.
  `git ls-remote --tags origin` lists nothing.
- `CHANGELOG.md` has a heading `[0.1.0] - 2026-09-29`. No tag and no npm version carries it.
- The type aliases `type inout<T> = T` and `type out<T> = T` entered the ambient library in
  `fef8133d` (2026-11-02), after that heading.
- Two published artifacts bundle the compiler:
  - vscode-typeshade 0.3.0 on the Visual Studio Marketplace (published 2026-10-27), with the
    compiler pin `3e1e8420` (2026-10-27). `git merge-base --is-ancestor fef8133d 3e1e8420` is
    false. `git show 3e1e8420:src/language-service/ambient.ts` declares
    `declare function inout(…)` and `declare function out(…)` and no `type inout<T>`. In the
    downloaded `.vsix`, no file holds `type inout<` or `inout<T>`; 4 files hold `@inout` and 3
    hold `declare function inout`.
  - `@typeshade/mcp` 0.1.0 and 0.1.1 on npm (both 2026-09-23). Their `dist/index.js` bundles the
    compiler. No file in either package holds `inout<T>`, `type inout<` or `@inout`: both
    predate change 0040's implementation (`f637ae64`, 2026-10-05), so neither has a qualifier.
- Inference: no published artifact carries `inout<T>` or `out<T>`. The decorated `@inout` is
  published in vscode-typeshade 0.3.0, and it stays the language's form, so this proposal breaks
  nothing published. Rule 13.9 binds "a published version", so it does not decide the timing.
- The owner's decision OD-6 (2026-11-09; pull request #1132, open at this revision): nothing is
  released yet; the two bundled builds above were test builds, and a refusal owes no warning
  release because of them (Rules 13.9 and 13.10). So the timing does not depend on the
  inference above.
  Rule 13.10 covers a program that keeps compiling and computes something else, which this
  change does not do.
- Change 0132 decision 5 is the precedent: the owner chose on 2026-11-09 to refuse a written
  `@diagnostic` at once, on the same kind of facts.

The decision rests on OD-5 (the type form is not the language's form), OD-3 (one construct has
one spelling), OD-1 (the type form exists only so that a plain `tsc` accepts the file) and OD-6
(no release owes a warning window). The
rejected alternatives, a warning for one release first and `inout<T>` kept as a second spelling,
are under Alternatives.

**The type form in every type position.** `TS8028` covers `inout<…>` and
`out<…>` wherever a type is written, not only on a parameter: a local's type, a return type, a
type alias and its uses, a generic argument and a field. Today each of these compiles with no
diagnostic, and an alias `type R = inout<f32>` used as a parameter's type is silently read as a
qualifier (measured on `11b6d74e`). The diagnostic stands at the written `inout<…>`, once, in
the compiler and in the editor. The ambient library keeps `type inout<T> = T` and
`type out<T> = T` while the type form is refused, so TypeScript adds no second diagnostic for
the same mistake (TS2749 "refers to a value, but is being used as a type" would follow if the
aliases were removed; Rule 12.4). Completion does not offer `inout` or `out` in a type
position. The aliases leave the ambient library only with a later proposal.

### Amending change 0130 and change 0111

Change 0130 is accepted and not implemented. Change 0111 is accepted and partly implemented.
`changes/README.md` says an accepted proposal is amended in its own pull request. This proposal
is that pull request for the qualifier. It is a separate record, as change 0130 is a separate
record that replaces change 0111 D1. It does not edit the text of change 0130 or change 0111.

- The texts below replace the named sentences of change 0130's proposed rule texts (Rules 1.7,
  1.8, 6.6, 6.7, 7.6 and 8.25), its editor items 3 and 4 ("The editor"), item 3 of its
  "proposed rules, in short" and the qualifier clause of its typecv downstream entry. The rest of
  change 0130 stands.
- Whichever of change 0130 and this proposal is implemented second keeps this proposal's
  sentences for the qualifier. If this proposal is implemented first, it edits the rule texts
  on `main`, and change 0130's implementation then applies its own texts with these sentences in
  place of the replaced ones.
- The pull request that accepts this proposal also adds one sentence after the first paragraph
  of change 0130's "What changes", as a deliberate cross-reference: "Change 0137 replaces, for a
  parameter qualifier, the sentences of this proposal's Rules 1.7, 1.8, 6.6, 6.7, 7.6 and 8.25,
  items 3 and 4 of The editor, item 3 of the proposed rules in short, and the `@inout` clause of
  the typecv downstream entry; the implementation applies change 0137's text there." It changes
  no decision of change 0130.

### The proposed rule texts

Each text replaces the named part whole. A sentence that is not named stays.

- **Rule 1.8** (change 0130's proposed text). <!-- doc-refs: skip — Rule 1.8 is the rule change 0130 adds -->
  The sentence "A construct that describes a value that flows in or out (a parameter, a field,
  a result, a binding) is part of its type." becomes: "A construct that describes a value that
  flows into or out of an entry (an entry's parameter, a field of an entry I/O struct, an
  entry's result) or a binding is part of its type. A parameter qualifier, which states that a
  function writes back to its caller's variable, is an attribute `@inout` or `@out` written
  before the parameter it marks (Rule 8.25)." Its Rationale gains, after "The owner rejected both
  criteria on 2026-11-09.": "The owner decided on 2026-11-09 that a parameter qualifier is
  written before the parameter, as GLSL writes `inout float a`, and that an entry's I/O stays in
  the type (`docs/owner-decisions.md`, OD-5)." Its Derives from gains "change `0137`; OD-5".
- **Rule 1.7** (change 0130's proposed text). The list "(a stage attribute, Rule 8.1, or
  `@workgroup_size`, Rule 8.22)" becomes "(a stage attribute, Rule 8.1, `@workgroup_size`, Rule
  8.22, or a parameter qualifier `@inout` or `@out`, Rule 8.25)". On `main` today, Rule 1.7
  requires every form beyond TypeScript to be projected to valid TypeScript, which `@inout` is
  not. If this proposal is implemented before change 0130, it adds one interim sentence after
  Rule 1.7's first sentence on `main`: "A parameter qualifier, `@inout` or `@out` (Rule 8.25), is
  kept as TypeScript parses it: the language service drops TypeScript's grammar report on it
  (TS1206) and checks it with the compiler's own check (change 0137)." Change 0130's
  replacement of the rule paragraph then takes the list above in its place.
- **Rule 6.6** (change 0130's text; on `main` the rule names no qualifier). In change 0130's
  replacement sentences, "No decorator is written on a parameter or a field: `@builtin("...")` or
  `@location(n)` there stays accepted with a `TS8028` warning until the release that refuses it
  (change 0111, D5), and the language service hides TypeScript's TS1206 on it only while
  `compile()` warns." becomes: "No attribute decorator is written on an entry's parameter or on a
  field of an entry I/O struct: `@builtin("...")` or `@location(n)` there stays accepted with a
  `TS8028` warning until the release that refuses it (change 0111, D5), and the language service
  hides TypeScript's TS1206 on it only while `compile()` warns. A parameter qualifier on a
  function of the file is no entry I/O attribute (Rule 8.25)." Its Derives from gains
  "change `0137`".
- **Rule 6.7** (on `main` and in change 0130's text). The clause "and `inout` and `out` are the
  types `inout<T>` and `out<T>` (Rule 8.25, D4)" (0130: "(Rule 8.25)") becomes "and `inout` and
  `out` are attributes written before a parameter, `@inout a: f32` and `@out c: f32` (Rule 8.25,
  change 0137)". `@inout` and `@out` leave the list of decorated forms that warn and are refused
  later (on `main`, the sentence that begins "The decorated forms"; in change 0130's text, the
  clause "the decorators `@builtin`, … `@inout` and `@out` on a parameter or a field stay as
  change 0111 D5 says"). If this proposal is implemented before change 0130, it also replaces,
  on `main`, the second sentence's "Each is written where a plain `tsc --strict` accepts it
  (change 0111):" with "Each is written as follows:", and the Rationale's clause "and change only
  where they are written, since a plain TypeScript compiler refuses a decorator on a function
  declaration or on its parameter (TS1206)" with "; a parameter qualifier is written before the
  parameter, as GLSL writes it (OD-5)". Change 0130's replacement of those sentences then holds.
  Its Derives from gains "change `0137`".
- **Rule 7.2**, the row "an assignment to an `inout<T>` or `out<T>` parameter, or to a field,
  component or element of it (change 0111, D4)" becomes "an assignment to an `@inout` or `@out`
  parameter, or to a field, component or element of it (changes 0040 and 0137)". In the second
  column, "where TypeScript reads `inout<T>` as `T` and an assignment to a parameter as local"
  becomes "where TypeScript reads the parameter as its written type and an assignment to it as
  local". The third column stays.
- **Rule 7.6** (on `main` and in change 0130's text). Each "`out<T>` parameter" becomes "`@out`
  parameter", and each "`out<T>` argument" becomes "argument of an `@out` parameter". In its Enforced by, "which refuses a read
  of an `out<T>` local before the call fills it" becomes "which refuses a read of a local before
  an `@out` argument fills it" (the test moves to `src/compiler/ts/reference-parameters.test.ts`
  if `attribute-types.test.ts` no longer reads a qualifier). Nothing else in the rule changes.
- **Rule 8.22**, the phrase "writes an array through an `inout<T>` argument" becomes "writes an
  array through an argument of an `@inout` parameter". Nothing else in the rule changes.
- **Rule 8.25** (on `main`; change 0130 replaces only its Rationale clause).
  - Its first sentence becomes: "A parameter declared `@inout` or `@out`, written before the
    parameter (`@inout a: f32`, `@out c: f32`), names the caller's place, and the call passes the
    variable itself, unmarked: reading the parameter reads that place, and assigning to it, or
    to a field, component or element of it, writes it, for the call."
  - In the fourth sentence, "An `out<T>` parameter" becomes "An `@out` parameter", "`out<T>` and
    `inout<T>` give one result" becomes "`@out` and `@inout` give one result", and "an argument an
    `out<T>` parameter takes" becomes "an argument an `@out` parameter takes".
  - The fifth sentence ("Each type means `T` to TypeScript, … The decorated form, `@inout x: T`
    and `@out x: T`, stays accepted until the release after the migration release (change 0111,
    D5).") becomes: "To TypeScript the parameter is its written type `T`, and an assignment to it
    is local; that the write reaches the caller is a divergence Rule 7.2 records. The type form
    of change 0111, `a: inout<T>` and `a: out<T>`, must be refused with `TS8028`, which names the
    attribute form and `tshc migrate`, wherever a type is written (change 0137)."
  - Its Rationale clause "written as the parameter's type, `inout<T>` or `out<T>`, which a plain
    `tsc --strict` accepts where it refuses a decorator on a parameter of a function (change
    0111)", and change 0130's replacement of it, become: "written before the parameter, `@inout`
    or `@out`, as GLSL writes `inout float a` (OD-5)".
  - Its Derives from: "change `0111` (D4)" becomes "change `0111` (D4, replaced by change
    `0137`); change `0137`".
  - Its Enforced by: "`src/compiler/ts/attribute-types.ts`, which reads `inout<T>` and `out<T>`
    as the qualifiers, pinned by `src/compiler/ts/attribute-types.test.ts`" becomes "the front
    end's reading of a qualifier, `qualifiersOf` in `src/compiler/ts/lower/references.ts`, and
    the refusal of the type form, pinned by `src/compiler/ts/reference-parameters.test.ts`; the
    editor's TS1206 filter for a qualifier in `src/language-service/diagnostics.ts`, pinned by
    the same test", and "`TS8075 UNASSIGNED_READ` for `out<T>` in `src/compiler/ts/definite.ts`"
    becomes "`TS8075 UNASSIGNED_READ` for an `@out` parameter in `src/compiler/ts/definite.ts`".

- **Change 0130's other texts.**
  - Its "proposed rules, in short" item 3, "Entry inputs and outputs keep the types of change
    0111; no decorator on a parameter or a field (Rule 6.6).", becomes "Entry inputs and outputs
    keep the types of change 0111; no attribute decorator on an entry's parameter or a field of
    an entry I/O struct (Rule 6.6). A parameter qualifier is written `@inout` or `@out` (change
    0137)." The rest of the item stays.
  - Its editor items 3 and 4 are replaced for a parameter qualifier by items 2, 3 and 5 of The
    editor below. For a stage attribute and `@workgroup_size` they stand.
  - Its typecv downstream entry's clause "and 10 `@inout` parameter decorators" leaves the work
    typecv owes; the `@builtin` move stays.

Rules 8.8, 8.10, 8.17 and 12.7 and §9's note 10 already write `@inout` and `@out`. They do not
change.

### The editor (Rule 1.7, Rule 12.4, Rule 12.7)

Measured on `583891d2` with TypeScript 5.6.3 (`node_modules/typescript`):

- `tsc --noEmit --strict` reports TS1206 ("Decorators are not valid here") on each `@inout` and
  `@out` on a parameter of a plain function. `--experimentalDecorators` changes nothing. The
  type form gives no diagnostic.
- A TypeScript language service over the same file reports TS1206 three times and nothing
  else. Quick info on the parameter is `(parameter) a: f32`. `findReferences` and
  `findRenameLocations` on `a` return its three occurrences. Completion in the body offers `a`.
  `findReferences` and `findRenameLocations` on `inout` inside the decorator answer.
- `getDefinitionAtPosition` on `inout` inside `@inout` throws `Debug Failure` (in
  `getEffectiveDecoratorArguments`). The tree's language service throws it too
  (`getDefinition` at `@inout`), since the guard in `src/language-service/navigation.ts` <!-- doc-refs: skip — the file was deleted by change 0198 (LS-3); this record names it as it was -->
  (`isDecoratorOnFunctionDeclarationAt`) covers a decorator on a function declaration and not
  one on its parameter. This is a defect on `main` today, which typecv's `@inout` files reach.
- The tree's language service hides TS1206 on `@inout` today only because the file "still writes
  the decorated form" (`usesDecoratedForm`, `src/language-service/diagnostics.ts`), and it shows
  the `TS8028` warning. On a qualifier of a local function it shows TS1206 beside `TS8073`.

Added in revision 2, measured on `11b6d74e` with the tree's language service:

- `prepareRename` and `rename` at `@inout` throw `Debug Failure`, as go-to-definition does.
- Signature help at `swap(` shows `swap(a: f32, b: f32): void`, with no qualifier.
- Completion after `@in` offers attributes that apply only to an entry (independent review;
  noted, not changed by this proposal).

These replace change 0130's editor items 3 and 4 for a parameter qualifier. Change 0130's item 3
keeps TS1206 hidden on a parameter decorator "only while `compile()` warns", and its item 4
narrows the navigation guard to a decorator that is no call on a function declaration. Both
would leave `@inout` red or throwing once the qualifier no longer warns.

The language service therefore:

1. Keeps `@inout` and `@out` as written in the file it gives TypeScript. References, rename,
   completion and the parameter's type stay TypeScript's.
2. Drops TS1206 on `@inout` or `@out` on a parameter of a function at the top of the file or of
   a namespace, whatever else the file writes. The filter no longer depends on
   `usesDecoratedForm`, and `usesDecoratedForm` no longer counts a qualifier.
3. Drops TS1206 on `@inout` or `@out` where the compiler refuses the qualifier (`TS8073` on an
   entry, a method, a local function and the other places of Rule 8.25), so the compiler's
   refusal is the one diagnostic (Rule 12.4).
4. Checks the qualifier with the compiler's own check, as it does today: `TS8073`, `TS8074` and
   `TS8075` reach the editor from `compile()`. This is no second checker (Rule 1.7).
5. Guards go-to-definition, rename and prepare-rename on a decorator of a parameter of a
   function declaration, as it guards one on the function declaration, so each request answers
   and does not throw. The rename path's own refusal check (`isRenameRefusedAt`) is the likely
   place for the rename case; the implementation confirms it.
6. Shows the hover in the author's form: `(parameter) @inout a: f32` on the parameter, and
   `function swap(@inout a: f32, @inout b: f32): void` on the function (`hover.ts`). The hover on
   `@inout` and `@out` (`ATTRIBUTE_DOCS` in `docs.ts`) says what the qualifier does and no longer
   calls it "the decorated form of `p: inout<T>`". Signature help shows the same form,
   `swap(@inout a: f32, @inout b: f32): void`, with each parameter's label `@inout a: f32`.
7. Shows the compiler's `TS8028` on a written `inout<T>` in any type position
   and no TypeScript diagnostic for the same mistake (Rule 12.4).

A test reads both halves on each case, in the shape of
`src/compiler/ts/reference-parameters.test.ts`, which already reads every program in the
compiler and in the editor. The cases include: a qualifier on an overload signature (one
diagnostic, Rule 12.4), on a local function and on an entry; go-to-definition, rename and
prepare-rename at `@inout`; signature help and hover at a qualified parameter; and the type form
in each type position.

### Tooling

Measured on 2026-11-09: prettier 3.9.10 (`SyntaxError: Decorators are not valid here.`),
esbuild 0.28.2 and `bun build` (`Expected identifier but found "@"`) refuse a decorator on a
parameter of a plain function. `.prettierignore` already excludes `*.shade.ts`. Under OD-1 and
Rule 1.8 this is no reason to change the form. It is the same tooling work that change 0130 <!-- doc-refs: skip — Rule 1.8 is the rule change 0130 adds -->
lists for a stage attribute ("Tooling owed by the project"). This proposal adds no new kind of
tooling work.

### `tshc migrate`

`src/cli/migrate.ts` rewrites `@inout v: f32` to `v: inout<f32>` today, through
`attributeTypeOf` in `src/compiler/ts/decorated-form.ts`, whose last loop wraps the type for each
qualifier. The implementation:

1. Stops that rewrite: `attributeTypeOf` no longer wraps a qualifier, and a qualifier decorator
   is left as written.
2. Rewrites `v: inout<T>` to `@inout v: T` and `v: out<T>` to `@out v: T` on a
   parameter of a module function. A type form it cannot carry (no parameter, a type alias that
   wraps `inout<T>`) is left as written and named in `skipped`, as today.
3. Leaves a template string as written, as today. It reads only `.ts` shader sources, so it
   reaches none of typeshade.github.io's matches (What it owes downstream). Each is edited by
   hand at the next pin move.

### Exclusions

- An entry's I/O (`builtin<…>`, `location<…>` and their options) is out of scope (OD-5).
- The `!` on a local that an `@out` argument fills is change 0130's (D3).
- `in` is not written (OD-5). `@in a: f32` is a parse error today (`TS8030`), and this proposal
  adds no message for it. A better message is compiler work.

## Why

Change 0111 D4 moved the qualifier into the type for one reason: a plain `tsc --strict` refuses
a decorator on a parameter of a function (TS1206). OD-1 rejects that criterion: whether a
TypeScript tool accepts a form is not a criterion for the language. With the reason gone, the
owner decided the form (OD-5): a qualifier is written before the parameter, as GLSL writes it
and as TypeShade wrote it from change 0040 until change 0111.

The type form also reads as a type that it is not. `inout<f32>` means `f32` to TypeScript
(`type inout<T> = T`), so a hover, a type alias or a generic argument shows a type that carries a
call-site meaning. The attribute marks the parameter, not its value.

### Alternatives

| Alternative                                           | Why it is not proposed                                                                                                                         |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Warn on the type form for one release, then refuse it | Rejected by the owner on 2026-11-09 ("바로 거부"): a second implementing step for a form no published artifact carries.                        |
| Keep the type form as the language's form             | Reverses OD-5.                                                                                                                                 |
| Keep `inout<T>` as a second spelling beside `@inout`  | Reverses OD-5 ("the type form … is not the language's form"), so it is not offered as an option.                                               |
| A keyword before the parameter (`inout a: f32`)       | TypeScript does not parse it, the language service cannot keep it as a form TypeScript parses (Rule 1.7), and the owner chose `@inout a: f32`. |
| Infer the qualifier from the body's writes            | The compiler cannot know whether the author means the write to reach the caller ("Why the compiler cannot do it").                             |

### Costs of the owner's decision

Recorded as costs of OD-5, not as reasons against it (`CLAUDE.md`, The owner's decisions):

- A plain `tsc --strict`, prettier, esbuild and `bun build` refuse a file that writes `@inout`
  or `@out` (measured above). The language service hides TS1206.
- TypeScript 5.6.3 throws on go-to-definition at the decorator. The language service guards it.
- The compiler tree rewrites the type form in about 36 source files, 4 documents and 2 shader
  files (measured below).

## Owner's decisions

- **OD-5** is the basis: a parameter qualifier is written before the parameter, `@inout a: f32`
  or `@out c: f32`; `in` is not written; an entry's I/O stays in the type.
- **OD-1** removes the only reason of change 0111 D4: a plain `tsc` accepting the file is not a
  criterion.
- **OD-3**: one construct has one spelling, the basis of refusing the type form at once.
- **The owner's decision of 2026-11-09 on this proposal** (in the Claude Code session, in
  Korean): asked whether a written `inout<T>` or `out<T>` warns for one release or is refused at
  once, the owner answered "바로 거부": refused at once with `TS8028`, which names `@inout a: f32`
  and `tshc migrate`, in every type position and in both halves.
- **OD-4**: the before and after, the list of forms that change, the timing options with their costs
  and the owner's choice are shown above.
- **OD-6** (pull request #1132): nothing is released yet, and the bundled builds were tests, so
  refusing the type form at once owes no warning release.
- **OD-2** is untouched: this proposal changes no stage form.

This proposal reverses no entry.

## Why the compiler cannot do it

This proposal adds no author-facing name (`inout` and `out` stay in
`src/__api__/author-names.md` as the decorators they are today). It changes a surface form and
rule texts, so this section applies.

The qualifier is author intent. A function that assigns to its parameter can mean two things:
the write is local to the function (TypeScript's value semantics, Rule 8.8), or the write reaches
the caller's variable. The program alone does not say which one the author means, and the
compiler must not change TypeScript's value semantics on its own. So the author states it, and
the language keeps the qualifier. This proposal changes only where it is written. It adds no
construct that the compiler could replace.

## What it touches

- **Rules 1.7 and 1.8**: the texts change 0130 proposes, so that a parameter qualifier is a kept
  attribute and not part of the type. <!-- doc-refs: skip — Rule 1.8 is the rule change 0130 adds -->
- **Rule 6.6** (change 0130's text): its "no decorator on a parameter" sentence is scoped to an
  entry's parameter and a field of an entry I/O struct.
- **Rule 6.7**: `inout` and `out` are attributes before the parameter, and they leave the list of
  decorated forms that warn and are refused later.
- **Rule 7.2**: the divergence row names `@inout` and `@out`.
- **Rule 7.6**: `out<T>` becomes `@out` in its text and its Enforced by.
- **Rule 8.22**: one phrase names an `@inout` argument.
- **Rule 8.25**: the form, the refusal of the type form, the rationale and the enforcement.
- **Surface §6** (step 7 lists `inout<T>` and `out<T>`), **§7** (the decorated-form row, the
  `TS8075` and `TS8073` rows), **§9**, **§14**, **§26**, **§49**, **§52**, **§65**, **§70** and
  **§76**: each section that writes `inout<T>` or `out<T>` (measured: 34 occurrences in those
  sections) writes `@inout` or `@out`. §70's title becomes "Parameter qualifiers: `@inout` and
  `@out`".
- **Codes**: none added, removed or renumbered. The messages of `TS8028` (the decorated-form
  warning no longer covers a qualifier; a new message on the type form),
  `TS8073`, `TS8075`, the `TS8018` remedy and the host view's reason change, and the tests that
  assert their text follow (Rule 12.5).
- **Examples**: none added or removed. `examples/gallery/reference-parameters/reference-parameters.shade.ts` (17 type-form
  occurrences) and `journeys/class-twins/units.shade.ts` (1) are rewritten. Their emit goldens
  must not move.
- **Exports and names**: none.
- **`AUTHORING.md`**: the section "A function that changes its caller's variable" (about lines
  1968 to 2019: "type the parameter `inout<T>`", the `swap`/`add`/`advance` fence, and line 1976
  "The decorated parameters of earlier releases, `@inout a: f32` and `@out c: f32`, stay…") and
  the GLSL table row (about line 3163) write `@inout` and `@out`. `src/compiler/ts/doc-snippets.test.ts`
  compiles its fences, so the fence and the rule change land together.
- **Merging the implementation**: the implementing pull request rewrites
  `examples/gallery/reference-parameters/reference-parameters.shade.ts`, so it changes how an author writes an example. It is
  not approved in advance (`CLAUDE.md`, Merging): its body shows that example before and after,
  and it waits for the owner to say "merge".

### Draft impact estimate

Known, measured on `583891d2` with `git grep -E '\b(inout|out)<'`:

| Place                               | Files | Occurrences |
| ----------------------------------- | ----- | ----------- |
| `src/`                              | 36    | 139         |
| `docs/`                             | 4     | 73          |
| `changes/` (history; not rewritten) | 2     | 37          |
| `examples/`                         | 1     | 17          |
| `journeys/`                         | 1     | 1           |

Of the 36 files under `src/`, 21 are tests. The others are the compiler's readers and messages
(`attribute-types.ts`, `decorated-form.ts`, `definite.ts`, `host-face.ts`, `lower/references.ts`,
`lower/statement.ts`, `narrowing.ts`), the language service (`ambient.ts`, `diagnostics.ts`,
`docs.ts`, `hover.ts`), `src/cli/migrate.ts`, `src/cli/run.ts`, `src/core/testing/compute-programs.ts`
and `src/AGENTS.md`.

Estimate: one implementing pull request. Duration and cost are not
estimated.

Validation required at implementation:

- `bun run test`, the compile gate (Tint and WebGL2) and the user journeys green.
- The emit goldens of `reference-parameters` and of the class twins unchanged.
- `src/compiler/ts/reference-parameters.test.ts` reads each case in both halves: the attribute
  form with no diagnostic, each refusal once, the hover, go-to-definition at `@inout` that does
  not throw, and the type form refused in each type position.
- `tshc migrate` tests: `@inout v: f32` stays; `v: inout<f32>` becomes
  `@inout v: f32`.
- `bun run docs:impact`, `bun run docs:refs`, `bun run reqs:sync` and
  `python scripts/doorstop-check.py -C`.

### Decisions for the owner

None open. The one decision, the timing of the type form's refusal, was taken by the owner on
2026-11-09 (Owner's decisions).

### Open questions for the owner

None. OD-5 settles the one conflict this proposal meets: change 0130's
Rule 1.8 text says a parameter is part of its type, and OD-5 says a parameter qualifier is <!-- doc-refs: skip — Rule 1.8 is the rule change 0130 adds -->
written before the parameter. No other two principles or rules point different ways for this
change.

### Independent review record

Reviewer: an AI agent (Claude Code) that did not write this proposal, at the coordinator's
request. Date: 2026-11-09. Revision reviewed: `ff9963a5`. The coordinator reproduced the
reviewer's facts. Each finding and its answer:

- **B1 (blocking).** Change 0130's editor items 3 and 4, its Rule 6.6 text, its "proposed rules,
  in short" item 3 and its typecv downstream entry contradict this proposal and were not among
  the replaced texts. Fixed: each is replaced (The proposed rule texts, "Change 0130's other
  texts"; The editor). Rule 6.6 is scoped to an entry's parameter and a field of an entry I/O
  struct. `6.6` is in `rules`. The pointer sentence added to change 0130 at acceptance names
  every replaced part, as a deliberate cross-reference.
- **B2 (blocking).** Option (c), `inout<T>` kept as a second spelling, reverses OD-5, and
  `CLAUDE.md` forbids offering it. Fixed: (c) is removed from the options, the Rule 8.25 text,
  the forms table and the decision. It appears only under Alternatives, as reversing OD-5.
- **S1.** Rules and texts that still name the type form were missing. Fixed: Rule 8.22 and Rule
  6.6 are in `rules`; the Rule 7.2 row's second column, Rule 7.6's Enforced by, Rule 8.25's
  `TS8075` Enforced by clause, and Rule 6.7's second sentence and Rationale on `main` (for the
  case where this proposal lands before change 0130) are replaced. `AUTHORING.md` is in
  Applicability and in What it touches, with `src/compiler/ts/doc-snippets.test.ts`.
- **S2.** Under option (b), `inout<…>` in another type position (a local, a return type, an alias used
  as a parameter's type, a generic argument) compiles silently. Fixed: `TS8028` covers every
  type position in both halves; the ambient aliases stay so TypeScript adds no second
  diagnostic (Rule 12.4). Measured again on `11b6d74e`: the three forms tried give no diagnostic.
- **S3.** `prepareRename` and `rename` at `@inout` throw; signature help shows `swap(a: f32, …)`;
  completion after `@in` offers entry-only attributes. Fixed: editor items 5 and 6 cover rename
  and signature help, and the tests are listed. The completion finding is noted and not changed
  here. Measured again on `11b6d74e`: both throws and the signature label reproduce.
- **S4.** `tshc migrate` reaches none of typeshade.github.io's matches. Fixed: the downstream
  entry and the `tshc migrate` section say that each match is edited by hand at the next pin
  move.
- **S5.** The implementation rewrites `examples/gallery/reference-parameters/reference-parameters.shade.ts`, so it is not
  approved in advance. Fixed: stated under What it touches.
- **S6.** Rule 1.7 on `main` requires projection to valid TypeScript. Fixed: an interim sentence
  for Rule 1.7 on `main` applies if this proposal lands before change 0130.
- **N1.** OD-5 cites change 0111 D5 where D4 is the decision that moved the qualifier into the
  type. Only the owner changes an entry (`docs/owner-decisions.md`, Precedence). The owner
  approved the fix (D5 to D4) on 2026-11-09. The coordinator makes it in a separate pull request
  that changes `docs/owner-decisions.md` only. This proposal cites D4 and D5 for what each
  decided.
- **N2.** `reference-parameters.test.ts` asserts only the `swap` text. Fixed: reworded.
- **N3.** Quote the full npm description. Fixed.
- **N5.** Pin a qualifier on an overload signature as a Rule 12.4 test. Fixed: in the list of
  cases under The editor.

### Approval and plan record

Accepted. The owner (Seungup) approved acceptance in the Claude Code session on 2026-11-09, in
Korean ("0137 승인"), after the before and after forms, the options and their costs were shown
(OD-4). The approval is recorded by the merge of pull request #1125 with `status: accepted`. The
approved revision is this file as merged; the approved scope is refusing the type form at once (option (b)), as written here. The
implementation follows in its own pull requests, each commit with `Change: 0137`. An implementing
pull request that changes how an author writes an example shows one example before and after and
waits for the owner's "merge" (`CLAUDE.md`, Merging). Duration and cost are not estimated.

### Configuration and validation record

**Delivery.** Pull request #1139 (branch `claude/clever-ramanujan-yrfjsq-impl-0137`, base `main`
at `d1ba7283`), by an AI agent (Claude Code) at the coordinator's request. Commits: `16e5465f`
(the compiler, the language service, `tshc migrate`, the example, the journey and the tests),
`64d8cd56` (the rule texts, the surface, `AUTHORING.md`, `docs/typescript-coverage.md`,
`src/AGENTS.md`, `CHANGELOG.md` and `reqs/`), and the commit that adds this record (two test
expectations and this section). Change 0130 was not implemented, so this pull request applied
the texts for `main`: Rule 1.7's interim sentence, Rule 6.7's second sentence and Rationale, and
Rules 7.2, 7.6, 8.22 and 8.25. Rule 6.6 on `main` names no qualifier and is unchanged; Rule 1.8 <!-- doc-refs: skip — Rule 1.8 is the rule change 0130 adds -->
does not exist on `main`. Change 0130's implementation applies its own texts with this
proposal's sentences in place.

**What was delivered.**

- The compiler: `refuseQualifierTypes` (`src/compiler/ts/decorated-form.ts`) reports `TS8028` at
  each written `inout<…>` or `out<…>` in every type position, once. On a parameter the refused
  type still stands for its qualifier (`attribute-types.ts`), and `refuseQualifiedParameter`
  (`lower/function.ts`) withholds its `TS8073` when a qualifier is the type form, so the type
  form's `TS8028` is the one diagnostic. `decoratedForms` and `attributeTypeOf` no longer read a
  qualifier, so `@inout` and `@out` give no warning. The texts of `TS8073`, `TS8075`, the
  `TS8018` remedy and the host view's reason name `@inout` and `@out`.
- `tshc migrate` (`src/cli/migrate.ts`) keeps a written qualifier and rewrites `v: inout<T>` to
  `@inout v: T` on a parameter of a module function; any other type form is named in `skipped`.
- The language service: a TS1206 filter for a qualifier on a parameter of a module function in
  every file (`isQualifierOnModuleFunction`, `diagnostics.ts`); `TS8073` joins
  `DECORATOR_REFUSALS`, so TS1206 goes where the compiler refuses the qualifier; the navigation
  guard (`navigation.ts`) covers a decorator on a parameter of a function that is no class
  member; hover (`hover.ts`) and signature help (`signature.ts`) show `@inout a: f32`; the
  `@inout` and `@out` hover (`docs.ts`) no longer says "decorated form"; completion
  (`completions.ts`) offers neither `inout` nor `out` in a type position. The ambient aliases
  stay.
- `examples/gallery/reference-parameters/reference-parameters.shade.ts` and `journeys/class-twins/units.shade.ts` write
  `@inout` and `@out`. Their emit goldens did not move.

**Functional verification** (2026-11-09; Linux container, Bun 1.4.4, Node 22.23.4, TypeScript
5.6.3, vitest 5.0.5; on `64d8cd56` plus the two test expectations of the record commit):

- `npx tsc --noEmit -p tsconfig.json` and `npx tsc -p tsconfig.tests.json --noEmit`: pass.
- `bun run lint`, `bun run format:check`: pass.
- `npx vitest run` (the whole unit suite), run twice. On `64d8cd56`: 13476 passed, 12 failed in
  5 files. The second run, with the `remedy-lines.test.ts` expectation fixed: 10 failed in 3
  files, `scripts/affected-tests.test.ts` (5) and `scripts/doc-test-selection.test.ts` (4), which fail
  in this container on `main` as well (environmental), and `examples/plain-typescript.test.ts` <!-- doc-refs: skip — the implementing change (pull request 2 of change 0140) deleted the file -->
  (1). `src/compiler/ts/remedy-lines.test.ts` (a new quoted remedy site) and
  `examples/plain-typescript.test.ts` (TS1206 on a qualifier under a plain `tsc`, a cost of <!-- doc-refs: skip — the implementing change (pull request 2 of change 0140) deleted the file -->
  OD-5) were fixed in the record commit, and each then passed on its own run.
- `src/compiler/ts/reference-parameters.test.ts`: 72 passed, among them both halves for every
  row of "Every form that changes": the attribute form with no diagnostic, the type form refused
  once on a parameter, an entry's and a method's parameter, beside a written `@inout`, on a
  local, a return type, an alias, a generic argument and a field; a qualifier on an entry, a
  local function, a constructor, a generic function and an overload signature refused once
  with no TS1206; go-to-definition, prepare-rename and rename at `@inout` and `@out`; signature
  help, hover and completion.
- `src/cli/migrate.test.ts`, `src/compiler/ts/decorated-form.test.ts`,
  `src/compiler/ts/attribute-types.test.ts`, `src/compiler/ts/doc-snippets.test.ts`: pass.
- `bun run bake:goldens`: 355 passed, no golden changed.
- `bun run build` and `bun scripts/bundle-boundary.ts`: pass.
- `bun run gate:compile`: 203 examples, WGSL on Tint 203, GLSL ES 3.00 on WebGL2 140, render
  pipelines on Tint 131, failures 0.
- Not run: the user journeys (packed tarball, WebGPU); CI runs them.

**Document audit** (2026-11-09): `bun scripts/changes.ts --base origin/main` passes (it lists
Rules 1.8 and 6.6 as still to do, for the reasons above); `bun run docs:refs`, 0 dead
references; `bun run docs:impact`, no must-fix item, each review item read; `bun run reqs:sync`,
then `doorstop review` of RULE-0107, RULE-0607, RULE-0702, RULE-0706, RULE-0822, RULE-0825 and
SURF-070 and `doorstop clear` of each suspect surface section after it was read;
`python scripts/doorstop-check.py -C -e -F` passes.

**Deviations.**

- D-1. The `TS8028` text away from a parameter, which this proposal does not spell, is `… a
qualifier is written before a parameter, as "@inout a: f32", and here the type is "f32";
"tshc migrate" rewrites a parameter's type form (change 0137).` Disposition: closed; it names
  the attribute form and `tshc migrate`, as "The type form" requires.
- D-2. The proposal names `hover.ts` for signature help; the work is in
  `src/language-service/signature.ts`. Disposition: closed. <!-- doc-refs: skip — the file was deleted by change 0198 (LS-3); this record names it as it was -->
- D-3. `examples/plain-typescript.test.ts` and `src/compiler/ts/remedy-lines.test.ts`, not <!-- doc-refs: skip — the implementing change (pull request 2 of change 0140) deleted the file -->
  named under "What it touches", follow the change: the first leaves out TS1206 on a qualifier
  and only it, and proves it reads one; the second counts the new remedy site. Disposition:
  closed.
- D-4. `status` first stayed `accepted` in this pull request, at the coordinator's instruction.
  `changes/README.md` (lifecycle, step 4) says the pull request that finishes the compiler
  repository's work sets `implemented`. This pull request does not finish it: the sentences 0137
  gives for Rule 1.8 and Rule 6.6 replace texts of change 0130 that are not on `main` yet, and <!-- doc-refs: skip — Rule 1.8 is added by change 0130 -->
  `scripts/changes.ts` lists both as still to do under 0137. They land with change 0130's
  implementation, and the pull request that lands them sets `implemented`. Disposition: closed.

**Completion** (2026-11-09). Pull request #1147 (change 0130, pull request 1, merged into `main`
as `10b2c859`) landed the sentences this proposal gives for Rule 1.8 and Rule 6.6, and folded
Rule 1.7's interim sentence into change 0130's list. `bun scripts/changes.ts --base origin/main`
on that pull request's head `e2f00ab5` listed Rules 7.2 and 8.25 alone as untouched by its
range, and pull request #1139 delivered both. Every rule and surface section this proposal
declares is delivered on `main`, so this pull request sets `status: implemented`
(`changes/README.md`, lifecycle, step 4). The downstream work stays pending.

## What it owes downstream

Measured on 2026-11-09 with `git grep -E '\b(inout|out)<'` and `git grep -E '@(inout|out)\b'` on
each repository's `origin/main`. `vendor/`, `node_modules/` and `dist/` are left out.

- **typeshade.github.io** (`typeshade/web`, `ed33afb`): the type form in <!-- doc-refs: skip — paths in a downstream repository -->
  `apps/typeshade/src/i18n/en.ts` (12) and `ko.ts` (14), `src/lib/typescript-lowering.ts` (5), <!-- doc-refs: skip — paths in a downstream repository -->
  `src/lib/language-reference.ts` (2), `src/components/pages/LanguageFunctionsPage.astro` (3), <!-- doc-refs: skip — paths in a downstream repository -->
  `content/guide/ko/the-cpu-oracle.md` (7) and `content/guide/ko/migrating-a-glsl-shader.md` (2). <!-- doc-refs: skip — paths in a downstream repository -->
  The TypeAudio website writes it in a generated template, `apps/typeaudio/website/functions/newDefinition.ts`, <!-- doc-refs: skip — paths in a downstream repository -->
  in `public/projects/function-impact.json` (3) and in the check
  `check-function-authoring-browser.ts` (`/state: inout<State>/`). `tshc migrate` reaches none of
  these matches: each is in an i18n string, an `.astro` page, a Markdown guide, a template string
  or JSON, and each is edited by hand at the next pin move. (One more match, `CodeContext.tsx`, is HTML, `out</code>`, and
  not the type form.)
- **vscode-typeshade** (`db3f417`): no type form. Its skill, references, MCP fixtures and inlay <!-- doc-refs: skip — paths in a downstream repository -->
  hints (`packages/tsserver-plugin/src/inlay.ts`, `writesBack`, which reads only the decorator)
  already use `@inout` and `@out`. Its tsserver tests follow the TS1206 filter of this
  repository.
- **typecv** (`4189b3c`, pin `78a9060f`): no type form. 10 `@inout` parameters in <!-- doc-refs: skip — paths in a downstream repository -->
  `src/geometry/gpu/pair-models.shade.ts` (1), `src/mvs/gpu/cloud-knn.shade.ts` (3) and <!-- doc-refs: skip — paths in a downstream repository -->
  `src/mvs/gpu/mvs.shade.ts` (6) stay. Change 0130's downstream entry for typecv lists "10
  `@inout` parameter decorators" to move to types; this proposal cancels that part.
- **radiance** (`3e4efb3`), **typenn** (`3a7d66c`), **typeaudio** (`9c1266d`): no type form and
  no qualifier. Nothing owed.

Each repository in `downstream` records 0137 in `compiler-changes.md` when its pin moves.
