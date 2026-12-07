# Audit of `src/compiler/`: duplication, re-implementation and repeated defect patterns

- Date: 2026-12-07.
- Audited commit: `c0f2e472a520184cf99aa97c43905418fc69ed73` (`origin/main`).
- Scope: `src/compiler/` (the `"use typeshade"` front end, `src/compiler/ts/`). `src/core/` is the
  subject of another audit and is read here only to name an existing owner.
- Status: in progress. This file changes no code and no test.

## 1. Verdict

To be written when the ledger is complete.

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

| ID      | Q    | Finding                                                                          | Classification                   | Effort | Fits                 | Status                                            |
| ------- | ---- | -------------------------------------------------------------------------------- | -------------------------------- | ------ | -------------------- | ------------------------------------------------- |
| CMP-001 | C    | `zeroExprOf` builds the zero of a `bool` vector from `u32` literals              | defect, reproduced               | S      | BF                   | Proposed                                          |
| CMP-003 | A, C | The scope binding of a module constant is built twice, one field differs         | suspected defect, not reproduced | S      | BF or IC             | Proposed                                          |
| CMP-004 | B, C | Three scope lookups named `declarationOf` with different completeness            | suspected defect, not reproduced | M      | BF or IC             | Proposed                                          |
| CMP-010 | A    | `definite.ts` is a fork of the control-flow walk of `narrowing.ts`               | measured waste                   | L      | IC                   | Proposed                                          |
| CMP-011 | A, B | Four builders of a zero expression                                               | measured waste                   | M      | IC                   | Proposed                                          |
| CMP-012 | B    | Float constant arithmetic is written in five folders                             | measured waste                   | L      | IC                   | Proposed                                          |
| CMP-013 | B    | The `pushDiag` wrapper is declared again in 16 places                            | safe under the frozen test suite | S      | IC                   | Proposed                                          |
| CMP-014 | B    | A parenthesis stripper is defined 24 times and written inline 39 times           | measured waste                   | M      | IC                   | Proposed                                          |
| CMP-015 | A    | `fileFunctionCalled` is an exact copy of `fileFunction`                          | safe under the frozen test suite | S      | IC                   | Proposed                                          |
| CMP-016 | A    | `writtenTarget` is copied verbatim                                               | safe under the frozen test suite | S      | IC                   | Proposed                                          |
| CMP-017 | A    | `lower/function.ts` holds near-copies of two helpers of `lower/function/`        | measured waste                   | M      | IC                   | Proposed                                          |
| CMP-018 | A    | `lower/array-methods.ts` and `array-methods/value-methods.ts` share three blocks | measured waste                   | S      | IC                   | Proposed                                          |
| CMP-019 | A, B | A counted `for` loop is built by hand in six places                              | measured waste                   | M      | IC                   | Proposed                                          |
| CMP-020 | A    | Compound assignment: two operator tables, a shared prelude, five refusals        | measured waste                   | M      | IC                   | Proposed                                          |
| CMP-021 | A    | The four WGSL variants of a kernel are emitted in three places                   | safe under the frozen test suite | S      | IC                   | Proposed                                          |
| CMP-022 | A    | "Test the tag against a set of tags" is built four times                         | safe under the frozen test suite | M      | IC                   | Proposed                                          |
| CMP-023 | A    | Three struct registries share one skeleton and one name mangler                  | measured waste                   | M      | IC                   | Proposed                                          |
| CMP-024 | A, B | "Find a type inside a struct or array" is written nine times                     | measured waste                   | M      | IC                   | Proposed                                          |
| CMP-025 | B    | The fresh-name loop is written 19 times and has no owner                         | measured waste                   | S      | IC                   | Proposed                                          |
| CMP-026 | A    | Helpers and operator sets of `abstract-const.ts` exist again in its directory    | measured waste                   | S      | IC                   | Proposed                                          |
| CMP-027 | A, B | Small predicates and constants copied beside an owner                            | safe under the frozen test suite | S      | IC                   | Proposed                                          |
| CMP-028 | B    | The walk over the names of a binding pattern is written six times                | safe under the frozen test suite | M      | IC                   | Proposed                                          |
| CMP-029 | B    | A memo per source file is written by hand in 55 places                           | measured waste                   | M      | IC                   | Proposed                                          |
| CMP-030 | A, B | Five walkers of the ancestors of a class                                         | blocked by pins                  | M      | IC                   | Proposed                                          |
| CMP-031 | A, B | The walk over nested namespaces is repeated beside its owner                     | measured waste                   | M      | IC                   | Proposed                                          |
| CMP-032 | B    | A deep walk over IR statements is written again in `made-array/`                 | measured waste                   | S      | IC                   | Proposed                                          |
| CMP-033 | A    | "Define, catch, report a duplicate symbol" is written four times                 | safe under the frozen test suite | S      | IC                   | Proposed                                          |
| CMP-034 | A    | Ten small repeats inside one file                                                | safe under the frozen test suite | S each | IC                   | Proposed                                          |
| CMP-035 | A    | The arity sentence of a built-in call has three wordings in 16 places            | blocked by pins                  | M      | BF (OD-14, change 3) | Proposed                                          |
| CMP-D01 | A    | `argType` and `resultType` of `host-view.ts`                                     | deliberate                       |        |                      | Deliberate — do not fix                           |
| CMP-D02 | A    | The layouts of a union, an optional value and a function value                   | deliberate                       |        |                      | Deliberate — do not fix                           |
| CMP-D03 | B    | Constant evaluators over syntax next to folders over the IR                      | deliberate                       |        |                      | Deliberate — do not fix                           |
| CMP-D04 | A    | Predicates with one name and different members (`isPlace`, `isHandle`)           | deliberate                       |        |                      | Deliberate — do not fix                           |
| CMP-D05 | A    | Switches over IR kinds and tables of rows                                        | deliberate                       |        |                      | Deliberate — do not fix                           |
| CMP-R01 | A    | `array-methods/value-refusals.ts` 9-18 against 28-37                             | not a duplicate                  |        |                      | Rejected: only the parameter lists are equal      |
| CMP-R02 | A    | A facade that holds a stale copy of code moved to its directory                  | not found                        |        |                      | Rejected: both copies are live (CMP-017, CMP-018) |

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
- A second gap in the same function: it has no `mat` arm. For a subclass with a matrix field it
  returns `undefined`, and the caller builds no conversion. This case was read and not run.
- Which half the tests read: no test imports `zeroExprOf`. The tests of `tagged/` hold `f32` and
  integer fields only.
- Behaviour that must survive: `undefined` for a runtime-sized array; a fixed array goes through
  `zeroArrayOf` (`large-zero/marker.ts:29`).
- Canonical owner: `optional/values.ts:11` (`zeroOfInner`), which handles `bool` vectors, `f64` and
  matrices. See CMP-011.
- Pins: `optional-representation.test.ts` holds `zeroOfInner`. No API surface. No baseline.
- Fits: a bug fix (`Change: none, <rule>`), with a both-halves test and one Tint measurement.

#### CMP-003. The scope binding of a module constant is built twice, and one field differs

- Question: A, possibly C. Classification: suspected defect, not reproduced. Effort: S.
- Sites: `module-vars.ts:173-186` and `lower/function.ts:1900-1913`.
- Evidence: the local scanner (section 6) found 9 equal lines at `module-vars.ts:175-183` and
  `lower/function.ts:1903-1911`. `grep -rn "moduleAbstractConst(sourceFile, c.name)" src` gives 4
  lines, two in each block.
- Difference: `lower/function.ts` spreads `valueExprBinding(c)`
  (`lower/expression-array/list-values.ts:20`), which also sets `inferred` for a list constant.
  `module-vars.ts:184` builds `{ valueExpr }` inline and sets no `inferred`.
- Lead: the initializer of a module variable that reads a constant array sees a binding with no
  `inferred`. No program showed a difference: one attempt failed on its own syntax.
- Canonical owner: one `moduleConstBinding(c, scope, sourceFile)` that both sites call.
- Pins: `module-vars.ts` (639) and `lower/function.ts` (2345) are in
  `scripts/file-size-baseline.json`.
- Fits: internal cleanup if a test shows no difference; a bug fix if a test shows one.

#### CMP-004. Three scope lookups named `declarationOf` with different completeness

- Question: B, possibly C. Classification: suspected defect, not reproduced. Effort: M.
- Sites: `abstract-const.ts:1324-1345`, `abstract-const/bit-origin.ts:27-45`,
  `lower/closures.ts:55-95`. A fourth, `options-object/declared.ts:27`, was not read.
- Difference: the two copies of `abstract-const` visit only parameters and the variable statements
  of a block or a file before the position. `lower/closures.ts` also visits a `for` initializer, a
  `catch` variable, a `case` block, a destructuring pattern and the name of a function expression.
- Lead: in `let a = 1 << 31; for (let a = 0; a < 4; a++) { a / 2; }` the copies of `abstract-const`
  find the outer `a`. No program ran.
- Canonical owner: `lower/closures.ts:55`. First add a test that pins the rule `st.pos >= at.pos`
  and a shadowed name.
- Pins: `abstract-const.test.ts`, `use-inference.test.ts`, `remedy-lines.test.ts`. The file
  `abstract-const.ts` (3716) is in the file-size baseline.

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

#### CMP-015. `fileFunctionCalled` is an exact copy of `fileFunction`

- Question: A. Classification: safe under the frozen test suite. Effort: S.
- Sites: `lower/references.ts:31-59` and `object-reference/places.ts:72-100`.
- Evidence:
  `diff <(sed -n 73,99p src/compiler/ts/object-reference/places.ts) <(sed -n 32,58p src/compiler/ts/lower/references.ts) | wc -l`
  gives 0.
- Both are live. `fileFunction` has 16 call sites in 9 files. `fileFunctionCalled` has one, at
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
- Sites: `abstract-const.ts:1324-1356` (`declarationOf`, `functionNamed`) and `1370-1382`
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
- `ts.createSourceFile(...)` with the same five arguments at `source-file.ts:221,412,512` and
  `link.ts:96`.

## 5. Not audited

To be written.

## 6. Checks that did not run

To be written.
