# Rules patch for change 0162, part 2e (PR #2452)

Not for `docs/` or `reqs/` in the implementing PR. The orchestrating session applies it.

## 1. Rule 8.18 (`docs/language-design.md`, the paragraph that starts "A parameter whose type declares an optional parameter")

Append after "... a recorded divergence (Rule 7.2).":

> A function type may name an optional parameter, `(x: f32, y?: f32) => f32`, or a rest parameter, `(...xs: f32[]) => f32` or `(k: f32, ...xs: f32[]) => f32`, wherever a function type is written: a parameter, a variable, a field, an element of a sized array, a result, and the callback of an array method (change 0162, part 2e). A function value of such a type holds the function with its own parameters. A call of it gives each function of the set what the function takes: an argument the call omits is the function's default value, or the absent optional value (Rule 7.10) where the function declares `y?: T` or `y: T | undefined`; an argument the function does not take is evaluated once, in written order, before the call, and its value is dropped, as TypeScript evaluates every argument (where the call stands in a loop's test, which cannot run a statement first, that form is refused as not supported yet, `TS8099`). A function fits the type when it takes the same parameter types, fewer of them, or a default parameter `y: T = d` where the type names `y?: T`; a method read as a value without a written type takes the type TypeScript gives its signature (`const g = o.m` is `(a: f32, b?: f32) => f32` for `m(a: f32, b: f32 = 2.)`), and `xs.map(o.m)` hands it the index as TypeScript does. A rest parameter fixes no count, so each call passes the arguments it has: a call that passes fewer than a function held under the type needs is refused (`TS8019`: TypeScript runs that function with `undefined`, and a shader has none), and a function that declares a rest parameter itself is refused at the function.

## 2. Rule 8.18, "Enforced by" line

Add: `TS8019 ARITY_MISMATCH` for a call of a rest-typed value that passes fewer arguments than a function it may hold needs (`This call passes 1 argument(s), and the value it calls may hold "sum2", which needs 2. A rest parameter fixes no count, and a shader has no undefined to fill the rest: pass every argument that a function held under the type needs.`), `TS8099` for an argument that a function does not take and that has a call or a write in it, in a loop's test (`"tick()" has a call or a write in it, and "g" does not take it, so it runs first and its value is dropped: that is not supported yet (change 0162) where this call stands, in a loop's test. Run it in a statement before the call.`), pinned by `src/compiler/ts/function-values/function-value-omitted-arguments.test.ts`.

## 3. Markers wanted

- `src/compiler/ts/function-values/function-value-omitted-arguments.test.ts`: first line `// Verifies: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).`
- `src/compiler/ts/lower/omitted-arguments.ts`: first line `// Implements: Rule 8.18 (docs/language-design.md; traced in reqs/).`

Both change `reqs/rules/RULE-0817.md` and `RULE-0818.md` (references lists). Run `bun run reqs:sync` and review the two items.

## 4. Surface (`docs/use-typeshade-surface.md`)

No sentence found that says an optional or a rest parameter of a function type is refused (searched: "plain parameters", "optional or rest", "rest parameter"). §63's line "an array's method takes any function value" already covers `xs.map(o.m)`.
