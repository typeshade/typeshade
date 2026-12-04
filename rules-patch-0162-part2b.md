# Rules patch for 0162 part 2b (D1)

Markers wanted (add as the first line of each file):

- `src/compiler/ts/function-values/captured.ts`: `// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).`
- `src/compiler/ts/function-values/function-value-captures.test.ts`: `// Verifies: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).`

Rule sentences: none added. Rules 8.17 and 8.18 already state the full design (a capture travels in the value). The by-reference part stays in the Deviations table (D5).
