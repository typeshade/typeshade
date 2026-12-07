---
id: '0171'
title: The options of an attribute type may be written as a named object type
status: implemented
rules:
  - '6.6'
  - '6.9'
surface:
  - 53
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream: []
---

<!-- doc-refs: skip-file — a proposal names the files it will change -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0171, `status: implemented`. The front matter is the identity and lifecycle authority. Pull request #2030 merged this file with `status: accepted` (merge `f0780973`, 2026-12-05, see "Approval and plan record"). Pull request #2062 (merge `427ac60f`, 2026-12-07) delivered the compiler repository's work. Pull request #2064 (merge `c0f2e472`, 2026-12-07) is a follow-up fix under Rule 6.6. The Configuration and validation record holds the delivered configuration.                                                                                                                                   |
| Date and attribution          | 2026-12-04 (UTC). An AI agent (Claude, a Claude Code session of the orchestrating session of issue #2015) drafted it on that date. On 2026-12-04 the owner said "승인" in the conversation. The orchestrating session read that word as a direction (see "Owner's decisions"). On 2026-12-05 the owner said "승인" to a list that showed questions Q1 to Q7 as written below. The orchestrating session read the word as the recommended option of each question that had one. Q2 is not among what the owner answered. Reviews 1 and 2 ran (see "Independent review record").                                            |
| Applicability / Effectivity   | `src/compiler/ts/attribute-types.ts`, `src/compiler/ts/structs/inheritance.ts`, `src/compiler/ts/lower/return-location.ts`, `src/compiler/ts/lower/function-signature/`, `src/compiler/ts/builtin-type-form.ts`, `src/language-service/diagnostics/same-mistake-spans.ts` (readers of the options argument), `docs/language-design.md` Rules 6.6 and 6.9, `docs/use-typeshade-surface.md` §53, `CHANGELOG.md`. No release version is assigned.                                                                                                                                                                            |
| Review baseline               | `origin/main` at `572d0807a` (the merge of pull request #2014, which holds Amendment A2 of proposal 0167). Every measured cell below was measured at that commit on 2026-12-04, with `bothHalves` of `src/testing/both-halves.ts` and Bun. Tint was measured on 2026-12-04 with Chrome for Testing 158.0.8127.36 (WebGPU on SwiftShader). The record of this proposal is the pull request of branch `claude/proposal-0171-named-options`. Draft pull request #2017 (branch `claude/proposal-0171-option-object-alias`) is the earlier draft. It held the first review and the answers, and it is replaced by this record. |
| Review and revision authority | Issue #2015 holds the bug part. The pull request of branch `claude/proposal-0171-named-options` is assigned to this proposal. Pull request #2017 is the earlier draft. Git records revisions. Pull request review and merge records establish decisions. This proposal states no decision beyond the one in "Owner's decisions".                                                                                                                                                                                                                                                                                          |

## What changes

Issue #2015 reports that a type alias of an options object, written as the third argument of `location<n, T, O>`, drops the option. The WGSL then holds a struct that the author did not write. This proposal records the owner's word "승인" and the rule that supports the form. The orchestrating session read that word as option 1 of question Q5 of Amendment A2 of proposal 0167.

Proposed behaviour (nothing here is implemented):

1. Where an attribute type takes options, the options may be written as a named type. The type is one of these: a `type` alias of an object type, an `interface`, a `class` whose members are all option fields, a generic alias with its type arguments, or an intersection of such types. An alias of one of these is also taken. The program declares it or imports it.
2. The compiler reads that type as the options it names, as it reads the same options written in place. Each member is an option name. The value of each option is read by the rules of Amendments A2 and A3 of proposal 0167.
3. A named type that stands where options stand is not a struct (Rule 6.9). The compiler emits no struct for it.
4. In the second argument of `builtin<N, …>`, a name that resolves to an object type is the options, on every builtin. The per-option rules then decide which options a place takes, as they do for the same options written in place. A name that resolves to anything else is the written type of the migration form (Rule 6.6).
5. A utility type at an options place, `Readonly<O>` or `Partial<O>`, is refused with text X as not supported yet, and not with `Unknown type`. `Readonly<O>` has one meaning and `Partial<O>` makes each member optional, so both are gaps of OD-12 and each gets a gap-register row. A name that nothing declares gets the `TS8002` sentence `Unknown type "Foo". …`, as at a value place.
6. A form that is not supported yet is refused with a sentence of its own that says so (A3.4 style). It is never dropped.
7. A member that is not an option name has no meaning on the GPU. It is refused with text K, in a named type and in place, and never dropped with no word (question Q2, OD-13).

The places are those of Rule 6.6. They are the second argument of `builtin<…>` and the third argument of `location<n, T, O>`. Each stands on a vertex or fragment result, on a field of an entry struct, or on an entry parameter.

Example, one before and one after (OD-4). The source is the one of issue #2015, and the author writes the options once, as a named type:

```ts
"use typeshade";
type ObjI = { interpolate: "flat" };
@fragment export function fs(): location<0, vec4, ObjI> {
  return vec4(1);
}
```

- Before, `origin/main` at `572d0807a`: no diagnostic in either half. The WGSL is:

```wgsl
struct ObjI {
  interpolate: u32,
}

@fragment
fn fs() -> @location(0) vec4<f32> {
  return vec4<f32>(1.0);
}
```

The result line has no `@interpolate(flat)`. The struct `ObjI` is a stray line.

- After this proposal, no diagnostic in either half. The WGSL is the emit of `{ interpolate: "flat" }` written in place, and it holds no struct:

```wgsl
@fragment
fn fs() -> @location(0) @interpolate(flat) vec4<f32> {
  return vec4<f32>(1.0);
}
```

A second example, for a position. Before, the author who writes `type Pos = { invariant: true }` and `@vertex export function vs(): builtin<"position", Pos>` gets four diagnostics in both halves, and the first one reads `"Pos.invariant" is at a location and is "true"; …`. After, no diagnostic, and the result line is `-> @invariant @builtin(position) vec4<f32>`.

Exclusions:

- The value of each option (an alias of `true`, of `"flat"` or of `0`) is Amendments A2 and A3 of proposal 0167. This proposal reads the object. Those amendments read the value.
- No new author-facing name, no new code and no new example is added.
- The decorated form (`@interpolate("flat")`) is not touched.

### The part that is a plain bug, and the part that needs the owner

- Plain bug, no proposal: the module holds a struct that the author never wrote (issue #2015). Rule 6.6 says that an option is written in an object type of options. The compiler already reads such a type written in place (rows L1, P1). No rule makes a named options type a struct. The struct comes from the struct table. The table collects every `type` over an object literal and every `interface` that a type name reaches. `reachableCandidates` of `src/compiler/ts/structs/inheritance.ts` visits every type name of the file, the options argument included. That inference was read from the code. It was not run in a debugger.
- Not a plain bug, needs the owner: what the compiler does instead of emitting the struct. Two answers exist. Read the options (this proposal), or refuse the form. A refusal needs a new sentence of §53 (Rule 12.5), and OD-9 allows it only as "not supported yet". On 2026-12-04 the owner said "승인", which the orchestrating session read as the choice to read the options. Removing the struct alone would leave the dropped option as the one fault left, so it is not a fix.
- Order: the implementing pull request fixes the struct and reads the options in one change, with `Change: 0171`. A pull request that removes only the struct is not proposed.

## Why

### Measurement record

Configuration. Date 2026-12-04. Tree `origin/main` at `572d0807a`. Tools: `bothHalves` for one file, and `compile()` with `readDocument` beside the language service for the imported rows. The probes are scratch scripts and are not committed. C is `compile()`, E is the language service. A dash means no diagnostic. Pull request #2003 (Amendment A1 of proposal 0167) is not merged. So `{ invariant: false }` is not read yet on this tree. The two halves gave the same list of diagnostics in every row, except the rows that name a `typescript` line. **Not run:** ANGLE and any WebGL2 driver, any device, hover and completion of the editor, and the gzip size of any bundle. Every "After" cell is a proposal, because no code is written.

The places measured:

- Position, with `{ invariant: true }`: a vertex result `@vertex vs(): builtin<"position", O>` (`vres`), a field `pos: builtin<"position", O>` of the struct a vertex entry returns (`spos`) and a fragment parameter `fs(p: builtin<"position", O>)` (`fpar-pos`).
- Location, with `{ interpolate: "flat" }`: a bare fragment result `location<0, vec4, O>` (`fres`) and a field `uv: location<0, f32, O>` of the struct a vertex entry returns (`sloc`). The third place is a fragment parameter written the same way (`fpar-loc`).
- Pair, with `blend_src`: two fields `a` and `b` of a struct that a fragment entry returns (`pair`).

Table 1. Position places, `O` as the options.

| Row | How the options are written                                                                                            | Main: C, E, emit                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| N1  | in place, `{ invariant: true }`                                                                                        | C -. E -. `@invariant` in each place                                                                                                                                                                                                                                                                                                                                                                                                                       |
| N2  | `type O = { invariant: true }`, `O`                                                                                    | `vres`: four diagnostics in each half. `spos`: two. `fpar-pos`: four. The texts are in Table 4. No module                                                                                                                                                                                                                                                                                                                                                  |
| N3  | a chain `type O0 = { invariant: true }`, `type O = O0`; and `interface O { invariant: true }`                          | as N2, naming `O0` for the chain                                                                                                                                                                                                                                                                                                                                                                                                                           |
| N4  | imported: `import type { O as LO }` with `export type O = { invariant: true }`                                         | `vres`: the four codes of N2 in another order (`TS8020` first). No module                                                                                                                                                                                                                                                                                                                                                                                  |
| N5  | a generic alias `type Opt<T> = { invariant: T }`, `Opt<true>`                                                          | one `TS8010` in each place: `"Opt" is a generic type alias; a generic struct is written as a class, class Opt<T> { invariant: T } (surface §32).`                                                                                                                                                                                                                                                                                                          |
| N6  | an alias with an unknown key `type O = { invariant: true, color: 1 }`                                                  | the diagnostics of N2, and two more: `TS8003` and `TS8002` for `color`                                                                                                                                                                                                                                                                                                                                                                                     |
| N7  | the unknown key written in place: `{ invariant: true, color: 1 }`                                                      | C -. E -. `@invariant`. The key `color` is dropped with no word                                                                                                                                                                                                                                                                                                                                                                                            |
| N8  | an intersection in place, `{ invariant: true } & { invariant: true }`; and an alias intersection `A & B`               | `TS8002` in both halves: `An intersection is one value in every one of its types at once, and { invariant: true } and { invariant: true } have different layouts, so no GPU value is both. Only a brand is erased: a property under a "unique symbol" key, or one typed as a string literal.` The alias form names `A and B`. `TS8002` `Unsupported type syntax "true".` comes beside it, once for the inline form and twice for the alias form. No module |
| N9  | the alias also used as a value type elsewhere (`class UsesO { o: O }`)                                                 | as N2                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| N10 | a builtin whose second argument is a named type that is the written type: `type U = u32`, `builtin<"vertex_index", U>` | C -. E: the `TS8028` warning of the migration form, `"vertex_index" has the type WGSL gives it, u32: write builtin<"vertex_index">, or run "tshc migrate".` The same as the written `u32`                                                                                                                                                                                                                                                                  |

Table 2. Location places, `O` as the options.

| Row | How the options are written                                                                                                                                | Main: C, E, emit                                                                                                                                                                                                                                                                                                                 |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1  | in place, `{ interpolate: "flat" }`                                                                                                                        | C -. E -. `@interpolate(flat)` in each place                                                                                                                                                                                                                                                                                     |
| L2  | `type ObjI = { interpolate: "flat" }`, `ObjI` (issue #2015)                                                                                                | C -. E -. No `@interpolate`. The module holds `struct ObjI { interpolate: u32, }`. The same in the three places. The GLSL text has no struct and no `flat`                                                                                                                                                                       |
| L3  | a chain `type O0 = {…}`, `type O = O0`                                                                                                                     | C -. E -. No `@interpolate`. A stray `struct O0 { interpolate: u32, }`                                                                                                                                                                                                                                                           |
| L4  | `interface O { interpolate: "flat" }`; `class O { interpolate: "flat"; }`                                                                                  | C -. E -. No `@interpolate`. A stray `struct O`                                                                                                                                                                                                                                                                                  |
| L5  | imported: an alias, an interface, and an alias of an unexported alias `H`                                                                                  | C -. E -. No `@interpolate`. A stray struct: `O` for the alias and the interface, `H` for the last                                                                                                                                                                                                                               |
| L6  | a generic alias `type Opt<T> = { interpolate: T }`, `Opt<"flat">`                                                                                          | one `TS8010` in each place: `"Opt" is a generic type alias; a generic struct is written as a class, class Opt<T> { interpolate: T } (surface §32).`                                                                                                                                                                              |
| L7  | an alias with an unknown key `type O = { interpolate: "flat", color: 1 }`                                                                                  | one `TS8002` in each place: `Unsupported type syntax "1".` No module                                                                                                                                                                                                                                                             |
| L8  | the unknown key written in place: `{ interpolate: "flat", color: 1 }`                                                                                      | C -. E -. `@interpolate(flat)`. The key `color` is dropped with no word                                                                                                                                                                                                                                                          |
| L9  | the alias also used as a value type                                                                                                                        | as L2                                                                                                                                                                                                                                                                                                                            |
| L10 | an alias with two options, `{ interpolate: "flat", invariant: false }`; and `A & { invariant: false }`                                                     | one `TS8002`: `Unsupported type syntax "false".` No module. The cause is the same struct reading (`false` is not a struct field type)                                                                                                                                                                                            |
| L11 | an optional member, `type O = { interpolate?: "flat" }`                                                                                                    | C -. E -. No `@interpolate`. Two stray structs: `O` and `_opt_u32_`. In place, `{ interpolate?: "flat" }` is read as `"flat"` (Amendment A2, row `{ invariant?: true }`)                                                                                                                                                         |
| L12 | an alias of `{}`: `type O = {}`; in place: `{}`                                                                                                            | the alias: `TS8010`: `Struct "O" has no fields. WGSL requires a struct to declare at least one member, so an empty one cannot be emitted.` In place: C -. E -                                                                                                                                                                    |
| L13 | an intersection that gives one option two values: `A & B`, `type A = { interpolate: "flat" }`, `type B = { interpolate: "linear" }`; and the same in place | C -. E -. No `@interpolate`. The alias form holds stray structs `A` and `B`. The inline form holds none. The option is dropped in both                                                                                                                                                                                           |
| L14 | an alias of a union of object types, `{ interpolate: "flat" } \| { interpolate: "linear" }`                                                                | C -. E -. No `@interpolate`. No struct                                                                                                                                                                                                                                                                                           |
| L15 | `Readonly<O>` and `Partial<O>`, `Readonly<{ … }>`                                                                                                          | C -. No `@interpolate`, and a stray `struct O` for the alias forms. E `typescript 2304`: `Cannot find name 'Readonly'.` (the ambient library has no utility types). The halves differ; at a value place both halves give `TS8002` `Unknown type \"Readonly\". Declare it in this file, or import it from another shader module.` |
| L16 | `typeof o` with `const o = { interpolate: "flat" } as const`                                                                                               | `TS8022` in both halves: `Object literal { interpolate } does not match a known struct.` No module                                                                                                                                                                                                                               |

Table 3. Pair, `blend_src`, and a name that is also a struct.

| Row | How it is written                                                                                                                                                         | Main: C, E, emit                                                                                                                                                                                                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | in place, `{ blend_src: 0 }` and `{ blend_src: 1 }`                                                                                                                       | C -. E -. `enable dual_source_blending;`, `@blend_src(0)`, `@blend_src(1)`                                                                                                                                                                                 |
| P2  | `type O = { blend_src: 0 }` and in place `{ blend_src: 1 }`; the same as an `interface`; an alias intersection `A & B` (`{ interpolate: "flat" }` and `{ blend_src: 0 }`) | `TS8002` `Unsupported type syntax "0".` and `TS8010` `Struct "P" declares { blend_src: 1 } and not { blend_src: 0 }; a dual-source blend mixes two colours, so both sit at the same location<…>.` in both halves. No module. The author wrote both sources |
| P3  | the same intersection in place, `{ interpolate: "flat" } & { blend_src: 0 }`                                                                                              | the two diagnostics of P2 in the other order                                                                                                                                                                                                               |
| V1  | a struct that is named like options and stands where a value type stands: `type Q = { interpolate: f32 }`, `fs(q: Q)`                                                     | `TS8010`: `"Q.interpolate" has no location and the vertex results give "interpolate" none: write location<n, T> on it.` It is a struct there, and stays one                                                                                                |
| V2  | `builtin<"frag_depth", O>` with `type O = { interpolate: "flat" }`                                                                                                        | `TS8003`: `Builtin "frag_depth" is "f32"; this declares it "O".` and `TS8003`: `Function "fs" return type mismatch: declared O, got f32.` The name is read as the written type                                                                             |

Table 4. The texts of rows N2 to N4 (each place, in order). `fpar-pos` adds the parameter case.

| Place      | Diagnostics, in order                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vres`     | 1. `TS8003`: `"O.invariant" is at a location and is "true"; a value passed between stages is a numeric scalar or a numeric vector. Send its components as separate locations.` 2. `TS8002`: `Unsupported type syntax "true".` 3. `TS8020`: `"vs" is a vertex entry, so what it returns has to carry the position: give "O" a field typed builtin<"position">.` 4. `TS8003`: `Function "vs" return type mismatch: declared O, got vec4.` |
| `spos`     | 1. `TS8002`: `Unsupported type syntax "true".` 2. `TS8003`: `Builtin "position" is "vec4"; this declares it "O".`                                                                                                                                                                                                                                                                                                                       |
| `fpar-pos` | 1. `TS8003`: the first text of `vres`. 2. `TS8002`: `Unsupported type syntax "true".` 3. `TS8003`: `Builtin "position" is "vec4"; this declares it "O".` 4. `TS8003`: `Function "fs" return type mismatch: declared vec4, got O.`                                                                                                                                                                                                       |

Table 5. Tint, measured 2026-12-04 (Rule 12.6, Rule 13.3). The modules are the emit of the compiler.

| Row | WGSL                                                                              | Tint     |
| --- | --------------------------------------------------------------------------------- | -------- |
| S1  | the stray struct of L2 with the fragment result that has no `@interpolate`        | accepted |
| S2  | `@location(0) @interpolate(flat) vec4<f32>` as a fragment result (the emit of L1) | accepted |
| S3  | `@invariant @builtin(position) vec4<f32>` as a vertex result (the emit of N1)     | accepted |

Findings:

- F1. The three position places refuse the named form with sentences that name the wrong problem (`"O.invariant" is at a location`, `Builtin "position" is "vec4"; this declares it "O"`). The author wrote a valid option.
- F2. The location places accept the named form, drop the option and emit a struct (rows L2 to L5, L9, L11, L13). No half says anything.
- F3. The same cause gives two behaviours: a refusal in the position places and a silent drop in the location places. The cause has two parts. The options argument of `location` is never resolved. The second argument of `builtin` is the options only when it is an object type literal. Both are in `attributeArgumentsOf` of `src/compiler/ts/attribute-types.ts`.
- F4. A named type that stands where options stand is collected as a struct, because the struct table reaches every type name of the file (L2 to L5).
- F5. An intersection, an alias of a union of objects and a conflicting intersection are dropped in place as well (rows L13, L14). This is outside the named form but inside the same silent-drop class.
- F6. An unknown key is dropped with no word in place (N7, L8). A named type that holds one is refused with the wrong sentence (N6, L7).
- F7. The ambient library of the editor takes the named form (no `typescript` line in rows L2 to L5), so TypeScript resolves the alias. The two halves differ only on `Readonly` and `Partial` (L15), which the ambient library does not declare.
- F8. The Tint result is not the problem. Tint accepts the stray struct and the module without the attribute (S1). The fault is the meaning that the author wrote and the compiler dropped (OD-9).
- F9. Nothing in the three downstream directories searched, in the site workspace, or in the compiler's `examples/` writes a named options type (see "What it owes downstream").

### The text that each refusal rests on

- Rule 6.6 says that the other attributes of an input or output are "an object type of options". The word "object type" does not say that it must be written in place. TypeScript takes a named type there (F7).
- Rule 6.9 names four spellings of a struct, among them "an object type literal written where a type stands". Rule 6.6 and Rule 6.9 do not say which one holds at an options place. The compiler already reads an object literal in place as options (L1). So the practice holds that Rule 6.6 is the more specific rule (inference).

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- OD-3: the language stays small. The proposal adds no name and no code. It removes a refusal and a silent drop.
- OD-9: a form is refused for two reasons only. The first reason is "the compiler does not implement it yet", and the diagnostic says so. This is the reason of the forms that are not supported yet (class with a method, utility types, a mapped type).
- OD-12: a form TypeScript accepts is not refused for the compiler's convenience. A named options type is such a form. The refusal of a form that is not supported yet goes on `docs/gap-register.md` as open work.
- OD-1: a TypeScript tool's acceptance is not a criterion. The named type is read because its meaning is clear, not because the editor takes it.
- OD-13: a form with one meaning is read. A form with none or several is refused with its reason. Nothing is dropped with no word. This is the basis of the unknown key (K), the union of option types (U) and the conflicting intersection (C1).
- OD-14: the owner's answers to the questions of a proposal cover the merge once the reviews and the checks pass (change 4). The texts of the diagnostics are the agent's choice, and a test pins each one (change 3).
- OD-4: the example above and the questions show the owner what changes.
- OD-6: nothing is released, so no warning release is owed for a refusal of a form that was dropped (inference).

The owner's word of 2026-12-04 (fact, relayed). The orchestrating session read the owner's word "승인" as option 1 of question Q5 of Amendment A2 of proposal 0167 (A2.1, A2.9 item 4):

- Option 1, recommended by the orchestrating session: a whole-option alias is read too, as a new proposal of its own (it reaches Rule 6.9). The stray struct line is opened as a bug issue before that. The issue is #2015.
- Option 2: not done, gap register only.
- The owner's word: "승인", once, for the four questions Q2 to Q5.
- Reading of the orchestrating session (inference, not the owner's words): option 1.
- The task of the orchestrating session names the form `Position<vec4f, Opt>` as an example. That spelling is not in the surface. The surface has `builtin<"position", O>` and `location<n, T, O>`. This proposal uses those, which the orchestrating session called "the equivalent forms the surface has".

The owner's word of 2026-12-05 (fact, relayed). The orchestrating session showed the owner one list. It held the questions of Amendment A3 of proposal 0167 (Q-A to Q-D) and of this proposal (Q1 to Q7), each with its recommendation. Question Q2 of this proposal had no recommendation. The owner answered "승인", once.

- Options as shown: the text of questions Q1 to Q7 below, with the recommendation that each one carries. The list of the orchestrating session may differ in layout. This record keeps the question texts.
- Reading of the orchestrating session (inference, not the owner's words): the word is the recommended option of each question that had one. This gives Q1 yes, Q3 option 1, Q4 as recommended, Q5 class option 1 and the union refused with text U, Q6 yes and Q7 yes.
- Question Q2 was not read as answered by the word. The orchestrating session decided it afterwards under OD-13 (below).
- Consequence of Q3 option 1: text G is not needed and is removed. §32 is not touched.
- This record does not say, by the word alone, that the owner approved the merge. The next records give the basis.

Decision of 2026-12-05 on the rules of decision (fact, relayed). The owner asked why the answers needed the owner's opinion. The orchestrating session proposed five changes to the rules, and the owner answered "네". Two bear on this proposal:

- OD-13 (change 1): a form whose meaning is one is read. A form with no meaning, or with more than one, is refused with a sentence that says why. No form is dropped with no word.
- OD-14 (change 4): when the owner answers the questions of a proposal, the answer covers the merge once the reviews and the checks pass. No separate "merge" is asked.
- Both entries are on `origin/main` in `docs/owner-decisions.md`.

Question Q2 (decided by the orchestrating session under OD-13, not an owner's word): an unknown key is refused with text K, in a named type and in place. The orchestrating session reports it to the owner after the merge.

Decisions of the orchestrating session under OD-13 (not the owner's word; reported to the owner after the merge):

- V2 and "What changes" item 4: a name in `builtin<N, X>` that resolves to an object type is options on every builtin. The per-option rules decide which options a place takes, as for the same options in place. Measured in place at `origin/main` `7b702ad2f` (2026-12-05): `interpolate` on `frag_depth` or on `position` gives no diagnostic and no `@interpolate`. That drop is the class of issue #2022, and it is not this proposal's.
- N8: an intersection that gives one option the same value twice has one meaning. It is read. Text C1 is for two different values only.
- L11: an optional member (`interpolate?: "flat"`) is read as the member's literal. Amendment A2 states this for `{ invariant?: true }` (read as `true`), and in place `{ interpolate?: "flat" }` gives `@interpolate(flat)` (measured 2026-12-05).
- L12: `type O = {}` is no option. It is read as no options, as `{}` in place is read (measured 2026-12-05: no diagnostic, no attribute).
- L10 and P3: the same result as the same options in place.
- Generic alias (Q3): a constraint is read, and TypeScript checks it. A default applies when the argument is omitted. Another refusal is TypeScript's.
- `Readonly<O>` and `Partial<O>`: refused with text X as not supported yet, with a gap-register row (OD-9, first reason; OD-12).

What the owner has not seen as a question: the words of the texts X, U, K and C1, which OD-14 (change 3) leaves to the agent, and the Q2 decision. The merge report shows them.

## Why the compiler cannot do it

Not applicable as a need: the proposal adds no author-facing name, no code and no new form of the language. The proposal adds two rule sentences, so this section answers the template's question anyway.

- What the author must write: the options of a value, and nothing else. The author already writes them in place today.
- What the compiler cannot decide: nothing here. A named type that stands where options stand is options, and the position of the type tells the compiler so. The compiler can read it, and the reading is compiler work.
- Why a proposal anyway: Rules 6.6 and 6.9 say today that options are "an object type of options" and that a type over an object literal is a struct. The two sentences settle which rule holds at an options place, and the rows of surface §53 change (criteria `rules` and `visible` of `changes/README.md`).
- The stray struct is compiler work and needs no proposal (see "The part that is a plain bug").

## What it touches

- Rule 6.6 (`rules`): two sentences (below) and one "Enforced by" bullet.
- Rule 6.9 (`rules`): one sentence (below).
- Surface §53 (`surface`): one sentence and the rows of the refusals of the new texts X, U, K and C1.
- `docs/gap-register.md`, `src/testing/gap-register-probes.ts` and `scripts/gap-register-baseline.json`: one probe and one row for each form that is not supported yet (A2.7 gives the ratchet).
- `docs/language-service-api.md`: one clause in the row of `TS8028`, if the new texts use it.
- `CHANGELOG.md`: one entry. `reqs/`: `bun run reqs:sync`, `python scripts/doorstop-check.py -C` and a person's review.
- `codes`, `exports`, `exports-removed`, `examples`, `names`: none. `downstream`: empty (see the end of this document).

### The proposed text of the rules (proposal)

Rule 6.6. One sentence follows the sentence that ends "(change 0111, D7; change 0135, D2.3).":

> The options may be written in place or as a named type that stands where the options stand: a `type` of an object type, an `interface`, a `class` whose members are all option fields, a generic alias with its type arguments, an intersection of such types, or an alias of one, declared in the program or imported. `type Pos = { invariant: true }` gives `builtin<"position", Pos>` the options `{ invariant: true }`, and `interface Flat { interpolate: "flat" }` gives `location<0, vec4, Flat>` the options `{ interpolate: "flat" }`. In the second argument of `builtin<…>`, a name that resolves to an object type is the options on every builtin, and any other name is the written type of the migration form. Four forms are refused (`TS8028`), each with a sentence that says why. They are a member that is not an option name, a union of option types, an intersection that gives one option two different values, and a form that is not supported yet.

Rule 6.9. One sentence follows the first sentence of the rule:

> A type that stands where options stand (Rule 6.6) is not a struct, whatever its spelling, and the compiler emits no struct for it.

"Enforced by" of Rule 6.6 gains one bullet:

> - `src/compiler/ts/lower/function-signature/option-object-named-type.test.ts`, which holds each named form to the emit of the same options written in place, in both halves, in a vertex position result, a struct field position, a fragment position parameter, a location result, a location field and a location parameter, and holds the module to no struct for the named type (change 0171).

The test file carries a `Verifies: Rule 6.6` tag for `bun run reqs:sync`.

Surface §53, the paragraph that begins "**`interpolate`, `invariant` and `blend_src` are attributes an author writes.**". One sentence is added after the sentences that Amendments A2 and A3 of proposal 0167 add:

> The options may be a named type: an alias, an interface, a class of option fields, a generic alias or an intersection. `type Pos = { invariant: true }`, `builtin<"position", Pos>` is `builtin<"position", { invariant: true }>`. A member that is not an option name, a union of option types, an intersection that gives one option two values, and a form that is not supported yet are refused with `TS8028`. Each sentence is in the rows of "What is refused" (texts X, U, K and C1).

### The proposed texts (proposal)

What changes in the existing refusals: at an options place only, a generic alias such as `Opt<true>` is read (question Q3, option 1). So the `TS8010` sentence of rows N5 and L6 ends there. The `TS8002` and `TS8003` cascades of rows N2 to N6 and L7 end. No other existing text changes. Text K (question Q2, decided under OD-13) adds a refusal of an unknown key in place as well. After this proposal, rows N7 and L8 give one `TS8028`, text K, in each half, and no module. Rows N6 and L7 give text K instead of the wrong sentence. The new texts are the sentences of rows X, U, K and C1. Text G was drafted for option 2 of question Q3. The owner's answer made it unused, and it is removed. `<written>` is the text that the author wrote. It comes from the author's source through `written(start, end)` inside `withLinkedOrigin` (`src/compiler/ts/written-context.ts`). The reason is that the linker renames an imported name on a clash. The code is `TS8028` (`ATTRIBUTE_NAME`), which `interpolate` uses for a value that the language does not read. No code is added, removed or renumbered: `scripts/changes.ts` computes `codes` from the diff of the two code registries, so `codes: []` stays. The owner sees the move here. Rule 12.5 makes each text part of the contract.

- X, a type where options stand that is not supported yet. The forms are a `typeof` query, a conditional type, an indexed access, a mapped type, a utility type (`Readonly<O>`, `Partial<O>`), and a class with a method or a constructor:

  `"<written>" stands where options stand, which is not supported yet. Write the options in place, or as a type alias or an interface of option names: { interpolate: "flat" }.`

- U, a union of object types where options stand (it is more than one set of options; question Q5):

  `"<written>" is a union of option types, which is more than one set of options. A union does not say which set the program means. Write one set of options.`

- K, a member that is not an option name, in a named type and in place (question Q2):

  `"<written>" stands where options stand, and "<key>" is not an option. The options are interpolate, invariant and blend_src. Remove "<key>".`

- C1, an intersection that gives one option two different values. The same value twice is one meaning and is read (row N8):

  `"<written>" gives <key> two values, <first> and <second>, so no value is both. Write the option once.`

Table 6. After this proposal, for every measured row (proposal, not run). C is `compile()`, E is the language service. The two halves give the same result unless a cell says so. "As N1" means: no diagnostic, and the module of row N1 with no struct for the named type. "As L1" is the same for row L1.

| Row | After this proposal                                                                                                                                                                                                                                                                                     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| N1  | Unchanged.                                                                                                                                                                                                                                                                                              |
| N2  | As N1, in the three places. The four diagnostics of Table 4 end.                                                                                                                                                                                                                                        |
| N3  | As N1: the chain and the `interface`.                                                                                                                                                                                                                                                                   |
| N4  | As N1: the imported alias.                                                                                                                                                                                                                                                                              |
| N5  | As N1: the reader substitutes `true` for `T`. The `TS8010` sentence ends at an options place.                                                                                                                                                                                                           |
| N6  | One `TS8028`, text K, at the written name `O`, naming `color`. No module. The cascade of N2 and the `TS8002` for `color` end.                                                                                                                                                                           |
| N7  | One `TS8028`, text K, naming `color`. No module.                                                                                                                                                                                                                                                        |
| N8  | One meaning: read as N1, for the intersection in place and for `A & B`. The `TS8002` sentence about layouts ends at an options place. Text C1 is for two different values only.                                                                                                                         |
| N9  | As N1. The alias is options at the options place and a struct where it is also used as a value type.                                                                                                                                                                                                    |
| N10 | Unchanged: `u32` is not an object type, so it stays the written type of the migration form.                                                                                                                                                                                                             |
| L1  | Unchanged.                                                                                                                                                                                                                                                                                              |
| L2  | As L1, in the three places. No `struct ObjI`. The GLSL text is the text of L1.                                                                                                                                                                                                                          |
| L3  | As L1: the chain. No stray struct.                                                                                                                                                                                                                                                                      |
| L4  | As L1 for the `interface`, and for the `class` whose members are all option fields. A `class` with a method or a constructor: one `TS8028`, text X.                                                                                                                                                     |
| L5  | As L1: the imported alias, interface and chain. No stray struct.                                                                                                                                                                                                                                        |
| L6  | As L1: the reader substitutes `"flat"` for `T`.                                                                                                                                                                                                                                                         |
| L7  | One `TS8028`, text K, naming `color`. No module.                                                                                                                                                                                                                                                        |
| L8  | One `TS8028`, text K, naming `color`. No module.                                                                                                                                                                                                                                                        |
| L9  | As L1 at the options place. The alias is also a struct where it is used as a value type.                                                                                                                                                                                                                |
| L10 | The same result as the same options written in place, `{ interpolate: "flat", invariant: false }`, under the rules of Amendments A1 and A2 of proposal 0167. The `TS8002` for `false` ends.                                                                                                             |
| L11 | Read as the member's literal: as L1, `@interpolate(flat)`. No `_opt_u32_` struct. This follows Amendment A2 for `{ invariant?: true }` and the result in place.                                                                                                                                         |
| L12 | `type O = {}` is no option: no diagnostic, no attribute, no struct, as `{}` in place. The `TS8010` for an empty struct ends at an options place.                                                                                                                                                        |
| L13 | Two different values (`"flat"` and `"linear"`): one `TS8028`, text C1, in place and in `A & B`. No module. Today the option is dropped.                                                                                                                                                                 |
| L14 | One `TS8028`, text U. No module.                                                                                                                                                                                                                                                                        |
| L15 | `Readonly<O>`, `Partial<O>` and `Readonly<{ … }>`: one `TS8028`, text X, in C. E gives the same sentence. Whether E also keeps `typescript 2304` is open (open item 3). No struct.                                                                                                                      |
| L16 | One `TS8028`, text X, for the `typeof` query. The `TS8022` sentence ends at an options place. No module.                                                                                                                                                                                                |
| P1  | Unchanged.                                                                                                                                                                                                                                                                                              |
| P2  | The alias `{ blend_src: 0 }` and the `interface`: the pair is read, and the module is the module of P1. The alias intersection: the pair is read, and the module is the module of P1 with `@interpolate(flat)` on field `a`. The `TS8002` and `TS8010` of Table 3 end.                                  |
| P3  | The same result as the alias intersection of P2, and the same as the options in place.                                                                                                                                                                                                                  |
| V1  | Unchanged: a struct where a value type stands.                                                                                                                                                                                                                                                          |
| V2  | The name is options on `frag_depth`. The result is the result of `builtin<"frag_depth", { interpolate: "flat" }>` in place. Measured in place on 2026-12-05: no diagnostic and no `@interpolate`. That drop is the class of issue #2022, and it is not this proposal's. The two `TS8003` sentences end. |

Order of two mistakes (Rule 12.4). A refused options type is reported first, once, at the written name. The values inside it are not read after that. After the author fixes it, the value readers of Amendments A2 and A3 of proposal 0167 report theirs.

### The mechanism (proposal)

Read from the code at `572d0807a`. `attributeArgumentsOf` of `src/compiler/ts/attribute-types.ts` is the one function that splits the arguments of an attribute type. It returns the options node as written. Its readers check `ts.isTypeLiteralNode(options)` or read the members of the node, so a name gives nothing. The readers are `typeDecoratorsOfType` (`attribute-types.ts`), `refuseBlendSource` and `isInvariantTrue` (`lower/return-location.ts`), `lower/function-signature/invariant-position.ts` and `bare-result-refusals.ts`, `builtin-type-form.ts` and the editor's `same-mistake-spans.ts`.

Proposal:

1. A function, here called `optionMembersOf` (a name for the proposal; the implementing pull request may choose another), in a file of its own in `src/compiler/ts/`. It takes the options node and the source file, and returns the members, each a property signature of an option name. It resolves a type literal, an `interface`, an alias, an alias of an alias, a generic alias (it substitutes the type arguments into the alias; `aliasTargetsOf` in `src/compiler/ts/type-map.ts` skips a generic alias today), an intersection (the members of each side, in order), and an imported name. The linker joins an imported name into the source text, so the table of the file holds it. This was measured for rows L5 and N4 as a stray struct. A reader was not run.
2. `attributeArgumentsOf` takes a source file and resolves the second argument of `builtin<…>`: a name that resolves to an object type is the options, on every builtin. A name that resolves to anything else stays the written type (row N10).
3. Every reader of item 1's list reads the members through `optionMembersOf`. The A2 and A3 value readers then read each member.
4. `reachableCandidates` of `src/compiler/ts/structs/inheritance.ts` does not visit the options argument of an attribute type. A type that is reached only there is not collected as a struct. A type that is also used as a value type stays a struct through that use (rows V1, N9, L9).
5. Both halves read one function, so Rule 12.7 holds by construction. The ambient types do not change.

Not decided here: where `optionMembersOf` lives for the editor's `same-mistake-spans.ts`. The editor imports from the compiler today (A2.6).

### Tests owed, in both halves

1. `bothTake` for each named form (alias, chain, interface, class of option fields, imported alias, intersection) in the six places. The emit equals, byte for byte, the emit of the same options in place. The WGSL holds no `struct` of that name.
2. `bothTake` for `blend_src` in a pair (row P2), with the emit equal to row P1.
3. `bothTake` for a generic alias where options stand (`Opt<true>`, `Opt<"flat">`) in a location place and in a position place. The emit equals the emit of the options in place. `bothRefuse` with the full text for X, U, C1 and K, each in a location place and in a position place.
4. `bothTake` that a struct named like options and used as a value type stays a struct (rows V1 and N9). The same test holds `builtin<"vertex_index", U>` with `type U = u32` as the migration form (row N10). A second case holds `builtin<"frag_depth", O>` with an object type `O`: the result equals the options in place (row V2).
5. A test that the options argument of an attribute type is not read as a struct in `reachableCandidates`.
6. The rows of the gap register for each form that is not supported yet (`src/gap-register-ratchet.test.ts`).
7. Tint, once, with its valid neighbours (Rule 13.3). The named forms emit the same module as the forms in place. One run of the in-place modules (Table 5, rows S2 and S3) covers both.
8. `bothRefuse` with the full text X for `Readonly<O>` and `Partial<O>` at an options place, and a check of the editor lines (open item 3).
9. `bothTake` for a generic alias with a constraint and with a default (`type Opt<T extends boolean = true> = { invariant: T }`, `Opt<true>` and `Opt`). `bothRefuse` with text X for a class with a method.
10. `bothTake` for an intersection that gives one option the same value twice (row N8), an optional member (row L11) and `type O = {}` (row L12). `bothRefuse` in place and in a named type: text C1 for two different values, text U for a union, text K for an unknown key.

Notes for the implementation: `src/compiler/ts/attribute-types.ts` has 175 lines. `src/compiler/ts/builtin-check.ts` has 498 lines and stands in `scripts/file-size-baseline.json`: it must not grow. `src/compiler/ts/type-map.ts` has 1271 lines and stands in the same baseline: it must not grow. The generic alias reading touches it, so one responsibility moves out of it first (`CLAUDE.md`, File size). No comment line in `src/`, except a `Why:` comment. `scripts/comment-baseline.json` must not rise. `src/both-halves-policy.test.ts` applies to the new test file.

Bundles. `scripts/bundle-boundary.ts` refuses the front end in the bundles that it measures. The reader lives in `src/compiler/ts/`, so no budget of `scripts/bundle-budget.json` can grow from it (inference). Not run: `bun scripts/bundle-boundary.ts`.

### Draft impact estimate

Known impact (from the code read): one new reader file and five to seven edited files in `src/compiler/ts/`. One file of the editor changes, and one test file is new. The text changes are two rule sentences, one surface sentence, the rows of the new texts and the gap-register rows. Compatibility: a program that wrote a named options type compiled and dropped the option, or was refused with a wrong sentence. After the change it compiles with the option. A program that wrote an unknown key in a named type was refused with the wrong sentence (rows N6, L7). A program that wrote an unknown key in place, `{ interpolate: "flat", color: 1 }`, compiles today and is refused after (text K). The downstream search of 2026-12-05 found no options object with a key that is not an option name (see the end of this document). Dependencies: the value readers of Amendments A2 and A3 of proposal 0167, which are drafted and not written. This proposal can be implemented first with its own object reader. That reader reads a value as the code reads it today, as a literal, until the amendments land. Tools: none beyond the repository's gates. Unknown, not zero: the time of the work, and the size of the reader for an imported name.

### Independent review record

- **Review 1 (relayed by the orchestrating session; this revision did not read the review text).** A reviewer that did not write this proposal reviewed the text at `3d158b513`. The findings were applied in `7c7552829`. The findings that the orchestrating session passed on were:
  - Must fix: the sentence "No text of an existing refusal changes" was false. The text now says what changes, and the code move is stated.
  - Should fix: the recommendations of Q3 and Q5 rest on the meaning of the form, not on the size of the reader. The words "decided" and "two principles" were corrected. The section "Why the compiler cannot do it" was written. `Readonly` and `Partial` were brought inside the proposal. The notes were corrected, and long sentences were shortened.
- **Review 2 (relayed by the orchestrating session; this revision did not read the review text).** A reviewer that did not write this proposal reviewed the text at `8732bf6f6`, against `origin/main` at `7b702ad2f`. It found no fatal defect. It re-measured 8 rows, unchanged. Its findings, as the orchestrating session passed them on:
  - Row V2 and Q1: a name that resolves to an object type is options on every builtin. Fixed (the decisions of the orchestrating session in "Owner's decisions").
  - Rows N8, L10, L11, L12 and P3, the generic alias with a constraint or a default, and `Readonly` and `Partial`: each needed a stated reading. Fixed, with tests 8 to 10.
  - Q5 and the list of entries: cite OD-13 and OD-14, and remove "The owner's answer here would be that decision". Fixed.
  - Rule 6.6 text: add the refusals U and C1, the class and the generic alias. Fixed. The class and the generic alias are also in "What changes" item 1, the §53 sentence and the tests.
  - No row lacked an After result: Table 6 gives one for each of N1 to N10, L1 to L16, P1 to P3, V1 and V2. Added.
  - Compatibility: an unknown key in place compiles today and is refused after. Added, with the downstream search.
  - The record: the "승인" is for the list as shown and was read by the orchestrating session; Q2 is not among the answers. Fixed.
  - Stale facts: pull request #2016 is merged (`c27561e0`), §32, the line counts of `builtin-check.ts` and `type-map.ts`, a duplicated sentence, and the review record. Fixed. Long sentences in touched text were shortened.

### Approval and plan record

This record follows the shape of proposal 0169. A part that does not exist yet says so.

- **Approval decision (fact, relayed).** On 2026-12-05 the orchestrating session showed the owner one list. It held questions Q1 to Q7 of this proposal with their recommendations, and Q2 with none. The owner answered "승인", once. The texts of the questions are kept in "Open questions for the owner". **Reading (the orchestrating session's, not the owner's words).** The word is the recommended option of each question that had one. Question Q2 was decided under OD-13, not by the word. Under OD-14, change 4, the answer covers the merge once the reviews and the checks pass.
- **Pull request evidence.** The pull request is the one of branch `claude/proposal-0171-named-options` (the earlier draft is #2017). The required checks of its ready head are not read here. Not run: reading them.
- **Approved proposal revision and scope.** The text of this file at the head of the commit that sets `status: accepted`. The scope is "What it touches": Rules 6.6 and 6.9, surface §53, the gap-register rows, the clause of `docs/language-service-api.md`, `CHANGELOG.md` and `reqs/`.
- **Finalized impact declarations.** The front matter (`rules` 6.6 and 6.9, `surface` 53, no export, code, example or name, empty `downstream`) and "What it touches". No bundle number rises (inference, "Bundles").
- **Assigned responsibilities.** None assigned for the implementing pull request. The orchestrating session merges this pull request and reports it.
- **Agreed milestones.** None agreed. No date or schedule exists.
- **Required validation.** The "Configuration and validation record" and "Tests owed" list it.
- **Resource estimates.** None established. The cost of the work is unknown.
- **Deviation.** None open. The Q2 decision and the decisions of the orchestrating session in "Owner's decisions" were made under OD-13 and are reported to the owner after the merge.
- **Does not yet apply.** Implementation commits and results.

### Configuration and validation record

**Delivered configuration (2026-12-07).** The compiler repository's work of this proposal is complete on `main` at `427ac60f`, the merge of pull request #2062 (head `74e8be91`), dated 2026-12-07T09:44:06Z. Pull request #2062 closes issue #2015. Pull request #2064 (head `dc75bd5b`, merge `c0f2e472`, 2026-12-07T10:20:49Z) is a bug fix under the same rule and closes issue #2060. No author-facing name and no diagnostic code is added.

- New module `src/compiler/ts/options-object/`: one reader of an options object written as a named type. It reads an alias, an interface, an intersection, a class of option fields and a generic alias with a constraint or a default. It reuses the existing value readers. A list of utility types (`utility-types.ts`) and one walker serve every place.
- The reader serves every Rule 6.6 place: `builtin<N, O>` and `location<n, T, O>` on a result, a struct field and a parameter.
- A type used only as options emits no `struct` (issue #2015). A class chain that holds only options emits no struct. A base class stays a struct when something uses it as a value.
- The editor drops the duplicate TypeScript lines (`typescript 2304` and `2559`) through the same-mistake tables.
- Rule 6.6 and Rule 6.9 have their sentences. Surface §53, the gap register (G-57 to G-61), `src/AGENTS.md`, `CHANGELOG.md` and `reqs/` follow. Rule 6.6 now says that five forms are refused (`TS8028`), each with a sentence that says why.
- The example of the body of #2062 (issue #2015): `type ObjI = { interpolate: "flat" }; function fs(): location<0, vec4, ObjI>`. Before, the WGSL held `struct ObjI { interpolate: u32, }` and the output had no `@interpolate`. After, the WGSL is `@fragment fn fs() -> @location(0) @interpolate(flat) vec4<f32>`, no struct is emitted, and both halves take the program.

**The refusals as delivered.** X (not supported yet), U (a union), K (a key that is not an option name) and C1 (two different values) are as the proposal gives them. The body of #2062 gives K for `location<0, vec4, { interpolate: "flat", color: 1 }>`: `"..." stands where options stand, and "color" is not an option. The options are interpolate, invariant and blend_src. Remove "color".` One text is new, text N (`TS8028`), for a type that is no object type where options stand (`location<0, vec4, true>`, `string`, `3`, `any`, `never`, an array, a tuple, an enum, a vector):

`"<written>" stands where options stand, and it is not an object type. Write the options as an object type: { interpolate: "flat" }.`

The orchestrating session chose the words of text N under OD-14, change 3. The text stands in `src/compiler/ts/options-object/refuse.ts` and in `docs/use-typeshade-surface.md` §53. Before, `location<0, vec4, true>` was dropped without a word on `main`.

**An `extends` chain is read.** An `interface` or a `class` that `extends` another type gives the options of the whole chain (`gather.ts` reads the `extends` clause). The proposal does not list the form. The form has one meaning (OD-13). Disposition: made part of the approved text by this note (deviation 3 below). The sentence of Rule 6.6 in `docs/language-design.md` does not name `extends`. The text of the rule was not changed by this record. The sentence of Rule 6.6 names `extends` since pull request #PRNUM, on the owner's word of 2026-12-07 ("추천대로").

**Deviations of #2062, each with its disposition.**

1. Row L16 (`typeof o`). The proposal says that `TS8022` ends at an options place. Measured: `TS8022` comes from the `as const` declaration and appears without `typeof`. The result is `TS8022` and one `TS8028` of text X. Disposition: open.
2. A non-object at an options place (`location<0, vec4, true>`) gets text X in the first head. The proposal does not list it. Disposition: closed, made part of the approved text by this note. The delivered refusal is text N, and Rule 6.6 counts it as the fourth of five refused forms.
3. `extends` of an interface or a class is read. The proposal does not list it. Disposition: made part of the approved text by this note (OD-13: one meaning, so read). The sentence of Rule 6.6 names `extends` since pull request #PRNUM, on the owner's word of 2026-12-07 ("추천대로").
4. `Required`, `Pick`, `Omit`, `Record` and a class with a method, a constructor, a static member or an accessor get text X. Disposition: closed. Text X is the declared answer for a form that is not supported yet.
5. A generic alias whose constraint is violated: the compiler reads the form and the editor reports `typescript 2344`. This is TypeScript's refusal, as the proposal says. Disposition: closed.
6. In a position place the editor keeps TypeScript lines for C1 (`typescript 2322`, `never`) and for V2 (`typescript 2322` and `2741`), because the ambient `builtin<N, T>` reads the object as `T`. The proposal leaves the ambient library unchanged. Disposition: open.
7. Open item 7 of this proposal says a generic alias as an option value, `{ invariant: G<true> }`, is refused with `TS8010`. The delivered refusal is the `TS8028` sentence of Amendment A2 of proposal 0167, the same as deviation 10 of #2018 (see the closing note of A2 in `changes/0167-bare-result-attribute-refused.md`). Disposition: closed, made part of the approved text by this note. The quote of `"T"` at the member inside the alias declaration (G-61) stays open (item 4 of "Found and left").

**Changes found by the independent review of `d6c98f09f`, fixed in `75021dc85` and `b6aad061c`** (about 85 probe programs, both halves, head against `main`; nothing blocked the merge, no ordinary struct, interface, class or alias is taken as options):

- A form at an options place that was dropped without a word is refused with text X: `NonNullable<O>`, `Map<…>`, `Exclude<…>`, `ReturnType<typeof f>`.
- A method, or a `private`, `protected` or `static` member named like an option, gets text X and not K.
- The unused export `blendValueRefused` is removed.
- A qualified name in `builtin<N, T>` (`builtin<"position", N.In>`) was read as options. It is the value type again, and gives the `TS8003` sentence of `main` (`src/compiler/ts/type-spelling.test.ts` caught it).

**Follow-up under Rule 6.6: pull request #2064 (issue #2060, closed).** Issue #2060 named three forms of an option member that were dropped with no word. #2062 already refused a method (`{ interpolate(): "flat" }`) and a computed key (`{ ["interpolate"]: "flat" }`) with text X, and two members of different values with text C1, with no test that pinned them. #2064 refuses the same option written twice in one declaration with the same value. Before, `compile()` read the first member and the editor gave `typescript 2300` only, so the halves disagreed (Rule 12.7). The text is `"{ interpolate: "flat", interpolate: "flat" }" gives interpolate twice, and one option has one member. Write the option once.` An intersection that reaches one member node twice (`A & A`, `A & B` with `interface B extends A {}`) stays accepted. `option-member-forms.test.ts` reads both halves in the six places. The body reports that the editor keeps `typescript 2300` (twice), `2687` and `2717` for the new text, and that a span rule in `same-mistake-spans.ts` for a type element would fold them. Disposition: open (item 3 of "Found and left"). The Rule 6.6 enforcement lines name the new test.

**Found and left, open, with issue numbers.**

1. Issue #2061 (open, from #2056): `blend_src: N.Z` gives two diagnostics. An intersection or a generic alias as an option value gets a text that does not say why. This touches the same option values as this proposal.
2. Issue #2066 (open, from the reviews of pull request #2065): an option on a bare `builtin<…>` result other than `position` is dropped with no diagnostic, and the three-argument form reads as several diagnostics in the editor. The ambient `builtin` second-parameter type is the cause of the editor part (deviation 6). `option-object-places.test.ts` (V2) pins `interpolate` on `frag_depth` as accepted, so its fix changes that test.
3. The editor keeps TypeScript's own lines beside the new `TS8028` of #2064 (above). No issue number is recorded.
4. An option member with no type annotation on `invariant` or `blend_src` is still dropped. A position-place object with only unknown keys gives `typescript 2741` in the editor, and no test covers it. A method at an option place says "not supported yet", though a method has no single meaning as an option value. A computed key with a string literal has one meaning in TypeScript and could be read as the same member (OD-12). #2064 leaves both for a later decision. No issue number is recorded for these. Next action: the orchestrating session opens an issue.

**Checks reported in the bodies of #2062 and #2064** (2026-12-07; this session did not run them again).

Pull request #2062, head `74e8be91` merged with `main` at `d310e667e`:

- On `b6aad061c`: `bunx vitest run --project shared --maxWorkers=3 src/compiler src/language-service examples`: 635 files and 13264 tests passed, 1 failed (`examples/mnist-training.test.ts`, which the body reports as failing on `main` in the container). A sweep of 235 `*.shade.ts` files (WGSL, GLSL and diagnostics) against `main` at `d310e667e` gave identical output.
- On `e77f03d30`: `bun run lint` and `bun run format:check` clean. The policy tests passed except the three container-only files. `bun scripts/bundle-boundary.ts`: exit 0, no number changed.
- On the head: both `tsc` configurations clean. `src/compiler/ts/lower/function-signature`, `src/compiler/ts/structs`, `type-spelling.test.ts` and the policy tests of `CLAUDE.md`: 27 files, 693 passed. `bun scripts/bundle-boundary.ts` and `bun scripts/changes.ts`: exit 0. `bun run docs:refs`: 0 dead. `bun run docs:impact`: no must-fix item.
- `python scripts/doorstop-check.py -C`: 0 errors and 0 warnings, after the orchestrating session read the changes against this proposal and ran `doorstop review` and `doorstop clear` for `RULE-0606` and `RULE-0609` (the owner's approval of 2026-12-07).

Pull request #2064, head `dc75bd5b`:

- Both `tsc` configurations, `eslint` on `options-object/` and the new test, `prettier --check` and `scripts/semicolons.ts --check`: clean. The vitest run of `options-object`, `lower/function-signature` and five policy tests: 22 files and 667 tests passed. The mutant checks (48 tests) failed as expected for each removed check. `bun scripts/bundle-boundary.ts`: exit 0. `docs:impact`: no must-fix item. `docs:refs`: 0 dead.
- `bun run reqs:sync` ran. The body reports `RULE-0606` unreviewed and suspect links `SURF-003`, `SURF-007` and `SURF-053`. The commit `dc75bd5b` ("Review RULE-0606 after the Rule 6.6 enforcement lines changed") is the review, and the required check `traceability (Doorstop)` is success on it.

Required checks, read by this session from the check runs of GitHub on 2026-12-07: `typecheck + unit`, `traceability (Doorstop)`, `compile gate (Tint + WebGL2)` and `user journeys (packed tarball, WebGPU)` are success on `74e8be91` and on `dc75bd5b`.

**Not run (as the bodies report).** `bun run gate:compile` locally (Tint and ANGLE), the journeys locally, and a Tint run of the named forms with their valid neighbours (test 7 of "Tests owed", Rule 13.3). The `compile gate (Tint + WebGL2)` check compiles the examples and does not measure the named forms. Test 7 is therefore open. Hover and completion of the editor (open item 4 of this proposal), a reader test for an imported name with `readDocument` (open item 1) and a hardware device were not reported as run. Disposition: open.

**Document audit.** The bodies report `bun run docs:impact` (no must-fix item), `bun run docs:refs` (0 dead), `bun scripts/changes.ts` (pass) and `bun run reqs:sync` with the Doorstop check (see above). The functional validation and the document audit are separate records, as `changes/README.md` requires.

## Open questions for the owner

Each question has its action, reason, risk and whether it can be undone. The recommendation is first. Questions Q1, Q3 to Q7 had a recommendation. On 2026-12-05 the owner said "승인" to the list as shown, and the orchestrating session read the word as the recommended option of each (see "Owner's decisions"). Question Q2 had none, and the word is not an answer to it. The orchestrating session decided it under OD-13.

1. Q1. Is a name in the second argument of `builtin<…>` read as the options when it resolves to an object type? Recommended: yes. Read by the orchestrating session from the owner's "승인" of 2026-12-05 as: yes (see "Owner's decisions").
   - Action: apply item 4 of "What changes". A name that resolves to a non-object type stays the written type (row N10). A name that resolves to an object type is options on every builtin (row V2).
   - Reason (inference): no built-in value has a struct type, so an object type in that place can only be options. The migration form writes a scalar or vector name, never an object.
   - Risk: an author who writes an object type there by mistake gets a sentence of the options reader, not the `TS8003` of a wrong written type. The sentence is X, U, K or C1.
   - Can be undone: yes.
2. Q2. What happens to a key that is not an option name, in a named type and in place? The list of 2026-12-05 gave no recommendation. It said that two rules point different ways. The owner's "승인" is not an answer to Q2. Decided by the orchestrating session under OD-13. The key has no meaning on the GPU. It is refused with text K, in a named type and in place. This is not an owner's word. The orchestrating session reports it to the owner after the merge (OD-13, OD-14).
   - Rule A: OD-12 (`docs/owner-decisions.md`): a form TypeScript accepts is not refused for the compiler's convenience, and a refusal stands only on a rule or an owner decision. TypeScript accepts `{ invariant: true, color: 1 }` as the options (rows N7, L8). Example: `location<0, vec4, { interpolate: "flat", color: 1 }>` compiles, as it does today, and `color` is ignored.
   - Rule B: OD-9, second reason, with the owner's answer to Q2 of Amendment A2 (a value that the compiler drops with no word is refused, A2.1). The key `color` has no meaning on the GPU, and the compiler drops it. Example: the same source gets text K, `"{ interpolate: "flat", color: 1 }" stands where options stand, and "color" is not an option. …`, and the author who typed `invarient: true` learns of it.
   - Facts: today the inline form ignores the key (N7, L8), and the named form is refused with the wrong sentence (N6, L7).
   - Decision basis: OD-13 says that no form is dropped with no word, and that a refusal of a form TypeScript accepts, which has no meaning on the GPU, rests on OD-13 and not on the compiler's convenience (OD-12). Rule B is the reading that holds. Rule A is not used.
   - Risk: a program that wrote an unknown key in place compiled before and is refused now. Can be undone: before the implementation, yes.
3. Q3. A generic alias where options stand (`type Opt<T> = { invariant: T }`, `Opt<true>`). Recommended: option 1. Read by the orchestrating session from the owner's "승인" of 2026-12-05 as: option 1 (see "Owner's decisions").
   - Option 1: read it in this proposal. The reader substitutes the type arguments into the alias, and the result is the options `{ invariant: true }`. Reason: the form has one clear meaning, and OD-12 names its refusal a gap. Cost: the reader must follow type parameters, which `aliasTargetsOf` skips today, so the work touches `src/compiler/ts/type-map.ts` and the reader file. Rule for a type parameter: a constraint is read, and TypeScript checks it. A default applies when the argument is omitted. Any other refusal is TypeScript's, and it is not this proposal's concern. Can be undone: yes.
   - Option 2: refuse it with a sentence that says it is not supported yet (text G of an earlier draft), and add a row to the gap register as open work. Reason: OD-9, first reason. This defers the form. It does not decide that the form is wrong. Cost: OD-12's gap stays open.
   - The recommendation rests on what the meaning allows, not on the size of the reader. The meaning is clear, so no entry of the owner's decisions asks for a refusal.
4. Q4. An intersection of option types (`A & B`). Recommended: read it as the members of both sides, in order. One option that gets two different values is refused with text C1. One option that gets the same value twice has one meaning, and it is read. Read by the orchestrating session from the owner's "승인" of 2026-12-05 as: as recommended (see "Owner's decisions").
   - Reason: TypeScript accepts it and gives the author the keys of both types. No rule refuses it for the program's meaning (OD-12).
   - Risk: none found beyond the cost of the reader. Today the same intersection written in place is dropped with no word (L13), so the change closes a second silent drop.
   - Can be undone: yes.
5. Q5. A `class` and a union of object types where options stand. Read by the orchestrating session from the owner's "승인" of 2026-12-05 as: class option 1, and the union refused with text U (see "Owner's decisions").
   - Class. Recommended: option 1. Option 1: read a class whose members are all option fields, and refuse a class with a method or a constructor with text X. Reason: the instance type of such a class is a plain object type with one clear meaning (OD-12). Cost: the reader checks the members (Rule 6.9). Risk: none found beyond that cost. Can be undone: yes. Option 2: refuse every class with text X as not supported yet, with a gap-register row. Reason: OD-9, first reason. It defers the form and does not decide it.
   - Union of object types, `{ interpolate: "flat" } | { interpolate: "linear" }`. Recommended: refuse it with text U. Reason: a union is more than one set of options, and no compilation gives it one meaning. OD-13 names the union of option object types as an instance of a form with more than one meaning. Row L14 shows that it is dropped today. Risk: OD-12 holds that a form TypeScript accepts is refused only on a rule or an owner decision. OD-13 is that decision. Can be undone: yes.
6. Q6. Does each form that is not supported yet get a sentence that says so? Recommended: yes, texts X, U, C1 and K. Read by the orchestrating session from the owner's "승인" of 2026-12-05 as: yes (see "Owner's decisions").
   - Reason: OD-9 says that a form the compiler does not implement yet is refused "and the diagnostic says so". Rule 12.5 makes the text part of the contract. The last bullet of OD-12 bars keeping a refusal for the smallness of the language. OD-3 is about constructs that an author must learn. It does not set the number of diagnostic texts.
   - Example, `location<0, vec4, typeof Opt>`: text X, `"typeof Opt" stands where options stand, which is not supported yet. …`
   - Risk: more sentences to keep, and Rule 12.5 fixes each one. Can be undone: before the implementation, yes.
   - Option 2: reuse the existing `TS8010` sentence of rows N5 and L6. Cost: the sentence says that the author wrote a struct, which the author did not write. This option is a cost of keeping fewer texts. It is listed for completeness, and it is not recommended.
7. Q7. Does Rule 6.6 hold over Rule 6.9 at an options place? Recommended: yes, as the first sentence of Rule 6.9 above says. Read by the orchestrating session from the owner's "승인" of 2026-12-05 as: yes (see "Owner's decisions").
   - Reason (inference): the compiler already reads an object literal in place as options (L1), and Rule 6.6 names the options directly. Rule 6.9 says that "an object type literal written where a type stands" is a struct. An options argument is also a place where a type stands. Without the sentence, a reader can set the two rules against each other.
   - Risk: none found. Can be undone: yes.

Open items, each with its reason and next action:

1. The reader for an imported name was not run. Measured: the stray struct of an imported alias, interface and chain (L5), so the table of the joined file holds the name. Next action: the implementing session runs test 1 with `readDocument`.
2. Which pull request implements this proposal, and its order against Amendments A2 and A3 of proposal 0167. Amendment A2 is accepted on `main` (`572d0807`), and its implementation is draft pull request #2018. Amendment A3 is merged (pull request #2016, `c27561e0`). Next action: the orchestrating session chooses.
3. `Readonly` and `Partial` at an options place are refused with text X (item 5 of "What changes"). The `Readonly` and `Partial` test is owed (Tests owed, test 8). What the editor does about `typescript 2304` is not measured. At a value place the editor drops the line (row L15). If it cannot drop the line at an options place without a change to the ambient library, two lines appear in the editor. That is a known Rule 12.4 deviation, and the implementing pull request settles it. Next action: the implementing session measures it.
4. Hover and completion of the editor were not run. Next action: the implementing session runs them.
5. Review 2 ran (see "Independent review record"). No open finding.
6. Not run: ANGLE and any WebGL2 driver, any device, `bun scripts/bundle-boundary.ts`, and every "After" cell.
7. A generic alias used as an option value, `{ invariant: G<true> }`, is deviation 10 of draft pull request #2018 (fact, as reported by the orchestrating session, not read here). The orchestrating session decided reading 1 for #2018: it is refused with `TS8010` as today, and never dropped (OD-13). This proposal covers a generic alias as the whole options type only (`Opt<true>`, question Q3 option 1). Reading a generic alias as a value is a gap of OD-12. It is owed as a later change, and the implementing pull request adds its row to the gap register. Next action: the implementing session adds the row.

## What it owes downstream

Nothing is declared: `downstream` is empty. Date 2026-12-04. Directories `/home/user/typenn`, `/home/user/typecv`, `/home/user/typeaudio`, `/home/user/typeplot`, `/home/user/web` (the site workspace) and `/home/user/typeshade/examples`, files `.ts`, `.tsx`, `.js`, `.md` and `.mdx`, without `node_modules`, `dist`, `.git` and `changes`. Command: `grep -rnE "(type|interface)\s+\w+\s*=?\s*\{[^}]*\b(interpolate|invariant|blend_src)\b|(location|builtin)<[^>]*,\s*[A-Z]\w*\s*>"`. Result: no line. The pages of the site that write `{ interpolate: "flat" }` write it in place. A second search of 2026-12-05 over the same directories, for an options object with a second key, found no line that writes one. No page states the refusal of a named options type as a rule. `vscode-typeshade` was not searched, because no checkout is attached. The expected work is an estimate: none, or one sentence in the page of the attribute types after the implementation. A search of `vscode-typeshade` may find a page that states the old behaviour. Then an amendment adds the repository to `downstream` before the implementation merges.
