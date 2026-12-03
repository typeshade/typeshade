# Rules patch for proposal 0166

`rules.patch` changes `docs/language-design.md` (Rule 6.9) and `docs/use-typeshade-surface.md` (sections 2 and 26) to the full accepted design of proposal 0166. It matches part 1 in `claude/impl-0166`. Apply it with `git apply .patch-0166/rules.patch` on `main`. Then run `bun run reqs:sync` and `python scripts/doorstop-check.py -C`.

It leaves the example of section 26 as it is (it shows `<T extends Shape>`). Add one value of the contract after the owner reads the before and after of the proposal.
