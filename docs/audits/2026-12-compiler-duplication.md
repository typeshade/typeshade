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

To be written.

## 4. Findings

To be written.

## 5. Not audited

To be written.

## 6. Checks that did not run

To be written.
