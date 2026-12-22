# Audit of `src/compiler/`: duplication, re-implementation and repeated defect patterns

- Date: 2026-12-07.
- Audited commit: `c0f2e472a520184cf99aa97c43905418fc69ed73` (`origin/main`).
- Scope: `src/compiler/` (the `"use typeshade"` front end, `src/compiler/ts/`). `src/core/` is the
  subject of another audit and is read here only to name an existing owner.
- Status: complete for one pass. This file changes no code and no test.

## 1. Verdict

`src/compiler/` is the front end only (`src/compiler/ts/`): 528 non-test files with 73,635 lines.
The three backends are outside it, so the parallel shapes of the backends are not its problem.

1. Copy-and-paste is rare. A scanner over windows of 8 lines found 568 equal lines in 57 pairs,
   which is 0.8% of the non-test lines (section 6).
2. The duplication that matters is of another kind: one rule that is implemented in two or more
   places. The places agree on the common case and differ at the edges. Five of the seven
   reproduced defects and one suspected defect are such an edge. A sixth reproduced defect is a
   line that was copied from one function to its neighbour (CMP-008):
   - the zero of a type has four builders, and one is wrong for a `bool` vector (CMP-001);
   - "is this literal written as an integer" has an owner, and one site reads the normalised text
     (CMP-002);
   - "the declaration of this name" has six resolvers, and one misses a loop variable (CMP-004);
   - the operand rules of `a op b` are written again for `a op= b`, and the copy has no range
     check (CMP-005);
   - "used twice" is checked for a pair of parameters and for a pair of fields, and not for a
     field with a parameter, and not for a built-in (CMP-006);
   - a constant is folded by five folders, and two of them read `2.0 * 2` differently (CMP-009).
3. The structure refactoring moved code into directories, and no facade holds a stale copy of
   moved code. Six long functions were not reached, and they hold most of the repeated sequences:
   `lowerSourceFunctions` (1,560 lines), `linkProgram`, `lowerCall`, `lowerBinary`, `kernelFace`
   and `reportAbstractDivisions` (CMP-017, CMP-036, CMP-037, CMP-038, CMP-040, CMP-043).
4. Small helpers have no shared home. A parenthesis stripper has 24 definitions, the `pushDiag`
   wrapper 16 copies, the fresh-name loop 19 sites. Each copy is small, and the cost is that the
   variants differ where a reader does not expect it (CMP-013, CMP-014, CMP-025, CMP-027, CMP-045).

Counts, from the ledger of section 3 (55 rows):

| Classification                   | Rows |
| -------------------------------- | ---: |
| Defect, reproduced               |    7 |
| Suspected defect                 |    2 |
| Measured waste                   |   22 |
| Safe under the frozen test suite |   11 |
| Blocked by pins                  |    3 |
| Deliberate — do not fix          |    8 |
| Rejected                         |    2 |

By question, where a row can have two: A (near-duplicate) 34 rows, B (re-implementation) 22 rows,
C (defect or defect pattern) 9 rows.

The audit read about 40,000 of the 73,635 lines in full (section 5). A second pass over the rest
will find more of the second kind.

## 2. Size

Measured at the audited commit with `find src/compiler -name '*.ts'`, split by the suffixes
`.test.ts` and `.spec.ts`, and `wc -l`.

| Area                                        | Files, non-test | Lines, non-test | Files, test | Lines, test |
| ------------------------------------------- | --------------: | --------------: | ----------: | ----------: |
| `src/compiler/` (all of it is `ts/`)        |             528 |          73,635 |         522 |     120,427 |
| `src/compiler/ts/lower/` (with directories) |             186 |          28,458 |          56 |       8,586 |

## 3. Ledger

Questions: A is a near-duplicate, B is a re-implementation, C is a defect or a repeated defect
pattern. Effort: S is less than one hour, M is half a day, L is more. The column "Fits" says
whether a cleanup fits `CLAUDE.md`, Merging, "internal cleanup" (IC), is a bug fix that needs no
proposal (BF), or needs a decision first.

| ID      | Q    | Finding                                                                                                              | Classification                                                               | Effort | Fits                 | Status                                             |
| ------- | ---- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------ | -------------------- | -------------------------------------------------- |
| CMP-001 | C    | `zeroExprOf` builds the zero of a `bool` vector from `u32` literals                                                  | defect, reproduced                                                           | S      | BF                   | Proposed                                           |
| CMP-002 | C    | A `for` counter written `1.0` becomes a `u32` counter with no word                                                   | defect, reproduced                                                           | S      | BF                   | Proposed                                           |
| CMP-003 | A, C | The scope binding of a module constant is built twice, one field differs                                             | suspected defect, not reproduced                                             | S      | BF or IC             | Fixed in #2080; the module const sibling in #2115  |
| CMP-004 | B, C | `declarationOf` of `abstract-const.ts` does not see a loop variable that shadows a name                              | defect, reproduced                                                           | S to M | BF                   | Proposed                                           |
| CMP-005 | A, C | `a op= literal` skips the range check that `a = a op literal` has                                                    | defect, reproduced                                                           | S      | BF                   | Fixed in #2080; the `b += -1` sibling in #2115     |
| CMP-006 | C    | A built-in or a location that is used twice in one entry is not refused                                              | defect, reproduced                                                           | M      | BF                   | Proposed                                           |
| CMP-007 | C    | A bare `return` in a method names the emitted symbol                                                                 | defect, reproduced                                                           | S      | BF                   | Fixed in #2080; local and namespace names in #2115 |
| CMP-008 | C    | `fragmentFace` spreads the GLSL record into the entry a second time                                                  | defect, reproduced                                                           | S      | BF                   | Proposed                                           |
| CMP-009 | B, C | A constant such as `2.0 * 2` is an integer at module scope and an `f32` in a function                                | suspected defect: the difference is reproduced, the intended reading is open | M      | owner or rule first  | Proposed                                           |
| CMP-010 | A    | `definite.ts` is a fork of the control-flow walk of `narrowing.ts`                                                   | measured waste                                                               | L      | IC                   | Proposed                                           |
| CMP-011 | A, B | Four builders of a zero expression                                                                                   | measured waste                                                               | M      | IC                   | Proposed                                           |
| CMP-012 | B    | Float constant arithmetic is written in five folders                                                                 | measured waste                                                               | L      | IC                   | Proposed                                           |
| CMP-013 | B    | The `pushDiag` wrapper is declared again in 16 places                                                                | safe under the frozen test suite                                             | S      | IC                   | Proposed                                           |
| CMP-014 | B    | A parenthesis stripper is defined 24 times and written inline 39 times                                               | measured waste                                                               | M      | IC                   | Proposed                                           |
| CMP-015 | A    | `lower/references.ts` had an exact copy of `fileFunction`                                                            | safe under the frozen test suite                                             | S      | IC                   | Proposed                                           |
| CMP-016 | A    | `writtenTarget` is copied verbatim                                                                                   | safe under the frozen test suite                                             | S      | IC                   | Proposed                                           |
| CMP-017 | A    | `lower/function.ts` holds near-copies of two helpers of `lower/function/`                                            | measured waste                                                               | M      | IC                   | Proposed                                           |
| CMP-018 | A    | `lower/array-methods.ts` and `array-methods/value-methods.ts` share three blocks                                     | measured waste                                                               | S      | IC                   | Proposed                                           |
| CMP-019 | A, B | A counted `for` loop is built by hand in six places                                                                  | measured waste                                                               | M      | IC                   | Proposed                                           |
| CMP-020 | A    | Compound assignment: two operator tables, a shared prelude, five refusals                                            | measured waste                                                               | M      | IC                   | Proposed                                           |
| CMP-021 | A    | The four WGSL variants of a kernel are emitted in three places                                                       | safe under the frozen test suite                                             | S      | IC                   | Proposed                                           |
| CMP-022 | A    | "Test the tag against a set of tags" is built four times                                                             | safe under the frozen test suite                                             | M      | IC                   | Proposed                                           |
| CMP-023 | A    | Three struct registries share one skeleton and one name mangler                                                      | measured waste                                                               | M      | IC                   | Proposed                                           |
| CMP-024 | A, B | "Find a type inside a struct or array" is written nine times                                                         | measured waste                                                               | M      | IC                   | Proposed                                           |
| CMP-025 | B    | The fresh-name loop is written 19 times and has no owner                                                             | measured waste                                                               | S      | IC                   | Proposed                                           |
| CMP-026 | A    | Helpers and operator sets of `abstract-const.ts` exist again in its directory                                        | measured waste                                                               | S      | IC                   | Proposed                                           |
| CMP-027 | A, B | Small predicates and constants copied beside an owner                                                                | safe under the frozen test suite                                             | S      | IC                   | Proposed                                           |
| CMP-028 | B    | The walk over the names of a binding pattern is written six times                                                    | safe under the frozen test suite                                             | M      | IC                   | Proposed                                           |
| CMP-029 | B    | A memo per source file is written by hand in 55 places                                                               | measured waste                                                               | M      | IC                   | Proposed                                           |
| CMP-030 | A, B | Five walkers of the ancestors of a class                                                                             | blocked by pins                                                              | M      | IC                   | Proposed                                           |
| CMP-031 | A, B | The walk over nested namespaces is repeated beside its owner                                                         | measured waste                                                               | M      | IC                   | Proposed                                           |
| CMP-032 | B    | A deep walk over IR statements is written again in `made-array/`                                                     | measured waste                                                               | S      | IC                   | Proposed                                           |
| CMP-033 | A    | "Define, catch, report a duplicate symbol" is written four times                                                     | safe under the frozen test suite                                             | S      | IC                   | Proposed                                           |
| CMP-034 | A    | Ten small repeats inside one file                                                                                    | safe under the frozen test suite                                             | S each | IC                   | Proposed                                           |
| CMP-035 | A    | The arity sentence of a built-in call has three wordings in 16 places                                                | blocked by pins                                                              | M      | BF (OD-14, change 3) | Proposed                                           |
| CMP-036 | A    | The sequence "build one copy of a function" is written six times in `lowerSourceFunctions`                           | measured waste                                                               | L      | IC                   | Proposed                                           |
| CMP-037 | A    | The operand rules and sentences of `lowerBinary` are written again for `op=`                                         | measured waste                                                               | M      | IC                   | Proposed                                           |
| CMP-038 | A    | The vector constructor stays inside `lowerCall`; the argument loop is written seven times                            | measured waste                                                               | M      | IC                   | Proposed                                           |
| CMP-039 | B    | `loop-bound/` holds copies of the trip-count and constant-value code of `src/core/`                                  | measured waste                                                               | M      | IC                   | Proposed                                           |
| CMP-040 | A    | The record of a storage binding is built eight times in `host-face`                                                  | safe under the frozen test suite                                             | M      | IC                   | Proposed                                           |
| CMP-041 | B    | Test support stands in the tree that ships                                                                           | blocked by pins                                                              | M      | IC                   | Proposed                                           |
| CMP-042 | B    | Helpers of `host-face/` and `large-zero/` exist again elsewhere                                                      | measured waste                                                               | S      | IC                   | Proposed                                           |
| CMP-043 | A    | Repeats inside `abstract-const.ts`                                                                                   | measured waste                                                               | M      | IC                   | Proposed                                           |
| CMP-044 | A    | Small copies in `lower/class-methods/`, `lower/class-access/`, `lower/expression-call/` and `lower/optional-values/` | safe under the frozen test suite                                             | S each | IC                   | Proposed                                           |
| CMP-045 | B    | More small helpers with no owner or beside one                                                                       | measured waste                                                               | S each | IC                   | Proposed                                           |
| CMP-D01 | A    | `argType` and `resultType` of `host-view.ts`                                                                         | deliberate                                                                   |        |                      | Deliberate — do not fix                            |
| CMP-D02 | A    | The layouts of a union, an optional value and a function value                                                       | deliberate                                                                   |        |                      | Deliberate — do not fix                            |
| CMP-D03 | B    | Constant evaluators over syntax next to folders over the IR                                                          | deliberate                                                                   |        |                      | Deliberate — do not fix                            |
| CMP-D04 | A    | Predicates with one name and different members (`isPlace`, `isHandle`)                                               | deliberate                                                                   |        |                      | Deliberate — do not fix                            |
| CMP-D05 | A    | Switches over IR kinds and tables of rows                                                                            | deliberate                                                                   |        |                      | Deliberate — do not fix                            |
| CMP-D06 | A    | The four operator maps of `lower/expression/operators.ts`                                                            | deliberate                                                                   |        |                      | Deliberate — do not fix                            |
| CMP-D07 | B    | `typeKey(a) === typeKey(b)` in place of `typeEq` of `src/core/`                                                      | deliberate                                                                   |        |                      | Deliberate — do not fix                            |
| CMP-D08 | B    | The oracle of `issue-1261-differential/` and the tables of `growing-programs/`                                       | deliberate                                                                   |        |                      | Deliberate — do not fix                            |
| CMP-R01 | A    | `array-methods/value-refusals.ts` 9-18 against 28-37                                                                 | not a duplicate                                                              |        |                      | Rejected: only the parameter lists are equal       |
| CMP-R02 | A    | A facade that holds a stale copy of code moved to its directory                                                      | not found                                                                    |        |                      | Rejected: both copies are live (CMP-017, CMP-018)  |

## 4. Findings

Each site is `path:line` at the audited commit. Paths that start with a bare file name are below
`src/compiler/ts/`. Each count names its command. Every command ran on 2026-12-07 at the audited
commit, in the repository root, and each `grep` excluded `*.test.ts`.

### 4.1 Defects and suspected defects

#### CMP-001. `zeroExprOf` builds the zero of a `bool` vector from `u32` literals

- Question: C. Classification: defect, reproduced. Effort: S.
- Site: `lower/class-methods/construct.ts:24-60`. Line 35 reads
  `type.elem === 'f32' ? f32T : type.elem === 'i32' ? i32T : u32T`, so a `bool` vector gets `u32T`.
  Callers: `tagged/convert.ts:34,96`, `tagged/dispatch.ts:139,240`, `tagged/contract-member.ts:26`.
- Reproduction. Compile this program with `compile(src, { fileName: 'a.shade.ts' })` of
  `src/compiler/ts/compile.ts`:

  ```ts
  'use typeshade';
  abstract class Shape {
    r: f32 = 1;
    abstract area(): f32;
  }
  class Disc extends Shape {
    area(): f32 {
      return 3 * this.r * this.r;
    }
  }
  class Square extends Shape {
    m: vec3b = vec3b(true, false, true);
    side: f32 = 2;
    area(): f32 {
      return this.side * this.side;
    }
  }
  @fragment
  export function fs(): vec4 {
    const s: Shape = new Disc();
    return vec4(s.area(), 0, 0, 1);
  }
  ```

- Observed result: `diagnostics` is empty. The WGSL holds
  `var s: Shape = Shape(_i1_self_.r, 1u, vec3<bool>(0u, 0u, 0u), 0.0);`.
- Inference: WGSL has no constructor of `vec3<bool>` from three `u32` values, so Tint refuses the
  module. Tint did not run in this audit (section 6).
- A second gap in the same function: it has no `mat` arm, and it returns `undefined` for a matrix.
  For the receiver of a class method that is pinned: `lower/class-methods/lowering.test.ts:96-105`
  expects `var self_: Mt;` with no initializer. For the conversion of `tagged/convert.ts` the case
  was read and not run.
- Which half the tests read: no test imports `zeroExprOf`. The tests of `tagged/` hold `f32` and
  integer fields only.
- Behaviour that must survive: `undefined` for a runtime-sized array; a fixed array goes through
  `zeroArrayOf` (`large-zero/marker.ts:29`).
- Canonical owner: `optional/values.ts:11` (`zeroOfInner`), which handles `bool` vectors, `f64` and
  matrices. See CMP-011.
- Pins: `optional-representation.test.ts` holds `zeroOfInner`. No API surface. No baseline.
- Fits: a bug fix (`Change: none, <rule>`), with a both-halves test and one Tint measurement.

#### CMP-002. A `for` counter written `1.0` becomes a `u32` counter with no word

- Question: C. Classification: defect, reproduced. Effort: S.
- Site: `lower/control/for-header.ts:208`. The test `/^\d+$/.test(start.text)` reads `.text`, which
  TypeScript normalises: `1.0` gives `"1"` and `1e1` gives `"10"`. Line 185 of the same file reads
  the written form with `isIntegerWritten`, which is right.
- Reproduction:
  `export function t(n: u32, x: f32): f32 { let s = 0.0; for (let i = 1.0; i < n; i++) { s += x; } return s; }`.
- Observed result: no diagnostic. The WGSL holds `for (var i: u32 = 1u; (i < n); i = (i + 1u))`.
  With `1.5` the compiler refuses with `TS8003` ("cannot compare f32 and u32").
- The agent's measurement: the language service gives no diagnostic for `1.0` either.
- Pattern: this is the shape of the fixes `3fd75d1` and `e7dd1ed`. The search
  `grep -rnE "\.test\(\w+\.text\)" src/compiler src/language-service` and a read of each hit found
  two more sites. `implicit-parameters.ts:20` gives another sentence for `m(1.0, n)` than for
  `m(1.5, n)`; both are refused. `abstract-const.ts:1426` is guarded by `loweredTypeOf` on the next
  lines: 18 programs gave the same result for `2.0` and `2.5`.
- Canonical owner: `integer-written.ts:3` (`isIntegerWritten`).
- Fits: a bug fix under Rule 6.3 (the rule number is the agent's citation and was not checked).
- Update, 2026-12-07, at `main` `ffcaf1a`. The first fix (#2080) made the `u32` case refuse with
  `TS8003` ("cannot compare i32 and u32"), so the record above no longer holds for it. The counter
  was still an `i32` that the compiler made of a float-written start: `for (let i = 1.0; i < 10;
i++)` gave `var i: i32 = 1`, with no word. Rule 7.5 gives such a counter its start's type, `f32`
  (OD-13). The second fix keeps the start `1.0` and the type `f32`. A `1.0` against a `u32` bound
  now refuses with "cannot compare f32 and u32". Record: `Change: none, Rule 7.5 and OD-13`.

#### CMP-003. The scope binding of a module constant is built twice, and one field differs

- Question: A, possibly C. Classification: suspected defect, not reproduced. Effort: S.
- Sites: `module-vars.ts:173-186` and `lower/function.ts:1900-1913`.
- Evidence: the local scanner (section 6) found 9 equal lines at `module-vars.ts:175-183` and
  `lower/function.ts:1903-1911`. Update, 2026-12-22 (#2669): each block now spreads one
  `moduleConstant(sourceFile, c.name)`, so 2 lines name it. The duplication remains.
- Difference: `lower/function.ts` spreads `valueExprBinding(c)`
  (`lower/expression-array/list-values.ts:20`), which also sets `inferred` for a list constant.
  `module-vars.ts:184` builds `{ valueExpr }` inline and sets no `inferred`.
- Lead: the initializer of a module variable that reads a constant array sees a binding with no
  `inferred`. No program showed a difference: one attempt failed on its own syntax.
- Canonical owner: one `moduleConstBinding(c, scope, sourceFile)` that both sites call.
- Pins: `module-vars.ts` (639) and `lower/function.ts` (2345) are in
  `scripts/file-size-baseline.json`.
- Fits: internal cleanup if a test shows no difference; a bug fix if a test shows one.

#### CMP-004. `declarationOf` of `abstract-const.ts` does not see a loop variable that shadows a name

- Question: B and C. Classification: defect, reproduced. Effort: S for the lookup, M for all sites.
- Sites: `abstract-const.ts:1324-1345` (19 call sites in the file) and its copy
  `abstract-const/bit-origin.ts:27-45`. The owner is `lower/closures.ts:55-95`.
- Reproduction:

  ```ts
  'use typeshade';
  const a = -7 | 0;
  export function f(): i32 {
    let s: i32 = 0;
    for (let a: i32 = 0; a < 4; a++) {
      s += a / 2;
    }
    return s;
  }
  ```

- Observed result: `TS8003: "a" is an integer by its bit operator, and no operand of "a / 2" has a
declared type, ...`. The inner `a` has the declared type `i32`. With the loop variable named `j`
  the program compiles with no diagnostic.
- The agent's measurement: `const [a]: [i32] = [3]; s += a / 2;` gives the same false refusal.
- Cause: the two copies visit only parameters and the variable statements of a block or a file
  before the position. `lower/closures.ts` also visits a `for` initializer, a `catch` variable, a
  `case` block, a destructuring pattern and the name of a function expression. Which of the two
  copies gives this refusal was not isolated.
- The file has six resolvers for "the declaration of this identifier": `declarationOf`,
  `walkDeclarationOf` (`1868-1919`, memo `declarationAt` at `2464-2471`), `nameAt` (`1994-2056`),
  `calleeAt` (`3516-3537`), a lookup of a function by name (`1347-1355`) and `untypedConstant` (`1834`). Their
  answers can differ for one program. Lead, not run: that lookup finds only a top-level
  function, so a nested function resolves at `3160` and not at `3478`.
- Behaviour that must survive: the refusal of an untyped integer by a bit operator in a division.
- Pins: `abstract-const.test.ts`, `use-inference.test.ts`, `remedy-lines.test.ts`;
  `Implements: Rule 5.1, 5.2` at line 1; `abstract-const.ts` (3716) is in the file-size baseline.

#### CMP-005. `a op= literal` skips the range check that `a = a op literal` has

- Question: A and C. Classification: defect, reproduced. Effort: S.
- Sites: `lower/statement/compound-assign.ts:196-205` (the branch that gives a plain literal the
  type of the target) and `lower/statement/bitwise-assign.ts:136-160`. The other half of the rule is
  `lower/expression.ts:556-621` and `721-790`.
- Reproduction: in a function, `let a: i32 = i32(p.x); a += 4294967295;`.
- Observed result: `TS8015: Backend emit failed: typeshade [SD0017]: literal cannot be spelled by
the target — i32 literal 4294967295`. The spelling `a = a + 4294967295` gives the front-end
  refusal `TS8003`.
- The agent's measurement: the language service gives no diagnostic for the `+=` form. The same
  split holds for `-=`, `*=`, `|=`, `&=` and `^=` with an `i32` target, and for `|= 4294967296` with
  a `u32` target. Of 33 pairs of the two spellings, no other pair differed in accept or refuse.
- Cause: `reportIntLitRange` runs only in the `isKindlessBitwise` branch
  (`compound-assign.ts:189-192`) and in the shift branch of `bitwise-assign.ts`.
- This is one rule in two places (CMP-037). The fix `814d50e` was in the same neighbourhood.
- Fits: a bug fix. A backend failure in place of a front-end sentence is against Rule 12.6.

#### CMP-006. A built-in or a location that is used twice in one entry is not refused

- Question: C. Classification: defect, reproduced. Effort: M.
- Sites of the checks that exist: `entry-locations.ts`, `structs/entry-io.ts`,
  `lower/function-signature/parameters.ts` (`TS8010`).
- Reproduction 1: `@fragment export function fs(a: builtin<"position">, b: builtin<"position">): vec4`.
  Observed: no diagnostic; the WGSL holds
  `fn fs(@builtin(position) a: vec4<f32>, @builtin(position) b: vec4<f32>)`.
- Reproduction 2: `class FIn { a: location<0, f32>; }` with
  `@fragment export function fs(s: FIn, b: location<0, f32>): vec4`. Observed: no diagnostic; the
  WGSL holds `@location(0) a: f32` in the struct and `@location(0) b: f32` on the parameter.
- The agent's measurement: two locations in one struct are refused, and two parameters at one
  location are refused. Two `builtin<"position">` fields of one output struct are accepted. The
  language service gave no diagnostic for these programs.
- Inference: WGSL lets an entry use each built-in and each location once, so Tint refuses the
  module. Tint did not run (section 6).
- Pattern: the family of commit `02a7e28` ("Refuse an option written twice in one declaration").
- Fits: a bug fix under Rule 12.6 and Rule 13.3, with one Tint measurement and its valid
  neighbours.

#### CMP-007. A bare `return` in a method names the emitted symbol

- Question: C. Classification: defect (the words of a diagnostic), reproduced. Effort: S.
- Site: `lower/function.ts:2294` writes `stub.name`. The return sentences at `2199`, `2213`, `2278`,
  `2316` and `2321` write `shown ?? stub.name`.
- Reproduction: `class P { k: f32 = 1; m(x: f32): f32 { if (x > 0) { return; } return x; } }`.
- Observed result: `TS8021: Function "P_m" returns f32 but has a bare "return".` The author wrote
  `P.m`.
- Fits: a bug fix; the agent chooses the words (OD-14, change 3) and a test pins them.

#### CMP-008. `fragmentFace` spreads the GLSL record into the entry a second time

- Question: C. Classification: defect, reproduced. Effort: S.
- Site: `host-face/stage-faces.ts:115` (`...gl`). Line 113 already writes
  `...('none' in gl ? { noGl: gl.none } : { gl })`. The same line at `stage-faces.ts:70` is right
  in `computeFace`, where `gl` is `{ gl }` or `{ noGl }`.
- Reproduction: `hostFace(src, ...)` of `host-face.ts` on a file with `declare const k: uniform<f32>;`
  and one `@fragment` entry.
- Observed result: the keys of `entry` are `name, fn, params, out, bindings, gl, frag, blocks,
samplers`; `entry.frag === entry.gl.frag`; the text `"frag":` occurs twice in the generated code.
- The agent's reading: `FragmentEntry` (`src/core/fragment-entry.ts`) has no `frag`, `blocks`,
  `samplers` or `none`, and the runtime reads `e.gl.frag` (`src/runtime/host/draw-manifest.ts:116`).
  With a storage binding the entry gets a stray `none` beside `noGl`.
- Effect: the GLSL fragment text ships twice in each host module of a fragment entry.
- Pins: `host-draw-invariants.test.ts`, `host-glsl-name.test.ts`, `bare-uniform-glsl.test.ts` run the
  path, and none reads the stray keys. The manifest goldens did not run.

#### CMP-009. A constant such as `2.0 * 2` is an integer at module scope and an `f32` in a function

- Question: B and C. Classification: suspected defect. The difference is reproduced. The intended
  reading is open.
- Reproduction: `const K: i32 = 2.0 * 2;` at module scope gives `const K: i32 = 4;` and no
  diagnostic. The same declaration inside a function gives `TS8003: Type mismatch: cannot let/const
K i32 and f32`.
- The agent's measurement over 21 initializers at three places: `10 % 7.0`, `1.5 * 2` and
  `1e1 % 7` (as `u32`) split the same way. `%`, the shifts and the bit operators agree at all
  three places.
- Cause, inferred: the module folder (`module-const.ts`, `module-const-f64.ts`) and the function
  path (`lit-coerce.ts`) are two of the folders of CMP-012, and they read a float-written tree
  with a whole value differently. Commit `e7dd1ed` fixed one such difference.
- This audit does not say which place is right. If the rules decide it, the fix is a bug fix. If
  no rule decides it, the question goes to the owner (`CLAUDE.md`, The language design rules are
  normative).

### 4.2 Near-duplicates and re-implementations

#### CMP-010. `definite.ts` is a fork of the control-flow walk of `narrowing.ts`

- Question: A. Classification: measured waste. Effort: L.
- Sites: `definite.ts:186-224`, `243-268`, `317-337`, `57-67`, `156-167`, `301-309` against
  `narrowing.ts:512-550`, `581-606`, `650-670`, `275-285`, `490-501`, `637-645`.
- Evidence: `diff <(sed -n 512,550p src/compiler/ts/narrowing.ts) <(sed -n 186,224p src/compiler/ts/definite.ts) | wc -l`
  gives 0. The agent measured 158 of the 241 distinct lines of `definite.ts` in `narrowing.ts`
  (65%).
- Shared: the scope stack, the target stack, `hoist`, `block`, the dispatch of `stmt` and the
  skeleton of `exprOf`.
- Intended differences: the state (`ReadonlySet` with intersection against `Map` with `meet`), the
  loop (two passes against a fixpoint of three rounds), patterns and closures (only in
  `narrowing.ts`), and the report (`UNASSIGNED_READ` against the table of `narrowingAt`).
- Behaviour that must survive: the text of Rule 7.6 and its key `start|message`; the table of
  `narrowingAt` (Rule 7.10).
- Canonical owner: a module `flow/` with the walk, generic over the state. Each file keeps its
  lattice, its expression hooks and its loop.
- Pins: `definite-assignment.test.ts`, `narrowing-flow.test.ts`, `optional-syntax.test.ts`;
  `Implements: Rule 7.10` in `narrowing.ts`; `narrowing.ts` (732) is in the file-size baseline.
- Risk: a fix of the walk in one file does not reach the other. This is the shape of drift that
  the owner asked about.

#### CMP-011. Four builders of a zero expression

- Question: A and B. Classification: measured waste. Effort: M.
- Sites: `optional/values.ts:11-70` (`zeroOfInner`, total), `lower/class-methods/construct.ts:24-60`
  (`zeroExprOf`), `lower/expression-array/element.ts:53-112` (`zeroOfArrayElement`),
  `src/core/passes/error-record/zero.ts:5-23` (`zeroValue`, throws).
- Evidence: `grep -rnE "function zero\w*" src` lists them. The local scanner found 17 lines equal
  after normalisation at `construct.ts:37-57` and `element.ts:85-105`.
- Difference: the struct lookup, and what happens for a type with no zero (total, `undefined`,
  throw). `zeroOfArrayElement` has a `mat` arm and refuses a `bool` vector. `zeroExprOf` has
  neither (CMP-001).
- Canonical owner: one function that takes a `StructLookup`. The others become one-line callers.
  The fix of CMP-001 is the natural first step.
- Pins: `optional-representation.test.ts`. No test imports the other three.
- Smaller builders of one zero: `lower/expression-call/matrix-ctor.ts:47-57`,
  `lower/expression-call/vector-ctor.ts:6-10` (`ctorZero`),
  `lower/expression-misc/scalar-calls.ts:23-28` (`SCALAR_ZERO`), and the false vector at
  `lower/expression/logical-not.ts:12-25` and `lower/optional-values/equality.ts:210-217`.
- Not part of this finding: `src/core/passes/grad/expr-constructors.ts:38` (`zero` of a tangent) and
  the zero values of the CPU runtime have another job.

#### CMP-012. Float constant arithmetic is written in five folders

- Question: B. Classification: measured waste. Effort: L.
- Sites: `src/core/passes/opt/const-fold.ts:98-130`, `loop-bound/fold-const.ts:8-95`,
  `module-const-f64.ts:8-74`, `lit-fold-float.ts:5-15` with `lit-coerce.ts:39-75`, and
  `lit-coerce.ts:339-385` (`kindlessValue`). The integer path has one owner already:
  `src/core/passes/opt/expr-utils/int-fold.ts:14-48` (`foldIntLit`). `src/core/scalar-arith.ts:41-82`
  (`scalarBin`) is the arithmetic of the CPU oracle, and no folder calls it.
- Differences that are real: division by zero (`undefined` in the folders, the WGSL value in
  `scalarBin`); `%` on floats (not folded in `const-fold.ts`, folded in `fold-const.ts` and
  `lit-fold-float.ts`); the range check (`F32_MAX`, `heldByF32`, `Math.fround`).
- Risk: one expression folds to a value in one position and stays unfolded in another. Commit
  `e7dd1ed` ("Fold a constant remainder in a declared integer position inside a function") fixed
  such a difference.
- Canonical owner: one float function `(op, a, b) => number | undefined` in `src/core/`, beside
  `foldIntLit`. First write the table of the differences as tests.
- Pins: `src/core/passes/opt/const-fold.test.ts`, `module-const-f64.test.ts`,
  `module-const-value.test.ts`, `module-const-invariants.test.ts`; `lit-coerce.ts` (719) is in the
  file-size baseline.
- Also: `wrapInt` exists at `src/core/scalar-arith.ts:27` and at
  `src/core/passes/opt/expr-utils/int-fold.ts:9`. That pair belongs to the audit of `src/core/`.

#### CMP-013. The `pushDiag` wrapper is declared again in 16 places

- Question: B. Classification: safe under the frozen test suite. Effort: S.
- Evidence: `grep -rn "diagnostics.push(makeDiagnostic(sourceFile, node, message, code))" src`
  gives 17 lines. One is the owner, `lower/push-diag.ts:6-13`, which more than 70 files import.
- Exact copies (8): `lower/atomics.ts:17`, `lower/second-name.ts:17`, `lower/subgroups.ts:15`,
  `lower/barriers.ts:12`, `lower/index-select.ts:301`, `lower/runtime-array.ts:76`,
  `lower/function-args.ts:31`, `internal-ops.ts:22`.
- Variants that must keep their difference: a default code (`lower/class-access/checks.ts:20`,
  `lower/class-methods/push-diag.ts:6`, `lower/optional-values/diagnostic.ts:6`,
  `type-map.ts:1136`); a result of `undefined` (`lower/collections.ts:34`,
  `lower/array-methods/push.ts:6`, `lower/local-functions/model.ts:37`); a call of `markRefused`
  (`semantic.ts:32`).
- Same family, fixed code: `bindings.ts:609`, `module-vars.ts:60`, `structs/diagnostics.ts:10`,
  `overrides.ts:182`, `mixins.ts:17`.
- Canonical owner: `lower/push-diag.ts`, as `src/compiler/ts/AGENTS.md` says ("Lowering code calls
  `pushDiag`").
- Also: `lower/function.ts:159` exports `pushDiag` again, and `lower/function/type-arguments.ts:9`
  imports it from the facade. That is a cycle between a directory and its facade.
- Pins: no test imports a copy. None of the 8 files is in the file-size baseline.

#### CMP-014. A parenthesis stripper is defined 24 times and written inline 39 times

- Question: B. Classification: measured waste. Effort: M.
- Evidence:
  `grep -rnE "^(export )?(function|const) (stripParens|skipParens|unwrapParens|skipParenNodes|unparen|bare|strip|unwrap|skip)\b" src/compiler`
  gives 24 lines. `grep -rnE "while \(ts\.isParenthesizedExpression" src/compiler` gives 39 lines.
- Three behaviours exist: parentheses only (most copies, owner `lower/expression/parentheses.ts:3`);
  parentheses, `as` and `satisfies` (`lower/function-signature/workgroup.ts:53`, `mixins.ts:71`);
  parentheses, `!`, `as` and `satisfies` (`object-reference/places.ts:46`, `class-upcasts.ts:17`
  without `satisfies`).
- Risk: a site that uses the narrow form where the wide form is right reads `(x as T)` or `x!` as
  another expression. The audit did not check each site.
- Canonical owner: one module of `src/compiler/ts/` with two functions, so that code outside
  `lower/` can import it.
- Pins: no test of a helper. Five copies are exported and have importers.

#### CMP-015. `lower/references.ts` had an exact copy of `fileFunction`

- Closed on 2026-12-22 (issue #2493): the copy is gone, and `fileFunction` resolves a name by its
  declaration (`src/compiler/ts/file-function.ts`). The items below record the state of the audit.
- Question: A. Classification: safe under the frozen test suite. Effort: S.
- Sites: `lower/references.ts:31-59` and `object-reference/places.ts:72-100`.
- Evidence:
  `diff <(sed -n 73,99p src/compiler/ts/object-reference/places.ts) <(sed -n 32,58p src/compiler/ts/lower/references.ts) | wc -l`
  gives 0.
- Both were live. `fileFunction` had 16 call sites in 9 files. The copy had one, at
  `lower/references.ts:66`.
- Canonical owner: `object-reference/places.ts:72`. `lower/references.ts` imports
  `object-reference/written.ts` already.
- Also: `lower/references.ts:70` has a local `bare` that strips parentheses only; the `bare` of
  `places.ts:46` strips more (CMP-014).

#### CMP-016. `writtenTarget` is copied verbatim

- Question: A. Classification: safe under the frozen test suite. Effort: S.
- Sites: `class-upcasts.ts:78-91` and `object-classes/captures.ts:56-69`.
- Evidence:
  `diff <(sed -n 78,91p src/compiler/ts/class-upcasts.ts) <(sed -n 56,69p src/compiler/ts/object-classes/captures.ts) | wc -l`
  gives 0.
- A superset exists: `object-reference/places.ts:102-119` (`writeTargets`) also strips the left
  side and returns each element of a destructuring assignment. A change to that one changes
  behaviour and needs a test.
- Related count: `grep -rn "FirstAssignment" src/compiler` gives 25 lines that test the range of
  assignment operators by hand.

#### CMP-017. `lower/function.ts` holds near-copies of two helpers of `lower/function/`

- Question: A. Classification: measured waste. Effort: M.
- Sites: `lower/function.ts:1545-1611` (inside `liftArgument`) against
  `lower/function/local-hidden-captures.ts:31-107` (`bindHiddenCaptures`, which `function.ts:1203`
  calls); `lower/function.ts:1427-1445` against `lower/function/class-self.ts:7-23` (`classSelf`).
- Evidence: the local scanner found 13, 12 and 11 equal lines in the first pair. About 45 of the 67
  lines are equal.
- Intended differences: the refusal sentence (each is pinned, Rule 12.5), the `mine` branch with
  `byName: false`, and the `callees.delete` and `refused.add` on failure.
- Also: `keyName` is defined at `lower/function/capture-places.ts:26` and again at
  `lower/function/local-hidden-captures.ts:34`.
- Canonical owner: `lower/function/local-hidden-captures.ts`, with a parameter for the sentence.
- Pins: `lower/function.ts` (2345) is in the file-size baseline, and the cleanup lowers it.

#### CMP-018. `lower/array-methods.ts` and `array-methods/value-methods.ts` share three blocks

- Question: A. Classification: measured waste. Effort: S.
- Sites: `lower/array-methods.ts:56-69`, `245-257`, `266-273` against
  `lower/array-methods/value-methods.ts:28-41`, `82-94`, `104-111`.
- Evidence: `grep -rn "hops < " src` gives these two files only.
- Shared: the refusal of a receiver that is no array, the alias loop of 8 hops, and the refusal
  "has no size before the host binds it".
- Both copies are live: the facade lowers the loop methods and hands the value methods on.
- Canonical owner: a `resolveArrayRoot` in `lower/array-methods/capture-path.ts`.
- Pins: the tests of the array methods pin the texts.

#### CMP-019. A counted `for` loop is built by hand in six places

- Question: A and B. Classification: measured waste. Effort: M.
- Sites: `lower/array-methods/loop-function.ts:50-63`, `lower/array-methods/value-methods.ts:185-196`,
  `lower/array-constructor/from.ts:17-29`, `lower/statement/repeated-assign.ts:66-79`,
  `lower/control/for-of.ts:195-209`, `lower/control/while.ts:51-62`.
- Evidence: `grep -rn "s: 'for'," src/compiler/ts/lower` gives 9 lines.
- Difference: the type of the counter (`i32` in four, `u32` in two), the bound, and the `counted`
  fact.
- Existing owner: `src/core/ir/builder.ts:273-313` (`forRange`). It writes through
  `currentBuilder()`, so the lowering needs a pure variant.
- Pins: the emit goldens.

#### CMP-020. Compound assignment: two operator tables, a shared prelude, five refusals

- Question: A. Classification: measured waste. Effort: M.
- Sites: `lower/statement/compound-assign.ts:51-65` (`assignOp`) against
  `lower/control/for-update.ts:21-35` (`forUpdateOp`, the same table without `%`);
  `lower/statement/bitwise-assign.ts:57-90` against `lower/statement/compound-assign.ts:69-102` (the
  accessor prelude, 16 equal lines).
- Evidence: `grep -rn "Cannot assign to unknown name" src/compiler` gives 5 lines:
  `lower/control/for-update.ts`, `lower/statement/lvalue.ts`, `lower/statement/writable.ts` and
  `semantic.ts`.
- Lead, not reproduced: the step path of `for-update.ts` checks "is a parameter" before "is
  mutable", and `lvalue.ts` checks them in the other order. The step path also does not call
  `dropsRecoveredUse`.
- Canonical owner: `lower/statement/lvalue.ts:95-150` for the name branch; one table for the `+=`
  family; `lower/statement/writable.ts` for the two refusals.
- Pins: `span.test.ts` names `lowerUpdate` or `forUpdateOp`; the texts are pinned (Rule 12.5).

#### CMP-021. The four WGSL variants of a kernel are emitted in three places

- Question: A. Classification: safe under the frozen test suite. Effort: S.
- Sites: `host-face.ts:350-373`, `host-face/kernel-words.ts:71-90` (`heldVariant`),
  `host-face.ts:547-562`; a shorter fourth at `host-face.ts:229-230`.
- Difference: what a failure of the first emit gives (`undefined` against a `noGpu` record with
  the reason).
- Behaviour that must survive: a failed subgroup emit drops both subgroup texts and keeps the
  plain WGSL.
- Canonical owner: one `wgslVariants(module, subgroupModule)` in `host-face/`. The caller decides
  what a failure gives.
- Pins: no direct test. `host-face.ts` (774) is in the file-size baseline.

#### CMP-022. "Test the tag against a set of tags" is built four times

- Question: A. Classification: safe under the frozen test suite. Effort: M.
- Sites: `union/test.ts:27-41`, `tagged/convert.ts:187-207`, `tagged/optional-member.ts:26-40`,
  `tagged/checked-cast.ts:33-42` (negated).
- Also: a `lit` helper for a `u32` literal at `tagged/convert.ts:8` and `tagged/checked-cast.ts:12`.
- What must differ: the name of the field (`tag` in a union, `typeshade_tag` in a class), the
  source of the numbers, and the polarity.
- Canonical owner: one `tagIs(base, field, ids, negate)` in `tagged/`.
- Pins: `tagged/tagged-values.test.ts`, `tagged/checked-cast.test.ts`, the tests of `union/`;
  `Implements: Rule 7.10` on the files of `union/`.

#### CMP-023. Three struct registries share one skeleton and one name mangler

- Question: A. Classification: measured waste. Effort: M.
- Sites: `union/registry.ts:1-99`, `optional/registry.ts:1-109`, `function-values/registry.ts:1-60`.
- Evidence: `grep -rn "replace(/\[^A-Za-z0-9_\]+/g, '_')" src` gives 3 lines:
  `union/registry.ts:25`, `optional/registry.ts:46`, `function-values/registry.ts:25`.
- Shared: a module-level `Map`, the mangler, the maker of the struct type, `isX`, `xDeclOf` and a
  collector of names.
- The layouts differ by design (CMP-D02).
- Met on the way: the three maps are never cleared, so entries stay from one compile to the next
  in one worker.

#### CMP-024. "Find a type inside a struct or array" is written nine times

- Question: A and B. Classification: measured waste. Effort: M.
- Evidence: `grep -rnE "seen\.has\(t\.name\)" src` gives 9 lines.
- Sites that were read: `bindings.ts:559-580` (`jaggedWithin`), `optional/positions.ts:20-41`
  (`optionalWithin`), `union/within.ts:7-23` (`unionWithin`). Not read: `array-limits/limits.ts:53`,
  `lower/expression-call/select-and-reduce.ts:42`, `function-values/captured.ts:192`,
  `bindings/host-shareable.ts:67`, `lower/runtime-array.ts:11`, `lower/atomics.ts:27`.
- Difference: the predicate, and whether the walk builds the path text.
- Canonical owner: one `typeWithin(type, structs, match)` beside `StructLookup`.
- Pins: `optional-syntax.test.ts`; `bindings.ts` (611) is in the file-size baseline.

#### CMP-025. The fresh-name loop is written 19 times and has no owner

- Question: B. Classification: measured waste. Effort: S.
- Evidence: `grep -rnE "taken\.has\(\w+\); \w+\+\+" src` gives 19 lines, among them
  `lower/function.ts:641,946,1387,1592`, `lower/array-methods.ts:294`,
  `lower/array-constructor/from.ts:41`, `lower/local-functions/captures.ts:121`.
- Two more schemes exist: `lower/made-array/length.ts:31` (`name_`) and `link.ts:767` (`fresh`).
- Canonical owner: none today. One `uniqueName(taken, base)`.
- Pins: the emitted names are in goldens, so the helper must give the same names.

#### CMP-026. Helpers and operator sets of `abstract-const.ts` exist again in its directory

- Question: A. Classification: measured waste. Effort: S.
- Sites: `abstract-const.ts:1324-1356` (`declarationOf` and a lookup of a function by name) and `1370-1382`
  (`ARITHMETIC`, `SHIFTS`) against `abstract-const/bit-origin.ts:15-54`.
- Difference that a reader cannot see: the two sets named `ARITHMETIC` differ (`/` is in the
  facade only), and the two sets named `SHIFTS` differ (`>>>` is in the facade only).
- Also: sets of bit operators at `abstract-const/written-syntax.ts:88-94` and `117-128`,
  `abstract-const/bit-origin.ts:7-13`, `abstract-const.ts:1686-1695`, and inline chains at
  `abstract-const.ts:1792-1799`, `3250-3252`, `3446-3449`, `3692-3698`. The members differ at the
  edges: `>>=` is in `BIT_OPERATORS` and not in the list at `abstract-const.ts:1686`.
- Canonical owner: `abstract-const/syntax-lookup.ts` for the two functions;
  `abstract-const/written-syntax.ts` for the sets, each under a name that says what it holds.
- Pins: `abstract-const.test.ts`; `abstract-const.ts` (3716) is in the file-size baseline.

#### CMP-027. Small predicates and constants copied beside an owner

- Question: A and B. Classification: safe under the frozen test suite. Effort: S each.
- `integerWrittenLiteral` (`abstract-const/written-syntax.ts:96-99`) has the body of
  `isIntegerWritten` (`integer-written.ts:3-6`).
- "Is `f32`, `i32` or `u32`":
  `grep -rnE "=== 'f32' \|\| \w+ === 'i32' \|\| \w+ === 'u32'" src/compiler` gives 9 lines; the
  owner is `numeric.ts:32` (`isNumericScalarType`).
- "Is static": `grep -rn "SyntaxKind.StaticKeyword" src` gives 8 lines; the owner is
  `class-names/member-modifiers.ts:3` (`isStaticMember`).
- Scalar types: `lit-coerce.ts:225-227` builds `i32`, `u32` and `f32` again; the owner is
  `src/core/ir/types/scalar-types.ts:10,18,26`.
- FNV-1a: `type-map/shapes.ts:92-99` (`hashOf`) has the body of `src/core/emit-identity.ts:26-33`
  (`fnv1a`, not exported). The result is emitted text (`Shape_<hash>`), so it must not change.
- Not a copy: `counterDefaultI32` (`use-inference-demand.ts:5`) is compared by identity.

#### CMP-028. The walk over the names of a binding pattern is written six times

- Question: B. Classification: safe under the frozen test suite. Effort: M.
- Sites: `unknown-names.ts:87-94`, `refused-names.ts:16-19`, `link/statements.ts:30-38`,
  `abstract-const.ts:2011-2013`, `source-types.ts:103-110`, `lower/closures.ts:17-24`.
- Difference: the result (all names, one membership test, the identifiers, the declaring element).
- Canonical owner: `unknown-names.ts:87` (`boundNames`), exported, with a find-first variant.

#### CMP-029. A memo per source file is written by hand in 55 places

- Question: B. Classification: measured waste. Effort: M.
- Evidence: `grep -rnE "new WeakMap<ts\.SourceFile" src` gives 55 lines. No helper exists.
- Examples: `generic-structs.ts:263-270`, `318-330`, `341-346`; `context.ts:110-119`, `122-128`.
- Canonical owner: one `getOrCreate(map, key, make)`. The gain is small at each site.

#### CMP-030. Five walkers of the ancestors of a class

- Question: A and B. Classification: blocked by pins. Effort: M.
- Sites: `context.ts:632-646` (`ancestorsOf`), `context.ts:660-672` (`extendsStruct`),
  `lower/class-methods/super-refs.ts:9-26`, `host-face/class-members.ts:71-81`,
  `host-face/class-face.ts:51-56`.
- Difference: breadth-first against "first base only"; what an unresolved name does (kept in
  `context.ts`, dropped in `super-refs.ts`). The two walkers of `host-face/` are right only while
  `bases[0]` is the `extends` class (`structs/contracts.ts:49`).
- Before a cleanup: a test that pins the unresolved name.

#### CMP-031. The walk over nested namespaces is repeated beside its owner

- Question: A and B. Classification: measured waste. Effort: M.
- Sites: `type-map.ts:996-1030`, `generic-structs.ts:36-52`, `refused-names.ts:248-256`.
- Evidence: `grep -rn "prefix === '' ?" src` gives 14 lines (the agent's measurement).
- Owner: `namespaces.ts:22` (`eachNamespaceStatement`) and `namespaces.ts:7`
  (`namespaceMemberName`). The owner also pushes refusals, so a caller passes a throwaway array, as
  `module-vars.ts:189` does.
- Risk: a refusal that is reported twice or at another time.

#### CMP-032. A deep walk over IR statements is written again in `made-array/`

- Question: B. Classification: measured waste. Effort: S.
- Sites: `lower/made-array/written.ts:27-33`, `lower/made-array/bounds.ts:36-45`,
  `lower/made-array/length.ts:14-29` and `lower/made-array/bounds.ts:196-211` (`namesIn` twice),
  `lower/made-array/settle.ts:24-48`.
- Owner: `src/core/ir/visit.ts` (`eachStmtExpr`, `mapStmtExpr`). It has no deep `eachStmt`, and
  `src/core/passes/opt/guard-producers/names.ts:10` is a third `namesIn`.

#### CMP-033. "Define, catch, report a duplicate symbol" is written four times

- Question: A. Classification: safe under the frozen test suite. Effort: S.
- Sites: `lower/control/for-of.ts:122-132`, `lower/statement/declaration-kind.ts:252-262`,
  `lower/statement/define-local.ts:41-48`, `lower/second-name.ts:147-155`.
- Canonical owner: `defineLocal` of `lower/statement/define-local.ts`.
- Met on the way: the `catch` turns each thrown value into a `DUPLICATE_SYMBOL` diagnostic, also
  one that is no duplicate.
- Same shape: the push that skips an equal start and message at
  `lower/function-signature/stage.ts:148-155`, `lower/function-signature/workgroup.ts:109` and
  `builtin-check.ts:416`.

#### CMP-034. Ten small repeats inside one file

- Question: A. Classification: safe under the frozen test suite. Effort: S each.
- `context/field-tables.ts:10-64`: four functions that differ in one property name.
- `structs/function-member.ts:8-19` and `31-42`: the head of `collectMethod` and `collectAccessor`.
- `tagged/convert.ts:41-53` and `103-115`: the tail that builds the helper function.
- `class-names.ts:227-241` and `243-253`: the loop over the `extends` clauses.
- `source-file.ts:249-262` and `491-504`: the empty result, which differs in `hasDirective`.
- `type-map.ts:608-617`, `674-683`, `727-736`, `781-790`, `1151-1160`: one type literal for
  `sizeOverrides` in the parameter list of six functions; also `module-vars.ts:109` and `322`.
- `lower/expression-array.ts:133-143` and `191-201`: the refusal of an omitted element.
- `object-reference.ts:21-28` and `75-82`: `rooted` and `ownPart`.
- `host-view.ts:315-339` and `341-350`: the array branch of `packHostType` and `packUnsizedType`.
- `structs.ts:75-78` and `structs/class-statement.ts:21-23`: the instances of a generic struct.
  `structs/with-shapes.ts:12` exports a second `collectStructs` that wraps the one of the facade.

#### CMP-035. The arity sentence of a built-in call has three wordings in 16 places

- Question: A. Classification: blocked by pins. Effort: M.
- Evidence: `grep -rn "argument(s)" src/compiler` gives 16 lines, among them `lower/subgroups.ts:68`,
  `lower/atomics.ts:161`, `lower/expression-call.ts:799`, `internal-ops.ts:61`.
  `lower/barriers.ts:27,66` writes "0 arguments" and "1 argument".
- Difference: the words only ("expects" against "takes"). A test may pin each text (Rule 12.5).
- An `arity` helper exists at `lower/expression-call/args.ts:202`. The audit did not read what it
  covers.
- Fits: the agent chooses the words of a diagnostic and a test pins them (OD-14, change 3).

#### CMP-036. The sequence "build one copy of a function" is written six times in `lowerSourceFunctions`

- Question: A. Classification: measured waste. Effort: L.
- Sites in `lower/function.ts`: `551-578` (a ready function), `711-749` (a class function),
  `828-860` (a lifted local), `966-1107` (a handed generic instance), `1127-1284` (a copy of a local
  function), `1295-1501` (a copy of a class member), `1527-1661` (a lifted argument).
- The repeated steps: build the `targets` list (`969-979`, `1141-1148`, `1308-1324`); build the key
  and read the cache (`984-986`, `1149-1157`, `1352-1360`); the recursion guard with one sentence
  (`987-998`, `1158-1169`, `1361-1372`); the fresh name; the stub and its span; the hidden captures;
  the `handed` map (`1020-1023`, `1233-1236`, `1431-1434`, three equal loops); then `track`,
  `fillFunctionBody`, `funcs.push`.
- `fillFunctionBody` (`2065-2087`) takes 21 positional parameters. Seven sites call it (`553`,
  `719`, `834`, `1049`, `1254`, `1470`, `1634`), most with `undefined` in many places.
- What differs between the kinds is data: the receiver, the shown name, the prefix, the captures.
- Behaviour that must survive: the order of `lowerAll`, `making.push`, `track` and `fillLifted`,
  which decides the order of the diagnostics and the cycle check; each sentence.
- Canonical owner: files of `lower/function/`: an options object in place of the positional list,
  and one function for each repeated step.
- Pins: `function.test.ts` imports `lowerSourceFunctions` and `fillFunctionBody`;
  `scope-pack.test.ts`; `Implements: Rule 2.3, 8.3, 8.8, 8.23` at line 1; the file-size baseline
  (2345).

#### CMP-037. The operand rules and sentences of `lowerBinary` are written again for `op=`

- Question: A. Classification: measured waste, with a risk of drift. Effort: M.
- Sites: `lower/expression.ts:575-585` against `lower/statement/compound-assign.ts:205-214` (matrix
  `/` and `%`); `586-607` against `193-203` (matrix product); `608-619` against `215-224` (`f64`
  `%`, where the second sentence has no "Narrow first" part); `559-572` against `216-233`
  (broadcast and mismatch); `lower/expression.ts:665-685` against
  `lower/statement/bitwise-assign.ts:96-105`; the shift amount at `lower/expression.ts:648-710`
  against `lower/statement/bitwise-assign.ts:111-170`.
- Evidence: the agent compiled 33 pairs of `a = a op b` and `a op= b`. Each pair agreed in accept
  or refuse, except the pairs of CMP-005.
- Canonical owner: beside `refuseOperatorKind` (`lower/operator-kinds.ts`), with the spelling of
  the operator as a parameter.
- Pins: `lower/expression/operators.test.ts`; each sentence (Rule 12.5).
- `lowerBinary` (`lower/expression.ts:369-880`) is one function of 512 lines. `lower/expression/`
  is the home for one file for each operator family.

#### CMP-038. The vector constructor stays inside `lowerCall`; the argument loop is written seven times

- Question: A. Classification: measured waste. Effort: M.
- Sites: `lower/expression-call.ts:609-759` (the vector constructor, about 150 lines). The matrix
  constructor moved to `lower/expression-call/matrix-ctor.ts:28`, and
  `lower/expression-call/vector-ctor.ts` holds only small helpers.
- The loop "lower each argument, return `undefined` at the first failure":
  `lower/expression-call.ts:261-272`, `477-482`, `495-500`, `551-557`,
  `lower/expression-call/matrix-ctor.ts:40-45`, `lower/expression-misc/scalar-calls.ts:122-126`,
  `lower/expression-call/select-and-reduce.ts:96-99`. Two of them also call `refuseOptionalUse`.
  The agent ran 12 `Math` members with an optional argument: each was refused, so the difference
  shows no defect.
- The texture calls repeat "convert the layer argument" at seven sites
  (`grep -n "'layer'"` in `lower/expression-call/`): `storage-depth.ts:56-76`, `80-100`, `174-185`,
  `gather.ts`, `texture-call.ts`.
- Canonical owner: `lower/expression-call/vector-ctor.ts` and `lower/expression-call/args.ts`.
- Pins: `lower/expression-call.ts` (842) is in the file-size baseline.

#### CMP-039. `loop-bound/` holds copies of the trip-count and constant-value code of `src/core/`

- Question: B. Classification: measured waste. Effort: M.
- Sites: `loop-bound/counted-for.ts:12-27` (`cmpHolds`) against
  `src/core/passes/opt/unroll/trip-count.ts:58-72` (`holds`); `loop-bound/exit-compare.ts:6-12`
  (`flipCmp`) against `trip-count.ts:40-53` (`withOperandsSwapped`);
  `loop-bound/const-components.ts:74-96` against `zip` of `src/core/passes/const-value.ts:47`;
  `loop-bound/const-components.ts:10-23` (`CONST_CALLS`) against the table `R1` of
  `const-value.ts:25-36`, which has 10 of the 12 names.
- Evidence: the agent reports equal switch bodies for the first two pairs. A `diff` of the stated
  line ranges gave 5 differing lines in this session, so the pairs are near-copies.
  `src/core/cpu-runtime/operators.ts:19` (`compareScalars`) is a third copy of the compare switch.
- What `loop-bound/fold-const.ts` adds to the code of `src/core/`: it resolves a name through
  `scope.resolveIr(...).constValue`. Its arithmetic is part of CMP-012. Its conversion wraps
  (`u32(-1.0)` folds to 4294967295) where `module-const-f64.ts:50-57` gives `undefined`. The front
  end refuses that call earlier, so no program showed a difference.
- Pins: `loop-bound-fold.test.ts`, `libm.test.ts`, the tests of `unroll/`.

#### CMP-040. The record of a storage binding is built eight times in `host-face`

- Question: A. Classification: safe under the frozen test suite. Effort: M.
- Evidence: `grep -n "space: 'storage'"` gives 6 lines in `host-face.ts` (`415`, `449`, `472`, `490`,
  `580`, `642`) and 2 in `host-face/kernel-words.ts`; also `host-face/entry-bindings.ts:60-67`.
- The helper exists: `host-face/kernel-words.ts:13-31` (`wordBinding`). `wordBindings` at `34-60` of
  the same file writes its body again.
- Difference: the `writes` and `rw` flags, and what a layout error gives (a throw, `{ none }` or
  `noGpu`).
- This finding and CMP-021 are parts of one unfinished move: `kernelFace` (`host-face.ts:283-680`)
  is one function of about 400 lines.

#### CMP-041. Test support stands in the tree that ships

- Question: B. Classification: blocked by pins. Effort: M.
- Sites: `issue-1261-differential/` (5 files, 267 lines), `growing-programs/` (7 files, 726 lines),
  `remedy-lines/` (2 files, 36 lines).
- Evidence: `grep -rln "issue-1261-differential/\|growing-programs/\|remedy-lines/" src` finds no
  importer outside those directories that is not a test file. `remedy-lines/sites.ts:1` imports
  `node:fs`. The agent reads `package.json` as shipping `src`.
- `issue-1261-differential/rng.ts` is a copy of `mulberry32` of `src/core/testing/random-ir.ts:33`:
  7 seeds with 100,000 draws each gave equal values (the agent's measurement).
- Canonical owner: `src/testing/` for the fixtures.
- Pins: `scripts/test-location-policy.test.ts` and its baseline; the file-size baseline lists
  `issue-1261-differential.test.ts`.

#### CMP-042. Helpers of `host-face/` and `large-zero/` exist again elsewhere

- Question: B. Classification: measured waste. Effort: S.
- `host-face/kernel-facts.ts:49-60` (`reachedBy`) and `host-face/spell.ts:4-10` have their bodies
  again at `src/testing/fuse-chain.ts:61-72` and `52-57`. The `Why:` comment at
  `src/testing/fuse-chain.ts:59` says "written again over IR", and the original is over the IR
  already. The reason of the comment does not hold: this is the finding that the brief asks for in
  place of a comment fix.
- `large-zero/names.ts:36-43` (`holdsRaw`) against `bodyHasRaw` of
  `src/core/passes/opt/expr-utils/statements.ts:24`; `large-zero/guard.ts:11-17` against
  `large-zero/settle.ts:9-15`.
- Blocked: the fresh-name generators of `large-zero/names.ts:23-33` give names that are in goldens.

#### CMP-043. Repeats inside `abstract-const.ts`

- Question: A. Classification: measured waste. Effort: M.
- "Is this identifier an untyped variable" is written eight times: `1283-1290`, `1399-1406`,
  `1827-1832`, `1834-1845`, `1847-1854`, `1856-1865`, `3462-3472`, `3701-3710`.
- One regular expression for a typed name is written three times with equal text: `VALUE_TYPE`
  (`2071`), `TYPED_BUILTIN` (`3073`) and `STATED_TYPE` (`lit-coerce.ts:453`). Two more variants
  accept fewer types: `1859` (no `f16`, `bool`, matrix) and `3551`. Lead, not run: `typedNode` at
  `1859` reads `f16(x)` as untyped.
- "Does a descendant satisfy the test" is written by hand five times (`1648-1651`, `1719-1721`,
  `2409`, `2717`, `2904`) beside `containsPart` (`abstract-const/written-syntax.ts:166`).
- `reportAbstractDivisions` (`852-1268`, 417 lines): "replace a diagnostic in the array" four times
  (`880-884`, `1163-1165`, `1199-1203`, `1227-1232`; a fifth is `replaceRefusal` at
  `lit-coerce.ts:185-190`); "drop the diagnostics inside a span" twice (`887-898`, `1081-1093`);
  `const t = set === 0 ? first : second` four times.
- Evaluators of `+ - * | & ^ << >>` over numbers are written five times: `157-166`, `499-507`,
  `3253-3262`, `3280-3299`, and `abstract-const/written-syntax.ts:101` and `310`.
- `SHIFTS` (`1378`) holds `>>>`, and its one use (`1553`) is inside a test that `>>>` cannot pass.
- Exports with no reader: `abstractDivisionMessage` (`802`), `hasOrigin` (`622`).
- Pins: the sentences (Rule 12.5); the file-size baseline (3716).

#### CMP-044. Small copies in four directories of `lower/`

- Question: A. Classification: safe under the frozen test suite. Effort: S each.
- `rawRead` (`lower/optional-values/bindings.ts:67-70`) is written inline at
  `lower/class-access/super-access.ts:24-26`, `lower/class-methods/call.ts:136-138`,
  `lower/class-methods/construct.ts:185-187`, `lower/statement/declaration-forms.ts:67-69`.
- Done in change 0198: the copy in `lower/class-access/checks.ts` of `declaringClassOf`
  (`lower/class-methods/model.ts`) is removed, and the access checks call `declaringClassOf`.
- The block "changes its object and returns nothing": `lower/class-methods/call.ts:360-373` and
  `lower/class-methods/mutating.ts:53-67`.
- The sentence "is private to X, and this code is outside its class body" is built at
  `lower/class-access/checks.ts:51-54` and `lower/class-access/private-static.ts:28-29`.
- `lower/optional-values/equality.ts:172-190` and `189-206` differ in one value;
  `isEqualityOp` (`equality.ts:25-29`) has the body of `isEqualityOperator`
  (`lower/expression/operators.ts:110-120`).
- `lower/optional-values/nullish.ts:105-118` and `138-151`.

#### CMP-045. More small helpers with no owner or beside one

- Question: B. Classification: measured waste. Effort: S each.
- `hasModifier`: `link/statements.ts:46`, `host-face/class-members.ts:23`, `host-exports.ts:18`,
  `host-resource.ts:91`.
- "Is this decorator a stage attribute": `stage-call.ts:222-224`,
  `program-refusals/import-ways.ts:9-13`, `link/statements.ts:50-57`,
  `builtin-check/unread-site.ts:80-83`; the owner is `attributeNameOf` (`builtin-check.ts:187`) with
  `STAGE_ATTRIBUTES` (`builtin-check.ts:128`).
- "Place a made node at a written node": `function-values/held-callback.ts:7-11`,
  `stage-call.ts:105-109`, `attribute-types.ts:92-96`.
- The list of handle kinds (texture, sampler and the others): `host-face/entry-tier.ts:12-18`,
  `host-face/entry-bindings.ts:45`, `sequence.ts:164`, `module-vars.ts:75-80`, `bindings.ts:343-348`,
  and three in `src/core/` and `src/testing/`. Lead, not read further:
  `src/debug/config/bindings.ts:58-61` has no `storage-texture`.
- The English list "a, b or c": `grep -rn "slice(0, -1).join(', ')" src` gives 14 lines.
- The scalar-or-vector element name (`t.kind === 'vec' ? t.elem : typeKey(t)`):
  `lower/expression.ts:299,318,343`, beside `intElem` (`lower/expression/operand-shapes.ts:8`) and
  `intElemOf` (`src/core/passes/opt/expr-utils/int-fold.ts:3`).
- "Is a bare number literal": `lower/expression-array/element.ts:45-51`,
  `lower/expression-call/args.ts:87-90`, `lower/expression/key-operands.ts:78-80`, beside
  `writtenNumber` (`abstract-const/written-syntax.ts:18-26`). The variants accept different forms.
- The registry "known, wanted, settle" is built four times: `function-values/state.ts:11-91`,
  `function-values/cells/registry.ts:25-55`, `tagged/state.ts:1-37`,
  `object-classes/registry.ts:22-65`.

### 4.3 Deliberate similarities: do not fix

#### CMP-D01. `argType` and `resultType` of `host-view.ts`

`host-view.ts:35-59` and `71-87`. An argument type is `readonly` and a result type is writable.
The two functions print the same shape with that one difference, and the host types need both.

#### CMP-D02. The layouts of a union, an optional value and a function value

`union/registry.ts`, `optional/registry.ts`, `function-values/registry.ts`. An optional value is
`{ value, present }`, a union is `{ tag, m0..mN }`, and a function value is `{ tag, c0.. }`. The
field of a tagged class is `typeshade_tag`, so that it cannot meet a field of the author. OD-9 lets
the compiler choose each form. Only the registry code around them repeats (CMP-023).

#### CMP-D03. Constant evaluators over syntax next to folders over the IR

`abstract-const/written-syntax.ts:284-331` (`constantValue`), `101-113` (`typeScriptBitOp`),
`lower/expression/kindless-division.ts` (`valueOf`), `issue-1261-differential/oracle.ts:140-155`.
These compute what TypeScript computes for the written text. The folders of CMP-012 compute what
the device computes. The two families must differ (OD-5, addition of 2026-12-03: a number's value
on the device may differ from JavaScript's value). Inside the syntax family, the three evaluators
could share one function.

#### CMP-D04. Predicates with one name and different members

`isPlace` (`sequence.ts:175`, `lower/control/for-of.ts:250`, `lower/second-name.ts:42`,
`lower/chains.ts:31`, `src/core/passes/local-places.ts:62`), `isHandle` (`sequence.ts:164` against
`src/core/passes/texture-pairs.ts:47`), `holdsAtomic` (`module-vars.ts:63`) against `atomicWithin`
(`lower/atomics.ts:27`). Each accepts another set of IR forms. The cost is the shared name, not
the code.

#### CMP-D05. Switches over IR kinds and tables of rows

`sequence.ts:444-464` (a case for each statement kind), `foreign-names.ts:126-142` and the tables
of `removed-names.ts` (change 0112), the optional-chain wrapper at `lower/expression-prop.ts:77-91`
and `lower/index-select.ts:46-60`. Each pass must handle each kind, and a table row is data.

#### CMP-D06. The four operator maps of `lower/expression/operators.ts`

`lower/expression/operators.ts:4-19`, `21-36`, `38-47`, `49-70`. Each switch maps a token to the
operators of one family with its own result type (`BinOp`, `LogOp`, `CmpOp`), and TypeScript checks
each one for the family. One table would lose that check.

#### CMP-D07. `typeKey(a) === typeKey(b)` in place of `typeEq` of `src/core/`

About 90 sites in `src/compiler/ts/` compare the logical key (`logicalTypeKey`,
`optional/registry.ts:27`). `typeEq` of `src/core/ir/types.ts:175` compares the physical key. The
front end needs the logical one for an optional value.

#### CMP-D08. The oracle of `issue-1261-differential/` and the tables of `growing-programs/`

`issue-1261-differential/oracle.ts` evaluates on its own, because a differential test must not
share code with its subject. `growing-programs/for.ts:45-58` and `growing-programs/element.ts:55-68`
are rows of expected values for different programs. Where these files stand is CMP-041.

### 4.4 Met on the way

These are outside the three questions. Each is one line.

- State at module level that outlives a compile: `structsHere` (`bindings.ts:46,217` and
  `module-vars.ts:103,169`), `recoveredUsesDropped` (`context.ts:140-144`), the three registry maps
  of CMP-023.
- A directory that imports its own facade: `lower/function/type-arguments.ts:9`,
  `structs/with-shapes.ts`, `written-annotation.ts` with `abstract-const.ts`.
- Long functions that the split of the files did not reach: `lowerSourceFunctions`
  (`lower/function.ts:182-1741`), `lowerCall` (`lower/expression-call.ts:116-835`), `lowerBinary`
  (`lower/expression.ts:369-880`), `reportAbstractDivisions` (`abstract-const.ts:852`, about 720
  lines), `linkProgram` (`link.ts`, about 1,070 lines), `kernelFace` (`host-face.ts:283-680`).
- Near-dead exports of `context.ts`: `defineCallee` (no caller outside tests), `resolveIr` (tests
  only).
- A dead branch: the last `if` of `stmt` in `definite.ts` returns the same value as the line after.
- A broad `catch`: `lower/second-name.ts:144-157` (CMP-033).
- `lower/statement/expression-statement.ts:13` imports `lower/control/for-update.ts`: the lowering
  of `i++` lives below `control/`.
- Two sentences that differ for one mistake: `m(1.0, n)` and `m(1.5, n)` (`implicit-parameters.ts:20`,
  CMP-002); `a = a & -1` on a `u32` says "got f32", and `a &= -1` says "needs a non-negative
  value" (`lower/statement/bitwise-assign.ts:140`).
- Comments that are no `Why:` comment and no marker: `lower/function.ts:1697,1699`, and the files of
  `remedies/`. They were not counted against `scripts/comment-baseline.json`.
- Small dead code: `lower/optional-values/sentences.ts:15-17` (two equal arms),
  `lower/expression/kindless-division.ts:390` (`edit(false)` runs twice),
  `lower/expression/operand-reads.ts:70-72` (`void node`).
- Exports with no reader outside their file, from the agent's list: `functionValueStructName`,
  `cellKindOf`, `heldMemberCalls`, `lowerHeldCall`, `refuseHeldCapture`, `holdsItself`, `fillOf`,
  `defaultFns`, `privateFieldsOf`, `keyedStructs`.
- `ts.createSourceFile(...)` with the same five arguments at `source-file.ts:221,412,512` and <!-- doc-refs: skip — the audit records the code of its date -->
  `link.ts:96`.

## 5. Not audited

Eleven read-only agents read `src/compiler/ts/` in one pass. Each agent reported what it read.
About 40,000 of the 73,635 non-test lines were read in full. The rest was outlined, searched or
compared by name only. A finding in this report rests on code that was read.

| Area                                                                                                                                                                       | Read in full                                                                                         | Not read in full                                                                                                                                                                                                                                                |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `abstract-const.ts`                                                                                                                                                        | all 3,716 lines                                                                                      |                                                                                                                                                                                                                                                                 |
| `abstract-const/` and the other files of number typing                                                                                                                     | about 2,400 lines                                                                                    | `reaching.ts`, `reading.ts`, `trip-count.ts`, `builtin-readings.ts`, `held-use.ts`, `i32-minimum.ts`; the bodies of `use-inference.ts`, `math-alias.ts`, `math-binding.ts`, `written-context.ts`, `local-numeric-inference.ts`, `numeric.ts`, `module-const.ts` |
| Files directly in `src/compiler/ts/`, names `a` to `h`                                                                                                                     | about 5,200 of 8,609 lines                                                                           | 20 small files, among them `builtin-names.ts`, `builtin-type-form.ts`, `generics.ts`, `host-docs.ts`, `host-exports.ts`, `host-resource.ts`, `host-types.ts`, `fallthrough.ts`                                                                                  |
| Files directly in `src/compiler/ts/`, names `i` to `z`                                                                                                                     | about 2,900 lines                                                                                    | `source-types.ts`, `stage-call.ts`, `stage-restrictions.ts`, `kernel-loops.ts`, `new-object.ts`, `storage-access.ts`, `specifier.ts`, `program-refusals.ts`, `overrides.ts`, most of `link.ts`, `type-map.ts`, `object-share.ts`, `mixins.ts`                   |
| `structs/`, `union/`, `tagged/`, `type-map/`, `optional/` and the small directories beside them                                                                            | about 3,300 lines                                                                                    | most of `structs/`; `union/binary.ts`, `call.ts`, `compound.ts`, `condition.ts`, `flow.ts`, `read.ts`, `switch.ts`, `writes.ts`; all of `type-map/`, `options-object/`, `class-names/`, `symbols/`, `module-vars/`                                              |
| `host-face/`, `function-values/`, `loop-bound/` and the small directories beside them                                                                                      | about 6,000 of 6,900 lines                                                                           | the tables of `growing-programs/`; `issue-1261-differential/oracle.ts:60-194`                                                                                                                                                                                   |
| Files directly in `lower/`                                                                                                                                                 | `function.ts`, `expression.ts`, `expression-call.ts:100-842`, and about 2,000 lines of 14 more files | `statement.ts`, `class-methods.ts`, `class-access.ts`, `optional-values.ts`, `control.ts`, `kernel-methods.ts`, `readonly-promise.ts`, `closures.ts` past line 140, `index-select.ts`, `collections.ts`                                                         |
| `lower/statement/`, `made-array/`, `function-signature/`, `control/`, `array-methods/`, `function/`, `array-constructor/`, `local-functions/`                              | about 3,400 of 9,200 lines                                                                           | most of `made-array/` and `function-signature/`; `statement/roots.ts`; `array-constructor/lower.ts`, `lowering.ts`                                                                                                                                              |
| `lower/class-methods/`, `expression-call/`, `expression/`, `optional-values/`, `class-access/`, `expression-array/`, `expression-prop/`, `expression-misc/`, `new-target/` | all 71 files, about 6,900 lines                                                                      |                                                                                                                                                                                                                                                                 |

Also not audited:

- The test files of `src/compiler/` (522 files, 120,427 lines). They were read only as pins.
- `src/core/` and every other directory of `src/`. They were read only to name an owner. The other
  audit has `src/core/`.
- Question C covered 10 fixes of the last three weeks. Not examined: `1591c31` and `2c4df32`
  (the `invariant` option on an entry parameter), the code of `option-value.ts`, and the part
  "an option written twice" of `02a7e28` at other places.
- Each "safe under the frozen test suite" is a reading. No cleanup ran against the tests.
- The pin inventory of each finding lists what a search found. It is not a proof that no other
  test holds the code.

## 6. Checks that did not run

| Check                                                                                            | Status                  | Reason                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------ | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `claude plugin install deep-refactor@anthropic-plugin-directory`                                 | not run, refused        | The permission check refused the command. The audit followed the method as the task states it, by hand.                                                                                                                                                                                                                                         |
| `npx -y jscpd@4 src/compiler ...`                                                                | not run, refused        | The permission check refused the command. No way around it was tried.                                                                                                                                                                                                                                                                           |
| `similarity-ts` (mizchi/similarity)                                                              | not run                 | It is the same class of command as the two that were refused, so no attempt was made.                                                                                                                                                                                                                                                           |
| A local scanner in place of the two                                                              | ran                     | A script of this session, not in the repository: windows of 8 lines with a common length threshold, once with exact lines and once with identifiers and literals replaced. Result: 57 exact pairs with 568 lines, 52 normalised pairs with 520 lines, in 528 files. It gives signal only, and it misses a duplicate whose lines were reordered. |
| Tint, and the compile gate (`bun run gate:compile`)                                              | not run                 | "Tint refuses this" in CMP-001 and CMP-006 is an inference from the WGSL rules.                                                                                                                                                                                                                                                                 |
| `scripts/szz.ts`                                                                                 | not run                 | The fixes for question C came from `git log --since="3 weeks ago" -- src/compiler` (140 commits that are no merge).                                                                                                                                                                                                                             |
| Type-aware lint                                                                                  | not run, by instruction | `eslint.config.mjs` did not change.                                                                                                                                                                                                                                                                                                             |
| The tests (`vitest`), the build, the lint                                                        | not run                 | The pull request adds one document.                                                                                                                                                                                                                                                                                                             |
| `bun run docs:impact`, `bun run docs:refs`, `bun run precommit`, `prettier --check` on this file | ran on 2026-12-07       | Each passed before each commit of this pull request.                                                                                                                                                                                                                                                                                            |

The reproductions of section 4.1 ran on 2026-12-07 at the audited commit with Bun and the
repository's own `compile` (`src/compiler/ts/compile.ts`) and `hostFace` (`src/compiler/ts/host-face.ts`).
The scripts are in the scratch directory of the session and are not part of the repository. Each
program is in the text of its finding.
