# Markers wanted for PR "Lower compound assignment and ++/-- of a union target" and the assignment-narrowing commit

Add as the first line of each file (reqs/ changes; run `bun run reqs:sync`):

- src/compiler/ts/union/compound.ts: `// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).`
- src/compiler/ts/union-compound.test.ts: `// Verifies: Rule 7.10 (docs/language-design.md; traced in reqs/).`

Rule sentence: none. The Rule 7.10 text already states the full design (item 4 of proposal 0160; Definition 2).
src/compiler/ts/union/assigned.ts already carries `Implements: Rule 7.10`; union-assigned.test.ts already carries `Verifies: Rule 7.10, Rule 12.7`.
