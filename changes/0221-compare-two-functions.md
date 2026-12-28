---
id: '0221'
title: A program compares two functions with `===`, as JavaScript does
status: draft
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
| Identity and status           | Change proposal `0221`, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                             |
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
the function does not count. `!==` is the negation. `==` and `!=` mean the same as `===` and
`!==` (Rule 7.1).

**D2. A function that the program makes once.** The comparison needs to know which function a
value is. The tag of a function value (change 0162) tells that for a function that the program
makes once. These are:

- a function declared at the top of a file or of a namespace, also one that is imported;
- a static method, and a static method that a class inherits is the one of the class that declares it;
- a function written on a constant or in an array or an object at the top (change 0214), and on a static field.

A constant, a local, a parameter, a field or an element that holds such a function is that function.
A generic function is one function, whatever its type arguments are.

**D3. A function that a body makes.** JavaScript makes a new function each time it evaluates an
arrow function or a nested `function`:

```ts
function make(): F { return (a) => a * 2.; }
make() === make(); // false in JavaScript
```

Both values have one tag, so the tag cannot tell them apart. The rule is therefore:

1. Where one side is known at compile time to be a function of D2, the comparison is always taken.
   A function that a body makes is never that function, so the tag gives the right answer.
2. Where both sides are known only at run time, the comparison is taken when each function that a value of that type
   may hold is a function of D2.
3. In each other case the comparison is refused with `TS8002`, "not supported yet". It never gives a wrong value.

The sentence of the refusal names the function that causes it:

`Cannot === F: one of the two may be the arrow function in "make", and JavaScript makes a new function each time "make" runs. Comparing two of those is not supported yet (change 0221). Compare with a function declared at the top of the file.`

**D4. An optional function.** `g === f` with `g` a `F | undefined` is false where `g` is absent.
Two absent values are equal. This is what Rule 7.10 says of each other optional.

**D5. Two function types.** A function of fewer parameters may stand where a type passes more, so
`const g: (a: f32, b: f32) => f32 = f;` holds `f`, and `g === f` is true. Where one side is a function of
D2, the types of the two sides may differ. Where both sides are known only at run time, their types must be one
type, as today (`TS8003`).

**The cost in the shader.** A comparison of two functions that the compiler knows is a constant. A
comparison with a value is one comparison of two `u32`. A function that a program only compares
with adds no case to the `switch` of a call.

### Excluded

Each form here that TypeScript accepts is a gap. It stays open work under OD-12. This proposal
does not decide to refuse it.

- Two functions that a body makes (D3, case 3). They need an identity for each evaluation, such as a counter in
  the value. That grows each function value of the program, so it needs its own measurement.
- `s.m === t.m` for a method read from an object. JavaScript answers true for two objects of one
  class, since the method is one function. A held method of TypeShade also holds its object. It stays refused.
- `gs.includes(f)`, `gs.indexOf(f)` and `switch (g) { case f: … }`. Each compares as `===` does. They
  can follow with the same tag test.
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
| `p === f` with `p` a parameter, also an optional one                            | by the value | `TS8002`                                                             |
| `g === f` with `g` of a type that passes two arguments and `f` of one parameter | true         | `TS8003`, types must match                                           |
| `make() === make()`                                                             | false        | `TS8002`                                                             |
| `g === undefined`                                                               | by the value | compiles, and stays                                                  |
| `g == f` with `const g = f`                                                     | true         | **compiles to text that is not valid**, and the CPU tier gives false |

The last row is a fault, not a design. The refusal reads `===` and `!==` only, so `==` emits
`_cse0 == _cse0` on two structs, and WGSL has no equality on a struct. `a == b` on two objects has the
same fault. Its fix rests on Rule 7.1 and needs no proposal, so it goes in a pull request of its own. After that fix
`==` is refused as `===` is, until this proposal is implemented.

**Alternatives.**

- Compare the tags with no condition. `make() === make()` would be true. A wrong value with no word
  goes against OD-13.
- Refuse each comparison in a program that has a function made in a body. An unrelated arrow
  function would then break `g === f`. D3, case 1 avoids that.
- Two functions are equal when their text is equal. JavaScript does not say so (OD-13).
- Keep the refusal. OD-12 excludes it.

## Owner's decisions

- OD-12: a form that TypeScript accepts is not refused because the compiler does not implement it.
- OD-13: a form with one meaning is read, and nothing is read in a way that is not its meaning. D3, case 3 rests on it.
- OD-5: a value that names a function names that function, as JavaScript passes it.
- OD-9: WGSL has no function value, and the compiler provides the comparison.

This proposal reverses no entry. It adds no author-facing name.

## Why the compiler cannot do it

The proposal adds no name and no code. It changes what a refused operator means, so it changes Rule 8.17
and needs a proposal. The work is the compiler's.

## What it touches

- **Rule 8.17:** the sentence that refuses `===` and `!==` of two function values gives way to D1 to D5.
- **Surface §4:** the row on a function held in a variable names the case that stays refused.
- **Surface §14:** a paragraph on the comparison, with the example above.
- **The record of 0162:** its row on `===` names this change.

Evidence that the implementation owes:

1. Both halves take each form of D1 to D5 (`bothTake`), and refuse case 3 of D3 with the text above (`bothRefuse`).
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
- Risk: the compiler makes several functions of one written function. Each has a tag of its own in
  the type that holds it. An answer that compares tags without the written function behind them would be wrong. Point 5 of the evidence covers it.

### Independent review record

This record does not yet apply. An agent that did not write the text reviews it before the owner decides.

### Approval and plan record

This record does not yet apply. It requires the owner's answer, its date and the approved commit.

### Configuration and validation record

This record does not yet apply. It requires the implementing commits, the delivered configuration and the results of the evidence above.

## What it owes downstream

- `typeshade.github.io`: the functions guide, in English and in Korean, gains one sentence and one example. Record 0221 in `compiler-changes.md`.
- `vscode-typeshade`: search the tests and the skill for "comparing function values". Record 0221 in `compiler-changes.md`.
