Patch of docs/language-design.md for proposal 0162 (Rules 8.17, 8.18). Not applied to reqs/ or the surface document.

Still to do by the orchestrator:
1. Surface (docs/use-typeshade-surface.md) lines 616, 1221, 1236, 1859, 1948, 4286 name "no function value"; section 4 and section 14 need the same rewrite.
2. Markers: add `Implements: Rule 8.17` to src/compiler/ts/function-values/registry.ts and value.ts, `Verifies: Rule 8.17` to function-values.test.ts, then `bun run reqs:sync` and `python scripts/doorstop-check.py -C`.
3. The "Enforced by" lines of Rules 8.17 and 8.18 move to src/compiler/ts/function-values/function-values.test.ts.

4. surface-0162.patch edits surface section 4 (the table row), section 14 (local functions, a parameter of function type) and section 26 (a field that holds a function). Lines 1221 and 1236 name Math aliases and are not 0162 forms: left unchanged.
