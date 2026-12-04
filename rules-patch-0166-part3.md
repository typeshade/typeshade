# Markers wanted for the 0166 part 3 PR

Add as the first line of the file (reqs/ changes; run `bun run reqs:sync`):

- src/compiler/ts/object-literal-accessors.test.ts: `// Verifies: Rule 6.9 (docs/language-design.md; traced in reqs/).`

Rule sentence: none. Item 6 of proposal 0166 and Rule 6.9 already state the full design.
The src files touched (object-classes/*.ts) carry no Implements marker today; none is wanted.
