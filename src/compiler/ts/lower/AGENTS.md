<!-- Parent: ../AGENTS.md -->
<!-- Generated: 2026-12-06 -->

# src/compiler/ts/lower

## Purpose

Lowering: TypeScript syntax nodes become IR nodes. Score 24 (about 235 files, 17 subdirectories,
no import from outside except three). It is a distinct domain from the checks that surround it.

## Entry points

| File                 | Symbol                                             |
| -------------------- | -------------------------------------------------- |
| `dispatch.ts`        | `lowerDispatch`, `createLoweringScope`             |
| `function.ts`        | `lowerSourceFunctions`, `lowerFunctionDeclaration` |
| `statement.ts`       | `lowerStatements`, `lowerStatement`                |
| `expression.ts`      | `lowerExpression`                                  |
| `expression-call.ts` | `lowerCall`                                        |
| `control.ts`         | `lowerFor`                                         |

## Where to look

| Task                                          | Location                                                                                                                                                                                                                                                                               |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A new statement form                          | `statement/`, `control/`                                                                                                                                                                                                                                                               |
| A new operator or literal form                | `expression/`                                                                                                                                                                                                                                                                          |
| A call to a builtin                           | `expression-call/`, `expression-misc/`, `atomics.ts`, `barriers.ts`                                                                                                                                                                                                                    |
| Class methods, `this`, `new`                  | `class-methods/`, `class-access/`, `new-target/`                                                                                                                                                                                                                                       |
| Arrays                                        | `array-constructor/`, `array-methods/`, `made-array/`, `expression-array/`                                                                                                                                                                                                             |
| A predicate with an effect, on a kernel array | `array-methods/first-decision.ts` (the loop goes on only until it decides)                                                                                                                                                                                                             |
| An array method in a kernel's closure         | `kernel-closures.ts`, `kernel-methods.ts`, `kernel-gap.ts` (the refusals), `kernel-order.ts`, `kernel-choice.ts`, `kernel-parts-before.ts` (what the unit runs before a statement of it), `kernel-waiting.ts`, `kernel-guarded.ts`, `kernel-scoped-names.ts`, `kernel-hidden-names.ts` |
| A local that names a texture or a sampler     | `kernel-closures.ts` calls `canonical-handles.ts`; `chosen-handles.ts` and `chosen-handles/chosen.ts` refuse a handle that an entry must hold                                                                                                                                          |
| Function signatures, defaults, closures       | `function-signature/`, `function/`, `local-functions/`, `closures.ts`                                                                                                                                                                                                                  |
| Optional values                               | `optional-values/` and `optional-values.ts`                                                                                                                                                                                                                                            |
| The type of an expression, with no trace      | `peek.ts`                                                                                                                                                                                                                                                                              |
| Object property forms                         | `expression-prop/`                                                                                                                                                                                                                                                                     |

## Conventions

- Each part directory belongs to the facade file of the same name. Add a form to the directory. Keep the
  facade a dispatcher.
- There is no barrel. Import a file by its path.
- Lower an expression only to read its type with `peek` (`peek.ts`), and a value that may be
  dropped with `keepingIf` or `withoutTrace` of the scope. Each takes back what it moved.
- Join the statements that `takeHoisted` returns to their statement with `asOneUnit`
  (`../sequence/moved.ts`). `../sequence.ts` then runs each at its place (Rule 7.9).
- Push a diagnostic with `pushDiag` (`push-diag.ts`) and a code from `../codes.ts`.
- Most imports come from `src/compiler/ts/diagnostic.ts`, `src/compiler/ts/context.ts`, `src/compiler/ts/codes.ts` and
  `src/core/ir/types.ts` and `src/core/ir/nodes.ts`. Do not add an import from `src/core` outside `core/ir`
  without a reason; `core/` is private apart from `core/ir`.
- Tests sit beside the facade or in the part directory. `class-methods/` and
  `function-signature/` hold most of them.

## Anti-patterns

- Do not emit `matchExpr` nodes that reach an emitter. The lowering pass of `core` hoists them.
- Do not mutate a lowered node to attach a location. Use the side table of
  `src/core/diagnostics/loc.ts`.
- Do not lower the receiver `a` of `a.b` once to look at its type and again to read it: each step of a
  chain then doubles the work. Take it from `receiverOf` (`receiver.ts`), and hand the same
  `ReceiverRead` on to the read.
- Do not lower an expression only to learn its type with `scope.lower.expression(…, [])`: the call
  that it moved stays in the statement and runs. Use `peek` (`peek.ts`), or `scope.withoutTrace`
  and `scope.keepingIf` where the value may be kept. `lowered-twice-policy.test.ts` holds the list of
  the places that lower one expression twice, and fails for a new one.
- Do not duplicate a refusal sentence. Reuse `../remedies/` and `../unknown-sentences.ts`.
