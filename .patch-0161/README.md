# Rules patch for 0161 part 1 (not applied)

1. Apply `reqs-sync.diff` after re-adding `// Verifies: Rule 8.9` to `src/compiler/ts/tagged/tagged-values.test.ts` (it changes `reqs/rules/RULE-0809.md`, Doorstop ID RULE-0809).
2. Rewrite Rule 8.9 first sentence and rationale, drop `instanceof` from Rule 7.8's refusals, and replace surface §28's "no runtime type tags" line, as proposal 0161 says.
3. Run `bun run reqs:sync`, `python scripts/doorstop-check.py -C`. Do not run `doorstop review`.
4. `docs/language-design.md` and `docs/gap-register.md` row A-3 still list `instanceof` as refused.
