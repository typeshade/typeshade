---
id: '0221'
title: A program compares two functions with `===`, as JavaScript does
status: implemented
rules:
  - '8.17'
surface:
  - 4
  - 14
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The functions guide, en and ko, says that `===` tells whether two names are one function. Search the guide for "comparing function values". Record 0221 in compiler-changes.md when the pin moves.
  - repo: vscode-typeshade
    what: Search the hover and diagnostic tests and the skill for "comparing function values". Not read in this draft. Record 0221 in compiler-changes.md when the pin moves.
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0221`, `status: implemented`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                       |
| Date and attribution          | Drafted 2026-12-28 UTC by a Claude agent. The agent asked the owner whether to write a proposal that lets `===` compare named functions and the constants that hold them, with JavaScript's meaning. The owner answered "네". That answer asked for this text. It does not approve the design. |
| Applicability / Effectivity   | The front end: `src/compiler/ts/function-values/`, `src/compiler/ts/lower/operator-kinds.ts` and the editor, which reads the same front end. All targets: WGSL, GLSL ES 3.00 and the CPU tiers. No release version is assigned.                                                                |
| Review baseline               | `main` at `87313c7dc6e99810cb380b15050d5b869e8d836b`. Each measurement below ran at that commit with Bun 1.5.0, on both halves (`src/testing/both-halves.ts`).                                                                                                                                 |
| Review and revision authority | The pull request that holds this file. Git records the revisions. The owner's answer and the merge record the decision.                                                                                                                                                                        |

## What changes

```ts
type F = (a: f32) => f32;
function f(a: f32): f32 { return a; }
function h(a: f32): f32 { return a; }
const g = f;

g === f; // true: one function with two names
f === h; // false: two functions, though the bodies are equal
```

- **Before:** `TS8002 Cannot === (p1: f32) => f32: comparing function values is not supported yet (change 0162: …)`.
- **After:** the program compiles, and each comparison has the value that JavaScript gives.

A choice at run time works too:

```ts
const step = u.x > 0. ? f : h;
return step === f ? red : blue;
```

**D1. The meaning is JavaScript's.** Two values are equal when they are one function. The text of
the function does not count. `!==` is the negation. For two functions, `==` and `!=` mean the same
as `===` and `!==` (Rule 7.1).

**D2. The compiler compares the written function, not the tag.** A function value is a tag
(change 0162), and one written function can have several tags. On `main`, `const w1: F2 = f; const w2: F2 = f;`
gives `f` two tags in the type `F2`, which passes one argument more than `f` takes. `S.m` and `V.m` have two tags where `V`
inherits `m`. The comparison therefore reads the function that the author wrote behind each tag:

- A function that the compiler makes to forward a call stands for the function it calls. Where it forwards to
  a value that is known only at run time, the comparison reads that value.
- A static method that a class inherits is the one of the class that declares it.
- A generic function is one function, whatever its type arguments are.
- A function that is compiled in several copies (Rule 8.18) is one function.

The types of the two sides may differ. `g === f` is true for `const g: F2 = f`. Two functions that have
nothing in common give false, as in JavaScript.

**D3. A function that a body makes.** JavaScript makes a new function each time it evaluates an
arrow function or a nested `function`:

```ts
function make(): F { return (a) => a * 2.; }
make() === make(); // false in JavaScript
```

The value does not tell which evaluation made it, so two such values cannot be told apart. The rule is:

**A comparison is refused where both sides may hold the same function that a body makes.** Each other
comparison is taken.

What a side may hold:

1. A name of a function, a static method, a constant or a `const` local that names one, and a parameter in the
   copy that Rule 8.18 compiles for one function: that function only.
2. Any other expression: each function that a value of its type holds somewhere in the program.

So `g === f` with `f` declared at the top is always taken, whatever `g` holds. `s === t`
with two values chosen at run time is taken when no value of that type is a function that a body makes. An arrow
function elsewhere in the program can therefore refuse `s === t`. It cannot refuse `g === f`.

The refusal is `TS8002`, "not supported yet", and it names the function that causes it. No comparison gives
a wrong value.

`Cannot === F: both sides may be the arrow function in "make", and JavaScript makes a new function each time "make" runs. Comparing two of those is not supported yet (change 0221). Compare with a function declared at the top of the file.`

These functions are made once, so they are not in this rule: a function at the top of a file or of a
namespace, also an imported one; a static method; a function written on a constant or in an
array or an object at the top (change 0214); and a function on a static field.

**D4. An optional function.** Rule 7.10 holds as for each other optional. `g === f` is false where `g` is absent.
Two values that are both `undefined` are equal. `null === undefined` is false, and `null == undefined` is true.

**The cost in the shader.** A comparison of two functions that the compiler knows is a constant. A
comparison with a value is one comparison of two `u32` where each function has one tag. Where one function has several tags, or
a side forwards to a value, the comparison first reads which function it is, with a branch on the tag. A
function that a program only compares with adds no case to the `switch` of a call.

### Excluded

Each form here that TypeScript accepts is a gap. It stays open work under OD-12. This proposal
does not decide to refuse it.

- Two functions that a body makes (D3). They need an identity for each evaluation, such as a counter in
  the value. That grows each function value of the program, so it needs its own measurement.
- Two methods that are read from objects: `s.m === t.m`, also where a constant holds one (`const x: F = s.m`). JavaScript
  answers true for two objects of one class, since the method is one function. A held method of
  TypeShade also holds its object. D3 refuses it as it refuses a function that a body makes.
- `gs.includes(f)`, `gs.indexOf(f)`, `gs.lastIndexOf(f)`, `Object.is(g, f)` and `switch (g) { case f: … }`. Each asks the
  same question as `===`. They can follow with the same test.
- `===` of two objects or two arrays (change 0142, stage 2).
- A built-in function as a value (`g === sin`): `sin` is no function value today (`TS8022`).

## Why

Change 0162 made a function a value, and it left the comparison open: "the identity of a closure
has no value form here". That is true of a function that a body makes. It is not true of a function
that the program makes once, and those are the common case: a table of named functions, and a test
of which one is chosen.

The author's way around it today is a number beside each function, which the author keeps in step by hand.

**What `main` does today.** 42 forms were measured. JavaScript ran the same text.

| Form                                                                            | JavaScript   | `main`                                                               |
| ------------------------------------------------------------------------------- | ------------ | -------------------------------------------------------------------- |
| `f === f`, `g === f` with `const g = f` in a body or at the top                 | true         | `TS8002`                                                             |
| `f === h`, two arrow functions at the top                                       | false        | `TS8002`                                                             |
| `g === f` with `g` chosen by `?:` or assigned by an `if`                        | by the value | `TS8002`                                                             |
| `gs[1] === h`, `o.g === h`                                                      | true         | `TS8002`                                                             |
| `S.m === S.m`, and `U.m === S.m` with `U` a class that inherits `m`             | true         | `TS8002`                                                             |
| `p === f` with `p` a parameter, also `p?: F`                                    | by the value | `TS8002`                                                             |
| `g === f` with `g` a `F \| undefined`                                           | by the value | `TS8003 … WGSL has no equality on a struct`                          |
| `g === f` with `g` of a type that passes two arguments and `f` of one parameter | true         | `TS8003`, types must match                                           |
| `make() === make()`                                                             | false        | `TS8002`                                                             |
| `g === undefined`                                                               | by the value | compiles, and stays                                                  |
| `g == f` with `const g = f`                                                     | true         | **compiles to text that is not valid**, and the CPU tier gives false |

The last row is a fault, not a design. The refusal reads `===` and `!==` only, so `==` emits
`_cse0 == _cse0` on two structs, and WGSL has no equality on a struct. `a == b` on two objects has the
same fault. Its fix rests on Rule 7.1 and needs no proposal, so it goes in a pull request of its own (#3290). After that fix
`==` is refused as `===` is, until this proposal is implemented.

**Alternatives.**

- Compare the tags alone. `make() === make()` would be true, and `w1 === w2` in D2 would be false. A wrong
  value with no word goes against OD-13.
- Refuse each comparison in a program that has a function made in a body. An unrelated arrow
  function would then break `g === f`. D3 avoids that.
- Two functions are equal when their text is equal. JavaScript does not say so (OD-13).
- Keep the refusal. OD-12 excludes it.

## Owner's decisions

- OD-12: a form that TypeScript accepts is not refused because the compiler does not implement it.
- OD-13: a form with one meaning is read, and nothing is read in a way that is not its meaning. D3 rests on it.
- OD-5: an object is passed as JavaScript passes it. A function that is handed on stays the same function.
- OD-9: WGSL has no function value, and the compiler provides the comparison.

This proposal reverses no entry. It adds no author-facing name.

## Why the compiler cannot do it

The proposal adds no name and no code. It changes what a refused operator means, so it changes Rule 8.17
and needs a proposal. The work is the compiler's.

## What it touches

- **Rule 8.17:** the sentence that refuses `===` and `!==` of two function values gives way to D1 to D4.
- **Rule 7.10:** not changed. D4 applies it.
- **Surface §4:** the row on a function held in a variable names the case that stays refused.
- **Surface §14:** a paragraph on the comparison, with the example above.
- **The record of 0162:** its row on `===` names this change.

Evidence that the implementation owes:

1. Both halves take each form of D1 to D4 (`bothTake`), and refuse the case of D3 with the text above (`bothRefuse`).
2. Both CPU tiers give the value that the same text gives as JavaScript, over generated programs that mix the forms.
3. Tint and WebGL2 accept the WGSL and the GLSL of each such program.
4. A comparison with a function adds no case to the `switch` of a call.
5. The answer does not change when a function is imported under another name, is inherited, or is
   compiled in several copies (Rule 8.18, a generic function, a function of fewer parameters).
6. A program that compiles today emits the same shader.

### Draft impact estimate

- Compatibility: each program affected is refused today, or emits text that Tint refuses.
- Editor: it reads the same front end. No projection change is expected; this is an inference.
- Bundle: the browser runtime does not import these files, so no budget should move. `bun run gate:boundary` decides.
- Duration: unknown. Cost: one implementing session, 8 to 16 US dollars by the 15.65 dollars that the session of change 0214 took. The review costs more on top.
- Risk: the compiler makes several functions of one written function, in more places than the ones of D2. A
  place that the implementation misses gives false for one function. Point 5 of the evidence covers it, and it needs generated programs.

### Independent review record

A second agent, which did not write this text, reviewed commit `cafe545a8` on 2026-12-28 and argued against
it. The author measured findings 1, 3 and 7 again before the answer.

| Finding                                                                                                                              | Answer                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| 1. A value of fewer parameters that is known at run time is wrapped, and the wrapper has a tag of its own. `w === f` would be false. | Fixed: D2 compares the written function and reads through the wrapper.    |
| 2. Two such wrappers share one tag. `w1 === w2` would be true for two functions.                                                     | Fixed by D2.                                                              |
| 3. One function has several tags: two constants of one function, an inherited static method, a method read twice.                    | Fixed: D2 names the cases. A method read from an object is in "Excluded". |
| 4. "Two absent values are equal" contradicts Rule 7.10 for `null` and `undefined`.                                                   | Fixed: D4 follows Rule 7.10.                                              |
| 5. Two values of different types, both known only at run time, stayed refused with no word in "Excluded".                            | Fixed: D2 takes them.                                                     |
| 6. "Known at compile time" had no definition, and an unrelated arrow function can refuse `s === t`.                                  | Fixed: D3 lists what a side may hold and states that cost.                |
| 7. `Object.is`, `lastIndexOf` and a constant that holds a method were in neither list.                                               | Fixed: "Excluded" names them.                                             |
| 8. A static method of a class that a body declares would be made on each call.                                                       | No change: such a class is refused today (`TS8099`).                      |
| 9. An optional declared as `F \| undefined` gives `TS8003` today, not `TS8002`.                                                      | Fixed in the table.                                                       |

The review did not check imports, namespaces, recursion, Tint or WebGL2.

### Approval and plan record

On 2026-12-28 the orchestrating session showed the owner the example before and after, what stays
refused, the cost and the risk. It said that the text was corrected after its independent review and not
reviewed again. It asked whether to approve this scope, and to start the implementation in a new session
after the merge. The owner answered: "승인".

- Approved scope: D1 to D4, at the text of commit `fde950384`. The commit that records this approval
  changes the status and this record only.
- Responsibility: one implementing session works, and the orchestrating session reviews and merges.
- Milestone: none is assigned. The expected cost of the implementing session is 8 to 16 US dollars.

### Configuration and validation record

**Delivered** (pull request #3299, head `74eab8824`, merged on 2026-12-28 as `31abf0bfe`): D1 to D4. Bun 1.5.0. One Claude Code child session
wrote the implementation, at an estimated cost of 15.15 US dollars. The orchestrating session read the diff, and it and its
sub-agents wrote the fixes of the reviews. Three independent review rounds ran, and the last one checked the fixes of the second.

- D1 and D2: `function-values/identity/origin.ts` keeps, on each lowered function, the node that the author wrote, and `members.ts` records what each tag of a function type stands for. `number-of.ts` gives the number of the written function, through the wrappers. `equality.ts` writes the comparison: a constant, one `u32` comparison, or a helper with a `switch` on the tag.
- D1, names: `written-side.ts` and `nearest.ts` find the function that a name or a member reads; `constant-side.ts` does it in a module constant and a static field.
- D3: `made.ts` says which functions a body makes. A tag with no record counts as one, so a missed place refuses and gives no wrong value.
- D4: `lower/optional-values/equality.ts` compares optional functions, and `in-order.ts` keeps the order of evaluation where a side runs code.

Checks, on 2026-12-28 with Bun 1.5.0:

1. CI of the merged head `74eab8824` (run 52282032954): `typecheck + unit`, `traceability (Doorstop)`, `compile gate (Tint + WebGL2)` and
   `user journeys (packed tarball, WebGPU)` pass. The merge has the same tree.
2. Evidence 1 to 4: `identity/equality.test.ts` and `identity/nearest.test.ts`, both halves, with values against the same text run as JavaScript.
3. Evidence 5, generated programs: about 770 at `fa1fb6650` (about 120 refused) and 105 at `92a1a1057` (21 refused). The optional and
   generated comparisons had no mismatch. Programs written by hand found wrong values for hidden static members and namespaces; the fixes are in the merge.
4. Tint and WebGL2 accepted 186 programs at `fa1fb6650` and 40 of the fixes.
5. Evidence 6: the 128 examples gave the same WGSL, GLSL and diagnostics as `main` before the last two merges of `main`.
6. `bun run gate:boundary` at the merged head: every number is under its ceiling.

Not run: a device with a real GPU.

Deviations and open items:

- A method read from an object has refusal words of its own: `the method "m" read from an object, and a method value holds its object`. The proposal gave the words for an arrow function only. Disposition: closed, the words are the agent's to choose (OD-14, change 3).
- A comparison is refused (`TS8002`) where a side reads a static getter, setter or field that hides a member of a base class and the compiler cannot tell which function it gives. Rule 8.17 says so. Disposition: open under OD-12.
- A comparison in a constant that reads a name before its declaration is `TS8022`, where JavaScript throws. Disposition: closed.
- `a.m === b.m` of two unrelated classes is refused, not false. "Excluded" covers two methods that are read from objects. Disposition: open.
- A module constant or a static field compares two written functions only. `gs[0] === f` there stays `TS8022`. Disposition: open.
- A static member that hides one of another kind, stored or chosen before the comparison (`let x = B.m; x === f`), gives a wrong value, since `main` reads the wrong member there. Disposition: open, #3325.
- `m2(k) === f`, where `m2` gives `f` as an optional function through a plain `return`, emits an invalid shader, as `m2(k) === undefined` does. Disposition: open, #3308.

## What it owes downstream

- `typeshade.github.io`: the functions guide, in English and in Korean, gains one sentence and one example. Record 0221 in `compiler-changes.md`.
- `vscode-typeshade`: search the tests and the skill for "comparing function values". Record 0221 in `compiler-changes.md`.
