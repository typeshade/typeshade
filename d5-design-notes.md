# D5 design notes (0162, the cell of a by-reference capture)

Facts read on `origin/main` 1df7e67 plus PR #2020 (D1). Not implemented. Not measured.

## What D1 left refused (`captured.ts`, `heldCaptureProblem`)

- A capture written after the value exists, or written inside a closure (`writtenAfter`, `writesOf` in `object-classes/captures.ts`, and `decl.params[i].mode === 'inout'`).
- An object capture (struct, array, class instance, `this`, `THIS_CAPTURE`): a value would copy a reference.
- A function value that would hold a function value of its own signature (`holdsItself`): a recursive struct. A cell index breaks that cycle.
Each says "not supported yet" with `TS8099` and names D5. D5 removes these three refusals for the forms the cell covers.

## Existing IR support (no new IR node is needed)

- `ModuleDecl.vars: ModuleVarDecl[]` with `space: 'private'` (`src/core/ir/nodes/module-var-decl.ts`). WGSL emits `var<private>`, GLSL ES 3.00 a plain global, and the CPU oracle must hold it for each invocation. The doc comment says "a value each invocation owns for its lifetime, init or zero at its start". Check that `core/oracle.ts` and `core/cpu-codegen.ts` reset it per invocation: not read yet.
- `FuncDecl.params[i].mode === 'inout'` is today's by-reference capture: WGSL `ptr<function, T>`, GLSL `inout`. A cell element can be passed that way: `&cells_f32[i]` on WGSL, `cells_f32[i]` as an inout argument on GLSL.

## Proposed design

1. One private array per captured type T: `cells_T: array<T, N>`, plus one private counter `cells_top: u32` (or one per type).
2. A promoted variable is one the by-reference rule marks (`mode: 'inout'` capture, or a capture that a closure writes, or an object a value holds). Its declaration becomes `idx = cells_top++; cells_T[idx] = init;`. The function value holds `idx` in a slot `cK: u32`.
3. Every access to the variable, in the enclosing body too, reads or writes `cells_T[idx]` (OD-5: one object). The enclosing body keeps `idx` in a local.
4. A call of a held value passes `&cells_T[held.cK]` where the member's capture param is `inout`; by-value slots stay as D1.
5. A cell lives as long as the invocation: nothing frees it.
6. `N` is the count of cell-creating declarations the invocation can run. A declaration in a loop, or in a function called in a loop or recursively, has no static count: refuse as "not supported yet" with no remedy that changes the meaning (proposal text: "a loop that creates cells uses the dynamic storage of OD-10"; that storage is not on `main` for this use, so the refusal is the proposal's own fallback). Record the gap in the Deviations table.
7. Where only one closure holds the variable, the proposal allows embedding it in the closure's slot. Skip this first.

## Files and symbols to read first (use `trace_path` before editing)

- `src/compiler/ts/lower/local-functions/captures.ts`: `liftCaptures`, `captureBindings` (`capture.byRef()` sets `mode: 'inout'`), `captureArguments`, `propagateCaptureRefs`. The by-ref decision settles only after all bodies are lowered (`lower/function.ts` ~945 and ~1732), so a cell decision made while lowering the creation site can be early. D1 used a syntactic check for that reason (`writesOf`).
- `src/compiler/ts/function-values/`: `captured.ts` (`heldCaptureProblem`), `value.ts` (`lowerFunctionValue`, `heldMemberCalls`), `state.ts` (`slotLayoutOf`; add a `cell` slot kind), `registry.ts` (`setFunctionValueSlots`).
- `src/compiler/ts/context.ts`: `bindDeclaration`, `bindingOfDeclaration`, `Binding` (a promoted variable needs a binding kind that reads through the cell).
- `src/compiler/ts/object-classes/captures.ts` and `prologue.ts`: 0166 D-11. A method of a literal reads a variable written after the literal exists (`writtenAfter` in `lower-literal.ts`, refused today). The cell closes it: the literal holds the index.
- `src/compiler/ts/optional/order.ts`: struct order when a slot holds a struct.
- Both halves: the editor accepts all of these forms already, so each D5 test uses `bothTake`; each remaining refusal uses `bothRefuse`.

## Tests to write first

- A counter: `function mk() { let n = 0; return () => { n += 1; return n; }; }` called twice, each value with its own count.
- A variable written after the closure exists by the enclosing body, read through the closure.
- Two closures sharing one variable.
- An object capture written through a closure.
- The same on the CPU oracle, `compileModuleJs`, WGSL and GLSL emit; Tint measurement through `bun run gate:compile` (not runnable in the container so far).
- A cell created in a loop: refused, both halves.

## Risks

- Per-invocation reset of the private variables on the CPU tiers (oracle and codegen): read before relying on it.
- Kernel functions and compute: `var<private>` is per invocation on WGSL, so it is right there; on the WebGL2 pass program check Rule 11.8.
- 0166 D-11 closes in the same PR or the next; both proposals' Deviations tables change; D8 and D9 stay out.
