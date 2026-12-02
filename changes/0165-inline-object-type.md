---
id: '0165'
title: An object type literal can stand wherever a type stands, and the compiler makes one anonymous struct for each shape
status: draft
rules:
  - '4.2'
  - '8.21'
surface:
  - 2
  - 49
  - 64
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The pages on value types (surface §2) and on the editor and compiler agreeing (§49) drop the statement that an object type needs a name, and show a parameter typed with a literal; the TS8002 example that quotes the sentence "An object type needs a name where a type stands" is removed or replaced; compiler-changes.md records 0165
  - repo: vscode-typeshade
    what: The skill's text that says to declare an object type once with a type alias follows the new text; compiler-changes.md records 0165
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                     |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0165, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                                                                  |
| Date and attribution          | 2026-12-02, UTC (the drafting date). A Claude Code agent (a single-task session) drafted it and checked the facts below on 2026-12-02. The direction is the owner's, recorded as OD-12 on `main` (merge `d1b8d3b1`). The owner has not yet read this text. |
| Applicability / Effectivity   | The type mapper (`src/compiler/ts/type-map/`, `unsupported-syntax.ts`), struct synthesis in the front end, both emitters (WGSL and GLSL), the language service's hover and the host view (`src/compiler/ts/host-view.ts`). No release version is assigned. |
| Review baseline               | `origin/main` at `0245f26e` (merge of pull request #1890). Every fact below was checked in a worktree of that commit.                                                                                                                                      |
| Review and revision authority | No pull request is assigned yet. Git records revisions. PR review and merge records establish decisions.                                                                                                                                                   |

Each statement below is labelled where the difference matters: **Fact** (checked, with its
configuration), **Inference**, **Proposal** or **Decision**.

## What changes

**Fact.** An object type literal, `{ width: f32, height: f32 }`, is refused wherever a type
stands: a parameter, a result, a local, a field and the argument of `uniform<…>`. Both halves
give `TS8002`, with a remedy sentence (pull request #1877). The same fields behind a type alias
work (Rule 4.2: an alias over an object type is one struct).

**Proposal.** The compiler accepts an object type literal in every place a type stands. It
makes one anonymous struct for each distinct literal.

1. A literal is a list of properties, each `name: T`, separated by `,` or `;` as TypeScript
   allows. Other members are in Q3.
2. Two literals with the same field names, the same field types and the same order are one
   struct. A different name, type or order is another struct.
3. The anonymous struct is named by the compiler. In WGSL and GLSL the name is chosen by the
   writer and is no author-facing name (Rule 2.1). In a diagnostic and in a hover the type is
   shown as the author wrote it, `{ width: f32; height: f32 }`.
4. A literal is allowed as a parameter type, a result type, a local's annotation, a class or
   interface field, an element of an array or of an optional, and the argument of `uniform<…>`
   and `storage<…>`. A struct that a binding holds follows the layout rules of a named struct.
5. In the host view (Rule 8.21), the type of a struct with no exported class is already written
   as a literal. A parameter written as a literal gets the same text.
6. The sentence of `TS8002` that says an object type needs a name is removed. The code stays for
   its other uses.

### Example: the owner's `Frame` example, before and after

Before (today): the author must name the type, and a name stands for one place.

```ts
type Size = { width: f32; height: f32 };
export function update(t: f32, size: Size): f32 {
  return t * size.width + size.height;
}

declare const frame: uniform<{ size: vec2; time: f32 }>;
// TS8002: Unsupported type syntax "{ size: vec2, time: f32 }". An object type needs a name where
// a type stands: declare it once with a type alias, and write that name in its place (Rule 4.2).
```

After: the author writes the type where it stands, as TypeScript allows.

```ts
export function update(t: f32, size: { width: f32; height: f32 }): f32 {
  return t * size.width + size.height;
}

declare const frame: uniform<{ size: vec2; time: f32 }>;
```

### Facts checked on the baseline

All checks ran on 2026-12-02 in a worktree of `origin/main` at `0245f26e`, with Bun 1.4.4 and
Vitest 5.0.5, through `bothHalves` of `src/testing/both-halves.ts` (`compile()` and the language
service on the same source).

| #   | Fact                                                                                                                                                                                                                                                                                                                                                                     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| F1  | A parameter `s: { width: f32, height: f32 }`, a result `{ a: f32, b: f32 }`, a local `const p: { a: f32, b: f32 }`, a class field and `uniform<{ size: vec2, time: f32 }>` each give `TS8002` in both halves, with the same sentence: `An object type needs a name where a type stands: declare it once with a type alias, and write that name in its place (Rule 4.2).` |
| F2  | The class field case gives a second error in both halves: `TS8022: Object literal { width, height } does not match a known struct.`                                                                                                                                                                                                                                      |
| F3  | The same source with `type Size = { width: f32, height: f32 }` and `s: Size` gives 0 diagnostics in both halves. The hover on `Size` shows the literal as `type Size = { width: f32; height: f32 }`.                                                                                                                                                                     |
| F4  | A struct is nominal today. With `type Size` and `type Box` over the same two fields, `area(b)` where `b: Box` and `area` takes `Size` gives `TS8003: Argument 1 of "area" is Box, and "area" takes Size. A struct is its own type whatever its fields, so pass a value of type Size.` in both halves (`src/compiler/ts/lower/expression-misc.ts`).                       |
| F5  | Surface §49 ("A binding still needs a named type") says that the refusal of `uniform<{ m: mat4 }>` "is a gap rather than a rule", and that accepting it means synthesising an anonymous struct, a name, a place in the module's structs and a layout.                                                                                                                    |
| F6  | The host view already writes a struct with no exported class as a literal, for example `readonly { readonly c: u32; readonly w: f32 }[]` (`src/compiler/ts/host-face.test.ts`).                                                                                                                                                                                          |

**Not run.** The proposed behaviour (not implemented), a measurement against Tint of an
anonymous struct's layout in a uniform or a storage binding, the emitted WGSL and GLSL, and the
full unit suite did not run.

## Why

**Fact.** `docs/language-design.md` has no rule that refuses a literal for the program's meaning
on the GPU. The refusal is a gap (F5). The owner said on 2026-12-02: "안내가 아니라 왜 안되냐고요.
되는게 개발자가 생각하기에 맞잖아요." and recorded OD-12.

**Why a literal is more than a shorter alias.** A developer writes `size: { width: f32; height:
f32 }` for a value that has one use. A name for it is ceremony, and the remedy sentence of #1877
only tells the developer to add it. OD-12 says the compiler's convenience is not a reason.

**Alternatives.**

- Keep the refusal and improve the sentence. OD-12 rejects this.
- Accept a literal only as a parameter type. It leaves the same refusal for a result, a local and
  a binding, which OD-12 names as "no other blocks like this". The proposal covers every place.

## Owner's decisions

The proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- **OD-12.** A form TypeScript accepts is not refused for the compiler's convenience. This is the
  decision of the proposal. It is the case that OD-12 records.
- **OD-3.** The compiler names, lays out and emits the struct. The author writes the type once.
- **OD-9.** The emitted code does not look like the source: the anonymous struct has a
  compiler-chosen name in WGSL and GLSL.
- **OD-5.** An object stays a reference, as for a named struct.
- **OD-4.** The example above shows the change before the owner decides.
- OD-1, OD-2, OD-6, OD-7, OD-8, OD-10 and OD-11 do not apply.

**The owner's direction (2026-12-02).** The owner, in the words quoted above, asked why an inline
`{ width: f32, height: f32 }` as a parameter type does not work, and decided to accept it. The
orchestrating session extended it to every place a type stands. OD-12 holds the decision, merged
on `main` as `d1b8d3b1`.

**Other documents.** Rule 4.2 says an alias, an interface or a class over an object type is one
struct. It does not say what a literal is, so the rule is extended, not reversed. `docs/dx.md`
principle 1 (the unit is the function call) and principle 4 (no ceremony) agree.

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, no diagnostic code and no surface form.
The literal is TypeScript's own form, and the author writes nothing that the compiler can decide.
The proposal extends Rule 4.2 and removes a refusal. The compiler's work is to make the struct.

## What it touches

| Item                                                          | Change                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Rule 4.2 (`docs/language-design.md`)                          | Adds: an object type literal is one struct for each shape (points 1 to 4).                                                                                                                                                                                         |
| Rule 8.21                                                     | States that a parameter written as a literal is a host value of the same form as an alias of it.                                                                                                                                                                   |
| Surface §2                                                    | Shows a literal as a parameter, a result and a local.                                                                                                                                                                                                              |
| Surface §49                                                   | Removes "A binding still needs a named type", and shows `uniform<{ m: mat4 }>` as accepted.                                                                                                                                                                        |
| Surface §64                                                   | The host declaration of a literal parameter.                                                                                                                                                                                                                       |
| `src/compiler/ts/type-map/unsupported-syntax.ts` and its test | The object type case is removed. The test of the sentence is replaced by a test of the accepted forms.                                                                                                                                                             |
| The type mapper and struct synthesis                          | One anonymous struct for each shape, with the shape as the key (point 2).                                                                                                                                                                                          |
| The WGSL and GLSL writers                                     | A name for an anonymous struct, stable for one shape and free of the names the author wrote.                                                                                                                                                                       |
| The language service                                          | Hover and diagnostics show the literal as the author wrote it.                                                                                                                                                                                                     |
| Tests                                                         | `bothTake` of each place of point 4, and `bothRefuse` of a shape that stays refused (Q3). A layout test of a literal in `uniform<…>` and `storage<…>` (Rule 13.3: one Tint measurement with its valid neighbours). The emit goldens, if an example uses a literal. |
| `docs/language-design.md` requirements (`reqs/`)              | `bun run reqs:sync` after the rule text changes; a person runs `doorstop review`.                                                                                                                                                                                  |
| `CHANGELOG.md`                                                | One entry.                                                                                                                                                                                                                                                         |

### Draft impact estimate

**Known.** One refusal is removed and one struct form is added. No author-facing name and no
diagnostic code are added. Programs that use an alias keep their meaning.

**Unknown.** The work and its cost are not estimated. The layout of an anonymous struct in a
binding is not measured. The name chosen for the struct in WGSL and GLSL is not designed. The
effect on the generated host code of a struct with no class is not read beyond F6.

**Decisions to resolve before acceptance:** Q1, Q2 and Q3.

### Independent review record

Not yet performed. `README.md` (Independent review) asks for one review by an agent or a person
that did not write this proposal, before the owner decides. The record stays empty until that
review runs.

### Approval and plan record

This record does not yet apply. Acceptance will require the owner's decision on the pull request,
the finalized impact declarations, the independent review and the agreed milestones.

### Configuration and validation record

This record does not yet apply. Delivery will require the evidence below. It is not a completed
result.

1. `bothTake` on a literal in each place of point 4, and on the owner's example above.
2. `bothRefuse` on each shape that stays refused, with the sentence and the code (Rule 12.5).
3. One Tint measurement of a literal in `uniform<…>` and `storage<…>`, with its valid neighbours.
4. A host test: a call with an object for a literal parameter, on the CPU tier.
5. `bun scripts/changes.ts`, `bun run docs:impact`, `bun run docs:refs`, `bun run reqs:sync`,
   `python scripts/doorstop-check.py -C` and the compile gate.
6. Document audit: Rule 4.2, surface §2, §49 and §64 and the `TS8002` text agree with the
   delivered behaviour.

## What it owes downstream

**`typeshade.github.io`.** The pages on value types (§2) and on the editor and the compiler
agreeing (§49) drop the statement that an object type needs a name. A page that quotes the
sentence of `TS8002` as a refusal example is replaced. `compiler-changes.md` records 0165. The
repository was not searched for this draft.

**`vscode-typeshade`.** The skill's text that tells the developer to declare an object type with
a type alias follows the new text. `compiler-changes.md` records 0165. The repository was not
searched for this draft.

Both obligations stay pending until the proposal is accepted and its compiler pins move.

## Open questions

1. **Q1. Is a literal one type with a named struct of the same fields?** Today a struct is
   nominal (F4): `Box` does not pass for `Size`. TypeScript is structural: it accepts both. The
   two principles point different ways: Rule 4.2's "one struct" and the nominal `TS8003` against
   OD-12 and TypeScript's own rule. Example: `size: { width: f32; height: f32 }` called with a
   value of type `Size`.
   1. (Recommended) A literal and a named struct with the same fields, types and order are
      compatible in both directions. A value converts without a copy of meaning. Risk: it
      changes `TS8003` for the literal case only, and the implementation needs a compatibility
      check beyond the shape key. It can be undone.
   2. A literal is compatible only with another literal of the same shape. A named struct
      still does not pass for a literal. Risk: the developer who names a type later meets the
      refusal of F4, which is a gap under OD-12 and stays on the gap register as open work.
      It can be undone.
      The owner decides, since the rule it touches is the nominal rule that `TS8003` states.
2. **Q2. Is field order part of the shape?** Recommended: yes, in the first stage (point 2),
   because order sets the layout. TypeScript ignores order. A literal with the same fields in
   another order is another struct, and a call that passes one for the other is refused as "not
   supported yet" (OD-12), not as a design.
3. **Q3. Which members are in the first stage?** Recommended: properties with a name and a type.
   An optional property `x?: T`, a method signature, an index signature, a `readonly` modifier
   and a nested literal are decided here: nested literals are accepted (the same rule applies to
   the inner type), and the other four are refused as "not supported yet" with a sentence that
   names the member (OD-12, OD-10).
