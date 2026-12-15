# Rules patch for change 0162, part 2d (PR #2336)

This file lists what `docs/language-design.md` and `reqs/` owe after PR #2336. The part 2d agent
did not edit those files.

## 1. Markers wanted

Add `// Verifies: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).` as line 1 of:

- `src/compiler/ts/function-values/function-value-choice-arrow.test.ts` (D2a)
- `src/compiler/ts/function-values/function-value-method-values.test.ts` (D4)

`src/compiler/ts/function-values/held-callback.ts`, `arguments.ts`, `written-function.ts` and
`value.ts` already carry `Implements: Rule 8.17, Rule 8.18`.

## 2. Rule 8.18, "Enforced by" (docs/language-design.md line 1063)

Old sentence, no longer true: `TS8099` for a choice at run time (`"f" of "apply" takes a function, which a call hands over by its name or as an arrow function written there; "c ? sq : cube" would choose one at run time, and a shader has no function value to choose with.`)

New sentence: `TS8099` for a form that is no name, no arrow function, no held function value and no choice of those (`"f" of "xs.map" takes a function, and "(xs.length, sq)" is no form it reads one from: hand over a name, an arrow function written there, a function value that a variable, a field, an element or a call holds, or a choice among those.`)

## 3. Rule 8.17 and Rule 8.18 text

- A choice (`?:`) whose arm is an arrow function is a function value wherever a function value is
  taken, including the callback of an array's method.
- A static method read as a value (`K.s`) is a function value, as an instance method is.
- A method read as a value takes its function type from the type it is handed to or held as. A
  method with a default or optional parameter, read where no function type is written, is refused
  (`TS8099`: the function type with an optional parameter is not supported yet; D2a's open part).

## 4. Surface (docs/use-typeshade-surface.md)

Sections 14, 26, 27 and 63 can name the choice with an arrow function and the static method as
forms that are accepted. The refusal sentence of section 63 for "a choice at run time" is gone.
