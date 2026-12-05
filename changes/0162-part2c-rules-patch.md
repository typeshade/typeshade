# Rules patch for 0162 part 2c (D2a, D4): markers and rule sentences wanted

This file is a patch request. It changes no rule. The owner or the orchestrating session applies it
to `docs/language-design.md`, `docs/use-typeshade-surface.md` and `reqs/`.

## Markers wanted

`Implements: Rule 8.17, Rule 8.18` (a first line, as the files of `function-values/` carry it):

- `src/compiler/ts/function-values/held-parameters.ts`
- `src/compiler/ts/function-values/held-callback.ts`
- `src/compiler/ts/function-values/invoked.ts`

`Verifies: Rule 8.17, Rule 8.18`:

- `src/compiler/ts/function-values/function-value-handed.test.ts`
- `src/compiler/ts/function-values/function-value-invoked.test.ts`

## Rule sentences wanted (Rule 8.18; Rule 8.17 where it names a function value as refused)

1. A function value is handed to every parameter of function type: of a function of the file, a
   method, a static method, a constructor, a local function and a method of an array
   (`xs.map(g)`, `filter`, `reduce`, `some`, `every`, `find`, `findIndex`, `forEach`). The value may
   be held in a local, a field or an element, or be the result of a call or of a `?:`.
2. A function written and called where it is written (`(() => 1.)()`) is a function value that is
   called at once. It is a function value inside a function body; a module constant refuses it.
3. A method read as a value, `o.m`, is a function value that holds its receiver as an arrow function
   `(…) => o.m(…)` holds it. It may be held, chosen, stored and handed on. Still refused as "not
   supported yet": a method value that reads `this` or an object parameter (0162, D5), a method with
   an optional, default or rest parameter, with a parameter of function type or with an inferred
   result, and a static method or an accessor read as a value.
4. Open (stays in the Deviations table of 0162): a written function type with an optional or rest
   parameter.
