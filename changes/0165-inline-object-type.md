---
id: '0165'
title: An object type literal can stand wherever a type stands, and the compiler makes one anonymous struct for each shape
status: accepted
rules:
  - '4.2'
  - '6.9'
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
| Identity and status           | Proposal 0165, `status: accepted`. The front matter is the identity and lifecycle authority.                                                                                                                                                               |
| Date and attribution          | 2026-12-02, UTC (the drafting date). A Claude Code agent (a single-task session) drafted it and checked the facts below on 2026-12-02. The direction is the owner's, recorded as OD-12 on `main` (merge `d1b8d3b1`). The owner has not yet read this text. |
| Applicability / Effectivity   | The type mapper (`src/compiler/ts/type-map/`, `unsupported-syntax.ts`), struct synthesis in the front end, both emitters (WGSL and GLSL), the language service's hover and the host view (`src/compiler/ts/host-view.ts`). No release version is assigned. |
| Review baseline               | `origin/main` at `0245f26e` (merge of pull request #1890). Every fact below was checked in a worktree of that commit.                                                                                                                                      |
| Review and revision authority | The pull request is #1898. Git records revisions. PR review and merge records establish decisions.                                                                                                                                                         |

Each statement below is labelled where the difference matters: **Fact** (checked, with its
configuration), **Inference**, **Proposal** or **Decision**.

## What changes

**Fact.** An object type literal, `{ width: f32, height: f32 }`, is refused wherever a type
stands: a parameter, a result, a local, a field and the argument of `uniform<…>`. Both halves
give `TS8002`, with a remedy sentence (pull request #1877). The same fields behind a type alias
work (Rule 4.2: an alias over an object type is one struct).

**Proposal.** The compiler accepts an object type literal in every place a type stands. A
literal is a fourth spelling of a struct (Rule 6.9).

1. A literal is a list of properties separated by `,` or `;`, as TypeScript allows. The members
   it accepts are the members the alias form accepts today (F7 and Open questions, item 3).
2. **One struct for each field set (OD-5).** The compiler emits one struct for each set of
   (field name, field type) pairs. The key ignores the order of the fields. Two literals with the
   same field set are one struct. A literal and a named struct with the same field set are
   one struct too: the literal is that named struct. A write through a parameter typed with a
   literal therefore reaches the caller's `Size`, as it does through a parameter typed `Size`.
3. **Order is not part of the key.** TypeScript ignores the order of properties. The author
   cannot see the order of a struct's fields, because a host value is an object (Rule 8.21). The
   layout in a binding follows the declaration that made the struct: a named declaration, or else
   the first literal in source order.
4. **Names.** The compiler names an anonymous struct. The name is a function of the field set
   (a hash of the sorted `name:type` list), so it does not change when the source is edited
   elsewhere or when a literal is written in another order. It is not an author-facing name
   (Rule 2.1). A diagnostic and a hover show the type as the author wrote it,
   `{ width: f32; height: f32 }`.
5. **Places.** A literal is allowed as a parameter type, a result type, a local's annotation, a
   class or interface field, an element of an array or of an optional, and the argument of
   `uniform<…>` and `storage<…>`. A struct that a binding holds follows the layout rules of a
   named struct.
6. In the host view (Rule 8.21), the type of a struct with no exported class is already written
   as a literal. A parameter written as a literal gets the same text.
7. The sentence of `TS8002` that says an object type needs a name is removed. The code stays for
   its other uses.
8. **Two named structs with one field set.** A literal whose field set matches two or more named
   structs takes the struct that its context names (a parameter, an annotation). If the context
   names both (a union of the two structs, or a generic parameter that either satisfies), the
   literal is refused as "not supported yet", with a sentence that names both structs. A bare
   literal with no context is refused the same way. The ambiguity exists only because two named
   structs of one field set are two types today (F7, the nominal gap between named structs).
   Closing that gap removes the ambiguity and this point with it. The gap is on the gap register
   (`docs/gap-register.md`) as open work. Next action: the implementing slice states the rule and
   amends this record if it widens.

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

### Example: one struct, whatever the order and the spelling

```ts
type Size = { width: f32; height: f32 };

function area(s: { height: f32; width: f32 }): f32 {
  return s.width * s.height;
}

export function grow(size: Size): f32 {
  area(size);                          // accepted: the same field set, one struct
  const t: { width: f32; height: f32 } = size; // the same Size, not a copy
  return area(t);
}
```

Before, `area(size)` is `TS8002` at the literal, and with an alias in its place it is `TS8003`
when the alias is another struct. After, all three spellings are one struct, and a write through
`s` or `t` changes `size`.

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
| F7  | The alias form accepts today: `,` and `;` as separators, `readonly a: f32` and `a?: f32` (0 diagnostics, both halves). It refuses a method signature and an index signature (`TS8010`, both halves) and a nested literal (`TS8002`, the gap of this proposal). Two aliases over one field set in different order give `TS8003` at a call (both halves).                  |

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
- **OD-5.** An object is a reference. One struct for each field set (point 2) is what makes a write through a literal-typed parameter reach the caller's value.
- **OD-4.** The example above shows the change before the owner decides.
- OD-1, OD-2, OD-6, OD-7, OD-8, OD-10 and OD-11 do not apply.
- Compatibility of a literal with a named struct of the same fields is decided by OD-12: TypeScript is structural, and no rule of `docs/language-design.md` makes a struct nominal. Rule 4.2 says an alias is one struct. The text "A struct is its own type whatever its fields" is a sentence of `src/compiler/ts/lower/expression-misc.ts` (`TS8003`), not a rule.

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

| Item                                                          | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rule 4.2 (`docs/language-design.md`)                          | Adds: an object type literal is one struct for each shape (points 1 to 4).                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Rule 8.21                                                     | States that a parameter written as a literal is a host value of the same form as an alias of it.                                                                                                                                                                                                                                                                                                                                                                                                              |
| Surface §2                                                    | Shows a literal as a parameter, a result and a local.                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Surface §49                                                   | Removes "A binding still needs a named type", and shows `uniform<{ m: mat4 }>` as accepted.                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Surface §64                                                   | The host declaration of a literal parameter.                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `src/compiler/ts/type-map/unsupported-syntax.ts` and its test | The object type case is removed. The test of the sentence is replaced by a test of the accepted forms.                                                                                                                                                                                                                                                                                                                                                                                                        |
| The type mapper and struct synthesis                          | One anonymous struct for each shape, with the shape as the key (point 2).                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| The WGSL and GLSL writers                                     | A name for an anonymous struct, stable for one shape and free of the names the author wrote.                                                                                                                                                                                                                                                                                                                                                                                                                  |
| The language service                                          | Hover and diagnostics show the literal as the author wrote it.                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Tests                                                         | `bothTake` of each place of point 5, and `bothRefuse` of the members that stay refused (a method signature and an index signature, `TS8010`, with the sentence and the code of the alias form). A struct-name stability test (the same field set in another order, in another file and after an unrelated edit gives the same name). A layout test of a literal in `uniform<…>` and `storage<…>` (Rule 13.3: one Tint measurement with its valid neighbours). The emit goldens, if an example uses a literal. |
| `docs/language-design.md` requirements (`reqs/`)              | `bun run reqs:sync` after the rule text changes; a person runs `doorstop review`.                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `CHANGELOG.md`                                                | One entry.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

### Draft impact estimate

**Known.** One refusal is removed and one struct form is added. No author-facing name and no
diagnostic code are added. Programs that use an alias keep their meaning.

**Unknown.** The work and its cost are not estimated. The layout of an anonymous struct in a
binding is not measured. The spelling of the struct name in WGSL and GLSL is not designed beyond point 4. The
effect on the generated host code of a struct with no class is not read beyond F6.

**Decisions to resolve before acceptance:** none for the owner (Open questions).

### Independent review record

- Reviewer: the reviewer of the orchestrating session `session_017fz53SGjwDwHVKa9RHKiEm`, who
  did not write this proposal. Date: 2026-12-02. Revision reviewed: `d926e687`.
- Verdict: blocked. The findings and the answers:

| #   | Finding                                                                                                 | Answer                                                                                                                                  |
| --- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Q1 is settled by OD-12. A literal and a named struct of one field set are compatible both ways.         | Fixed. Q1 is removed as an owner question. Owner's decisions cites OD-12 and says `TS8003` is implementation text, not Rule 4.2.        |
| 2   | OD-5 needs reference semantics: one struct for each field set, so a write reaches the caller's `Size`.  | Fixed. Points 2 and 3, and the example of one struct whatever the order and spelling.                                                   |
| 3   | Q2: TypeScript ignores order. Key the shape canonically, and word a staged part as "not supported yet". | Fixed. The key is the field set (point 3). The layout follows the declaration that made the struct. No part of order is staged.         |
| 4   | Q3: state each member against the alias form. Drop the OD-10 citation.                                  | Fixed. F7 and the answer to Q3 list each member. The OD-10 citation is removed.                                                         |
| 5   | Add an example of two literals in different order, and a struct-name stability test.                    | Fixed. The example is in What changes. The name is a function of the field set (point 4), and the stability test is in What it touches. |
| 6   | Confirm the change to `gap-register.md` is only a status entry.                                         | The pull request changes no file but this proposal (`git diff --stat origin/main...HEAD`). The implementing pull request updates G-01.  |
| 7   | Say whether an owner question remains.                                                                  | None remains (Open questions).                                                                                                          |

**Re-review.** The same reviewer, 2026-12-02, at head `f1030e16`: no blocking finding. Its
non-blocking notes and the answers:

| #   | Note                                                                         | Answer                                                                                                                                                                     |
| --- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Point 8 depends on the named-to-named nominal gap.                           | Fixed. Point 8 says so, and that closing the gap removes the ambiguity.                                                                                                    |
| 2   | Say what happens when the context names both structs (a union or a generic). | Fixed. Point 8: refused as "not supported yet", with a sentence that names both structs.                                                                                   |
| 3   | Point the Q3 test line at `TS8010`.                                          | Fixed. What it touches names the method and index signature refusals, with `TS8010`.                                                                                       |
| 4   | Confirm that Rule 6.9's text lists the struct spellings.                     | Confirmed on `origin/main` at `0245f26e`: "A struct must be the members written in it, in one of three spellings (`class`, `interface`, a `type` over an object literal)." |

The status stays `draft`. The owner decides on acceptance.

Rule 6.9, not only Rule 4.2, is amended: the register's G-01 cites Rule 6.9 as the rule that
lists the three spellings, so the front matter now lists '6.9'.

### Approval and plan record

- **Decision.** The owner approved the proposal on 2026-12-02 with the word "승인". The owner gave it after being shown the before and after example and the results of the independent review. The orchestrating session `session_017fz53SGjwDwHVKa9RHKiEm` relayed the word to this author. This author did not read the owner's own message.
- **Independent review.** No blocking finding at the reviewed heads: `94b976ea` for the second review, and the earlier head for the first (Independent review record).
- **Approved scope.** The front matter of this record: rules, surface sections, examples and downstream work as declared. The approved revision is the one that contains this paragraph and is merged with `status: accepted`. Its commit is not named here, since a document does not name the commit that contains it.
- **Responsibilities and milestones.** Unassigned. No schedule is agreed. No estimate of time or cost is established.
- **Validation required.** The list in the Configuration and validation record below.
- **Merge.** The pull request is merged by the owner's go-ahead or by the review the repository requires. This record does not merge it.

### Configuration and validation record

This record does not yet apply. Delivery will require the evidence below. It is not a completed
result.

1. `bothTake` on a literal in each place of point 5, and on the owner's example above.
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

No question remains for the owner. OD-12 settles the three questions of the first draft:

1. **Compatibility with a named struct.** Settled by OD-12: compatible in both directions (point
   2). The nominal `TS8003` between a literal and a struct goes away. The nominal `TS8003`
   between two named structs of one field set (F7) is a gap found and left: the gap register
   lists it, and this proposal does not close it.
2. **Order.** Settled: the key ignores order (point 3).
3. **Members.** The literal accepts what the alias form accepts (F7): `readonly`, `x?: T`, both
   separators and a nested literal. A method signature and an index signature stay refused with
   `TS8010`, as the alias form refuses them, and the refusal does not depend on the spelling.

Two items remain for the implementation. Each is registered work, with its next action:

- Point 8: the rule for a bare literal that matches two named structs. Next action: the first
  implementing slice states it and amends this record if it widens.
- The gap register (`docs/gap-register.md`, G-01): the implementing pull request changes the
  status of G-01 and G-02's neighbours that it closes. This proposal changes no gap-register
  entry.
