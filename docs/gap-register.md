# Gap register: refusals of forms TypeScript accepts

Status: draft, 2026-12-02. Baseline: `origin/main` at `d5e912ab`. Change record: `Change: none, documentation`.
Authority: OD-12 of `docs/owner-decisions.md` (PR #1887, open when this register was written).

OD-12 says that a refusal of a form TypeScript accepts stands only when a rule refuses it for the
program's meaning on the GPU, or an owner decision does, and the refusal cites it. This register
lists each refusal found, its class and its citation.

## 1. Method and what was run

1. Inventory of refusal sites (observed). A Haiku sub-agent read `src/compiler/ts/` and
   `src/language-service/`: 51 distinct `TS80xx` codes in use, 541 distinct (code, message
   template) rows from 647 creation sites. 53 sites are built by helpers and the tool could not
   resolve their text, so the row count is a lower bound for helper-built texts. The refusal tables
   of `docs/use-typeshade-surface.md` hold about 149 table rows (an upper bound: some rows state a
   capability).
2. Probe corpus (observed). 276 small `"use typeshade"` programs, each one TypeScript-valid form in
   a fragment-entry wrapper, were run through `bothHalves` of `src/testing/both-halves.ts`. 148
   probes produced a diagnostic in at least one half. Of these, about 25 are probe artifacts or
   forms that TypeScript itself refuses; they are dropped. The rest are the rows below.
3. Downstream scan (observed). `examples/` has no code bent around a refusal: its comments that say
   "by hand" or "not supported yet" describe a target's feature (`examples/gallery/packed-bytes`),
   not a refused TypeScript form. No downstream repository is attached to the session, so none was
   read.
4. Not run. The host view (a host calling an exported function) was not probed: every probe
   exercises `compile()` and the language service only. Counts of the inventory are tool output,
   not hand-checked. The probe corpus is not committed (see §5).

Rule 12.7 result: the halves agree on all but four probes.

| Probe | Compiler | Editor | Reading |
| --- | --- | --- | --- |
| `function dbl<T extends f32 \| vec2>(x: T): T { return x * 2. }` | accepts | `typescript 2322` | editor stricter: class (c), editor gap |
| `const [x, y, z] = vec3(1., 2., 3.)` | `TS8099` "An array pattern needs a fixed-length array" | `typescript 2488` | both refuse, texts differ |
| `f32(1n)` | `TS8099` | `typescript 2345` | both refuse, texts differ |
| `import type { Foo } from "./x"` | `TS8072` (no `readDocument` in the probe) | `TS8072` | probe artifact |

## 2. Classes

- (a) A rule refuses the form for its meaning on the GPU.
- (b) An owner decision refuses the form.
- (c) A gap: no rule or decision requires the refusal; the compiler or editor does not implement the
  form. Under OD-12 each (c) row is open work.
- Work: S (a desugaring or a table entry), M (a new lowering, one module), L (a design change across passes).
- Frequency rank is the author's estimate of how often a developer meets the form (1 = daily).

## 3. Class (c): gaps, grouped by theme and ranked

Both halves give the same answer on every row, unless a row says otherwise.

### 3.1 Types written inline (rank 1)

| Id | Form | TypeScript | TypeShade answer | Citation | Work | Recommendation |
| --- | --- | --- | --- | --- | --- | --- |
| G-01 | `function f(s: { w: f32, h: f32 })` (also return type, local, array element, generic argument, class field, constructor and method parameter, arrow parameter, uniform type; probes T01-T04, T09, T10, X07-X13, X20) | accepts | `TS8002` "An object type needs a name where a type stands" | Rule 6.9 lists three struct spellings and names no meaning on the GPU; OD-12, OD-3 | M | Synthesise one anonymous struct per structural shape. Amend Rule 6.9 first. |
| G-02 | `type A = B & { y: f32 }` (T08) | accepts | `TS8002` "An intersection is one value in every one of its types" | Rule 7.8 speaks of intersection of carriers (`f32 & vec3`), not of two object types | M | Merge the members into one struct; keep the refusal for carriers. |
| G-03 | `Readonly<S>`, `Partial<S>`, `Pick<S, "x">` (T25-T27) | accepts | `TS8002` "Unknown type" / "Type arguments are not supported yet" | none | M | `Readonly<S>` is `S`. `Partial` maps to optional fields (Rule 7.10). `Pick`, `Omit` build a struct. |
| G-04 | `type M = { [K in "x" \| "y"]: f32 }`, conditional type `T extends f32 ? ...` (T32, T33) | accepts | `TS8002` | none | L | Evaluate with TypeScript's checker, as the language service already has it, and lower the result. |
| G-05 | `readonly [f32, f32]` (T14) | accepts | `TS8002` | none | S | `readonly` on a tuple or array type is erased. |
| G-06 | `interface Box<T> { v: T }`, `type Box<T> = { v: T }` (T44, T45) | accepts | `TS8010` "a generic struct is written as a class" | surface §32; none for the GPU | M | Monomorphise as a generic class already is. |
| G-07 | `keyof typeof C`, `typeof s` as a type (T30, T31) | accepts | `TS8022` (follows G-08) | none | S after G-08 | Falls out of G-08. |

### 3.2 Object literals (rank 2)

| Id | Form | TypeScript | TypeShade answer | Citation | Work | Recommendation |
| --- | --- | --- | --- | --- | --- | --- |
| G-08 | `const C = { a: 1., b: 2. }` and `... as const` (D22, T34, X04) | accepts | `TS8022` "Object literal { a, b } does not match a known struct" | surface §16 takes the declared struct; no GPU reason | M | Infer an anonymous struct from the literal (OD-7 infers numbers the same way). |
| G-09 | `{ ["w"]: 1. }`, `{ f(x) {...} }`, `{ get v() {...} }`, `{ f: (x) => x }` (D19-D21, S74) | accepts | `TS8099` "Object literals must use identifier fields" / `TS8022` | none | S (computed constant key), M (methods) | Constant computed key: fold it. Methods follow G-26. |
| G-10 | `s["w"]` with a constant key (D23) | accepts | `TS8099` "A string has no GPU representation" | Rule 7.8 refuses a string as a value; a constant key is not a value | S | Read a constant string key as the field. |
| G-11 | `Object.keys / entries / assign / freeze`, `structuredClone` (S65-S68) | accepts | `TS8022` "Object is a type, not a value" | none for `freeze`, `assign`, `structuredClone` (a copy is Rule 8.8); keys and entries yield strings | S (`freeze`, `assign`, `structuredClone`) | `freeze`: identity. `assign`: field writes. `structuredClone`: copy. |

### 3.3 Parameters and destructuring (rank 3)

| Id | Form | TypeScript | TypeShade answer | Citation | Work | Recommendation |
| --- | --- | --- | --- | --- | --- | --- |
| G-12 | `function f({ w, h }: S)`, `function f([a, b]: [f32, f32])` (D06, D07, D12) | accepts | `TS8020` "Parameter must be a simple identifier" | none | S | Desugar to a parameter plus locals. |
| G-13 | `const { w, h = 5. } = s`, `const { w, ...rest } = s`, `const { p: { x } } = s` (D03-D05) | accepts | `TS8099` "A default in a pattern has no shader form", "A rest element has no shader form" | the message reasons ("every field is present") hold for a default; a rest object is a new struct (G-01) | S (default is dead code, nested pattern), M (rest) | Accept the pattern; a default on a non-optional field is a lint, not a refusal. |
| G-14 | `const [x, ...r] = a`, `const [x, y, z] = v` (vec3), `({ w: a, h: b } = s)` (D10, D13, D14) | accepts | `TS8099` | none | S | Desugar. A vector destructures by component. Editor message differs for the vector (`typescript 2488`). |
| G-15 | `function f(...xs: f32[])`, `[f32, ...f32[]]` (T22, X22) | accepts | `TS8020` "Rest parameter is not supported" | none; arity is known at each call | M | Monomorphise per call arity, as generics do (Rule 8.9). |
| G-16 | `function g(a: f32, b: f32 = a * 2.)` (S46) | accepts | `TS8020` "A default cannot read the parameter" | none | S | Evaluate the default at the call after earlier arguments. |

### 3.4 Arrays and lists (rank 4)

OD-10 says a dynamic array is supported and "not supported yet" is a refusal of the compiler, not of the design.

| Id | Form | TypeScript | TypeShade answer | Citation | Work | Recommendation |
| --- | --- | --- | --- | --- | --- | --- |
| G-17 | `const a: f32[] = [1., 2., 3.]`, `[]`, `P[]`, `class A { v: f32[] }` (T51, T56, C16, C27, A34) | accepts | `TS8002` "A list needs a fixed size to fill: write the size" | OD-10; Rule 7.5 names no reason | M | Take the length from the literal. For a growing array, see G-18. |
| G-18 | `a.filter(...)`, `slice`, `concat`, `push`, `pop`, `splice`, `flat`, `at(-1)`, `reverse`, `sort`, `toSorted` (A03, A10-A13, A16-A20, A25, A26, X15) | accepts | `TS8099` ".filter is not one of an array's methods here" | OD-10; surface §4 "JS Array / filter length change" is read against OD-10 | M (fixed-length results: `slice`, `concat`, `reverse`, `sort`, `at`), L (`push`, `filter`, `splice`) | Add the methods whose result length is a function of known lengths first. |
| G-19 | `function g(a: f32[])`, `Array<f32>`, `readonly f32[]`, `ReadonlyArray<f32>` (T52-T54, X14) | accepts | `TS8020` "A parameter that holds an array with no size is not supported yet" | the text says "not supported yet"; OD-10 | M | Monomorphise per call length. |
| G-20 | `f32[][]`, `array<array<f32, 2>, 2>` (T55, S50, X16, A33) | accepts | `TS8099` "an array of arrays, which the compiler does not flatten yet" | the text says "does not ... yet"; OD-9 | M | Flatten in the backend (row * width + column). |
| G-21 | `for (const v of [1., 2.])`, `.map` on a literal in a loop (X23) | accepts | `TS8099` "A list takes its type from the position it is written in" | surface §18 | S | Give the literal the type of its elements here. |
| G-22 | `[...a, 3.]`, `[...a]`, `f(...a)`, `Math.max(...a)` (D16, D17, A22, A27) | accepts | `TS8013` "Spread is a JS runtime operation" | none; for a fixed-length array the spread is known at compile time | S | Expand at compile time for fixed lengths. |
| G-23 | `a.length = 2` (A32) | accepts | `TS8018` | follows G-18 | L | Only with growable arrays. |
| G-24 | `new Map<i32, f32>()`, `new Set<i32>()` as a local (A29, A30) | accepts | `TS8035` "Map is a type, not a value" | Rule 2.1(b) allows them as a kernel parameter only | L | Keep open; low frequency in shader code. |

### 3.5 Statements and operators (rank 5)

| Id | Form | TypeScript | TypeShade answer | Citation | Work | Recommendation |
| --- | --- | --- | --- | --- | --- | --- |
| G-25 | `label: for (...)`, `break label`, `continue label`, a labelled block (S01, S30, S75) | accepts | `TS8099` "the IR has no label" | OD-9 (a target without the construct is no reason); the text names the IR | M | Lower with a flag or a loop split, as OD-9 allows. |
| G-26 | `do { } while (c)` (S09) | accepts | `TS8099` "the IR has one loop shape" | OD-9; the text names the IR | S | `for (let first = true; first \|\| c; first = false)`. |
| G-27 | `switch` case that falls through (X01) | accepts | `TS8017` "falls through" | Rule 7.2: WGSL's `switch` never falls through; TypeScript's meaning is defined (Rule 1.3) | S | Duplicate the shared body, which the message already suggests. |
| G-28 | `(a = 1., a + 2.)`, `if ((a = 3) > 2)`, `a[i++]`, `a **= 3.`, `b \|\|= true`, `c &&= false`, `a >>> 1` (S18, S31, S23, S21, D26, S71) | accepts | `TS8099` "Unsupported binary operator", "++/-- is a statement, not a value", "Unsupported expression statement" | none (`>>>`: Rule 7.8 gives a meaning reason for the cast; see §4, item B-4) | S each | Hoist the side effect into a statement before the use. |
| G-29 | `for (const k in s)`, `for (const [i, v] of a.entries())` (S07, S08) | accepts | `TS8013`, `TS8008` | none; the keys of a struct are known at compile time | S (`entries`), M (`in`) | Unroll. |
| G-30 | `?.` before a call, `a?.f()` (X19) | accepts | `TS8099` "tests a function value" | none for a method of a class instance | S | Test the object, then call. |
| G-31 | `new A()` as a statement (C35) | accepts | `TS8099` "Unsupported expression statement" | none | S | Evaluate the constructor for its effects. |

### 3.6 Functions as values (rank 6)

| Id | Form | TypeScript | TypeShade answer | Citation | Work | Recommendation |
| --- | --- | --- | --- | --- | --- | --- |
| G-32 | a function returned from a function, stored in an array or chosen by `?:`, an IIFE, a method passed as a callback (S40, S42, S43, S44, C19) | accepts | `TS8099` "a shader has no function values" / `TS8004` | Rule 8.17, 8.18, surface §4; the reason given is the target, which OD-9 and OD-12 do not accept | L | Defunctionalise: a closure is a struct, a call is a tag and a branch (OD-9 names "a tag and a branch"). The owner decides (§4, item B-1). |
| G-33 | `interface I { f(): f32 }` used as a value type, `{ f() {...} }` object literal with a method (C30, C31) | accepts | `TS8010` "a contract a class implements and not a value" | surface §26 | L | Same as G-32. |
| G-34 | `const A = class { }` (C17); `class A { static { } }` (C07); computed method name (C21) | accepts | `TS8099`, `TS8035`, `TS8010` | none | S-M | Lower as a named class; run a static block at module build time; fold the key. |
| G-35 | `class A { id<T>(x: T): T }` called as `a.id(1.)` (C23) | accepts | `TS8003` "Argument 1 type mismatch" | Rule 8.9 says generic methods compile per type set | M | Fix the type argument inference of a generic method. Wrong text: the refusal is a gap, the message says mismatch. |

### 3.7 Library names and spellings (rank 7)

| Id | Form | TypeScript | TypeShade answer | Citation | Work | Recommendation |
| --- | --- | --- | --- | --- | --- | --- |
| G-36 | `Math.max(a, b, c)` (S58) | accepts | `TS8019` "Math.max expects 2 argument(s), got 3" | none | S | Fold into nested calls. Same for `min`. |
| G-37 | `Infinity`, `Number.EPSILON`, `Number.MAX_VALUE`, `isNaN(x)`, `Number.isNaN` (S54-S56) | accepts | `TS8022`, `TS8004` | none; each has a value or a bit test | S | Constants and a bit test. |
| G-38 | `Number(x)`, `Boolean(x)` (X25, X34) | accepts | `TS8004` "is a type, not a value" | the message already names `f32(x)`, `bool(x)` | S | Accept `Number(x)` as an inferred conversion, `Boolean(x)` as `bool(x)`. |
| G-39 | `Array.isArray(a)` (A23) | accepts | `TS8022` | none; the answer is static | S | Fold to `true`/`false`. |
| G-40 | `enum E { A = "a" }` (T61) | accepts | `TS8003` "string value, which no GPU type holds" | a string-literal union already is a key type (surface §28, change 0081) | S-M | Treat a string enum as a key type. |
| G-41 | `Math.random()` (S60) | accepts | `TS8019` | `random(seed)` exists (surface §55) | S | Refuse with a pointer, or leave: no seed, no meaning (see A-9). |
| G-42 | editor: generic with `extends` constraint doing arithmetic (T42) | accepts (TypeScript flags it) | editor `typescript 2322`, compiler accepts | Rule 12.7 | M | Make the ambient `f32 \| vec2` constraint arithmetic-compatible in the editor. |

## 4. Class (b): owner decisions applied too widely, for the owner

Items B-1 to B-4 are refusals whose stated reason is a target limit or a small-language argument. The owner decides each; this register recommends nothing against an entry.

| Id | Form | Refusal | Entry or rule it rests on | Does it require the refusal? |
| --- | --- | --- | --- | --- |
| B-1 | function values (G-32) | `TS8099` "a shader has no function values" | Rule 8.17, 8.18; OD-3 ("the language stays small") is the nearest entry | No entry requires it. OD-9 lists "a tag and a branch" as an allowed rewrite. Decision for the owner: is defunctionalisation wanted? |
| B-2 | `d: A = new B()`, `A[]` holding subclasses (C15, C16) | `TS8003` "a name typed as the base cannot hold a derived value" | surface §28 "no runtime type tags, downcasts or general dispatch"; Rule 8.9 "method dispatch must be static" | Rule 8.9 is a rule, not an entry. OD-9 allows a tag and a branch. The owner decides whether Rule 8.9 stays. |
| B-3 | `type N = f32 \| i32`, `x: f32 \| vec3` (T58) | `TS8002` "a value has exactly one type" | Rule 7.8 | OD-9 allows a tag and a branch, which is how `T \| undefined` already works (Rule 7.10). The owner decides. |
| B-4 | `number` and `boolean` as written types (probe: T64 neighbours; Rule 4.6) | `TS8002` | Rule 4.6; OD-7 ("a number's type is inferred from its uses; there is no default type to learn") | OD-7 does not require the refusal. The compiler could take `number` as "inferred" in a declaration. Decision for the owner. |
| B-5 | a decorator that no library declares (`@entity`) | `TS8028` | Rule 6.7; OD-8 reverses it | Already owner-decided to accept (OD-8); open work, a proposal changes Rule 6.7. Class (c) by OD-8. |

## 5. Class (a): refusals that stand

Each rests on a rule that names the program's meaning on the GPU. Rows are condensed to forms.

| Id | Form | TypeShade answer | Citation |
| --- | --- | --- | --- |
| A-1 | string value, template literal, `'lo' \| 1`, string comparison, `join`, `parseFloat` (T..., S62, S69, A15, S61) | `TS8099`, `TS8013`, `TS8002` | Rule 7.8, 4.5: no GPU representation |
| A-2 | `try`/`catch`/`throw`, `async`, generator, iterable class (S33-S36, C32) | `TS8013`, `TS8035` | surface §28: no exception path, no event loop, no suspension |
| A-3 | `typeof x`, `"w" in o`, `o instanceof A`, `void`, `delete` (S24-S28) | `TS8099` | Rule 7.8: the answer is fixed by the type |
| A-4 | `[f32, vec3]` mixed tuple, `symbol`, `f32 & vec3` | `TS8002` | Rule 7.8 |
| A-5 | `Record<string, f32>`, index signature, `d["a"] = 1.` (T29, A31) | `TS8010`, `TS8002` | a key set unknown at compile time has no layout |
| A-6 | recursion (S45) | `TS8031` | surface §4, Rule 8.4 (WGSL: no call stack). Note: bounded recursion could be unrolled; see §6 question Q-1 |
| A-7 | `declare function ext(...)` (T63) | `TS8020` | no body, no code |
| A-8 | bigint literal (T69) | `TS8099` | no GPU 64-bit integer |
| A-9 | `Math.random()`, `Date`, `window`, `fetch` | `TS8019`, `TS8022`, `TS8004` | Rule 2.1: no source for the name; random needs a seed |
| A-10 | array holes `[1., , 3.]`, `a.length =` on a fixed array | `TS8099`, `TS8018` | a hole has no value |

## 6. Questions for the owner

1. Q-1 (action: decide). Is bounded recursion to be unrolled by the compiler (OD-9) or refused for good (Rule 8.4)? Reason: the refusal text says WGSL has no stack, which OD-9 rejects as a reason. Risk: unrolling needs a depth bound the author must state. Reversible: yes.
2. Q-2 (action: decide B-1, B-2, B-3 together). Is defunctionalisation (a tag and a branch) accepted as the compiler's answer to function values, a base-typed value that holds a subclass, and a union of GPU types? Reason: three refusals share one lowering. Risk: L work, new IR node. Reversible: yes, before any code.
3. Q-3 (action: decide B-4). Is `number` accepted as "type inferred from uses" (OD-7)? Reason: TypeScript developers write `number` first.

## 7. Proposed ratchet

Add `src/gap-register-ratchet.test.ts` and `scripts/gap-register-baseline.json` in a separate pull request.

1. The baseline lists the class-(c) ids with one probe source each (the sources of this register's probes) and the code each probe is refused with.
2. The test runs each source through `bothHalves` and asserts the listed code from both halves (`bothRefuse`), per CLAUDE.md "A test reads both halves".
3. A probe that is now accepted fails the test until the id leaves the baseline; the author then adds a `bothTake` test beside the fix.
4. A new id may not enter the baseline except in a pull request that changes `docs/gap-register.md`, and `docs/owner-decisions.md` must be cited for it. This keeps the baseline from growing, as `scripts/comment-baseline.json` does.
5. Each row of this register must name its probe ids, and the test fails if a class-(c) row has none.

The probe corpus (276 programs) is in the author's worktree only. The ratchet pull request is the place to commit it, because a test file must satisfy `scripts/file-size-policy.test.ts` and `src/both-halves-policy.test.ts`.
