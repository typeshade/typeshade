# Audit of `src/core/` for duplication, 2026-12

Status: in progress. This file is a report. It changes no code and no test.

- Audited commit: `c0f2e472a520184cf99aa97c43905418fc69ed73` (`main`).
- Scope: `src/core/`, one pass.
- The owner's question (2026-12-07): which code has nearly the same form in more than one place,
  which code builds again a thing that already exists, and which defect patterns repeat.

## 1. Verdict

To be written.

## 2. Size

The counts are of `*.ts` files at the audited commit. A test file is a file with `.test.` or
`.spec.` in its name. The command is a walk of `src/core/` that counts the files and their lines
for each first-level directory.

| Directory           | Files, non-test | Lines, non-test | Files, test | Lines, test |
| ------------------- | --------------: | --------------: | ----------: | ----------: |
| `passes/`           |             221 |          32,939 |         125 |      31,384 |
| (root files)        |              90 |          24,971 |         113 |      26,465 |
| `coverage/`         |              83 |          14,016 |           0 |           0 |
| `ir/`               |              33 |           7,426 |          52 |       5,352 |
| `testing/`          |              42 |           6,940 |          12 |       2,468 |
| `backends/`         |              31 |           4,975 |          55 |       7,667 |
| `libm/`             |               7 |           3,194 |           5 |       3,106 |
| `debug/`            |               9 |           1,865 |          15 |       2,914 |
| `fp64/`             |               4 |           1,320 |           8 |       2,089 |
| `builtins/`         |               5 |           1,233 |           0 |           0 |
| `gl-compute/`       |              19 |             996 |           0 |           0 |
| `cpu-runtime/`      |              11 |             972 |           0 |           0 |
| `diagnostics/`      |               4 |             717 |           5 |         378 |
| `reflect/`          |               4 |             709 |           0 |           0 |
| `compute/`          |               7 |             696 |           8 |       1,250 |
| `host-kernel-made/` |               6 |             488 |           0 |           0 |
| `host-compute/`     |               5 |             393 |           0 |           0 |
| `host-entry/`       |               5 |             388 |           1 |         150 |
| `host-kernel/`      |               1 |             193 |           0 |           0 |
| `manifest/`         |               2 |             121 |           0 |           0 |
| `resident/`         |               2 |             116 |           1 |         154 |
| `cpu-codegen/`      |               2 |              88 |           1 |          35 |
| `spec-conformance/` |               1 |              24 |           8 |       4,217 |
| `oracle/`           |               1 |               9 |           0 |           0 |
| Total               |             595 |         104,789 |         409 |      87,629 |

The audit read the non-test files. It read a test file only to find a pin.

## 3. Ledger

To be written.

## 4. Findings

To be written.

## 5. Not audited

To be written.

## 6. Checks that did not run

To be written.
