# Rules patch for 0162 part 2a (D3, D6, D7)

Markers wanted (new files carry none, to keep reqs/ untouched):

- `// Implements: Rule 8.17, Rule 8.18` in `src/compiler/ts/function-values/refusals.ts`
- `// Implements: Rule 8.17, Rule 8.18, Rule 8.19` in `src/compiler/ts/function-values/named.ts`
- `// Implements: Rule 8.9, Rule 8.18` in `src/compiler/ts/function-values/generic-instance.ts`
- `// Implements: Rule 4.8` in `src/compiler/ts/bindings/host-shareable.ts` (moved out of `bindings.ts`; its marker there was left in place)
- `// Verifies: Rule 8.17, Rule 8.18` in `src/compiler/ts/function-values/function-value-void-refusals.test.ts`
- `// Verifies: Rule 8.19, Rule 8.9, Rule 8.18` in `src/compiler/ts/function-values/function-value-inferred-result.test.ts`

Rule text wanted:

- Rule 8.17 and 8.18: a void function is a function value, called by a `switch` statement over the tags; a function whose result its callers infer (Rule 8.19) is a function value, and a generic function named under a contextual function type is the instance of that signature. Remaining refusal: a generic function read with no contextual type (TS8099).
- Rule 8.18 refusals: `===` and `!==` of two function values, and a function value in a binding, an entry's I/O or a kernel function's I/O, are TS8002 (sentences in `src/compiler/ts/function-values/refusals.ts`).
- Rule 7.1 "Enforced by" (docs/language-design.md:624): name the TS8002 refusal of `===` on function values beside the struct sentence.
