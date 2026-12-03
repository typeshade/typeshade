Rules patch for proposal 0166 part 2 (apply with: git apply .patch-0166/rules.patch).
rules.patch: Rule 11.7 gains the sentence that the CPU tier holds the same tagged struct and switch for a value of a contract.
Rule 8.9: text and rationale already state the full design on main; no edit.
Rule 6.9 and surface sections 2 and 26: already state the design (part 1, PR #1969); no edit.
Markers: add `Verifies: Rule 6.9` to src/compiler/ts/contract-inline.test.ts, src/compiler/ts/contract-members-kinds.test.ts and src/compiler/ts/object-literal-class.test.ts, and `Verifies: Rule 11.7` where wanted. They were left out so that reqs/ stays in sync; reqs:sync must follow.
NOTES-b.txt and NOTES-d1.txt: where the built behaviour differs from the rule text.
