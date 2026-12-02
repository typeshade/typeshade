Apply: `git apply .patch-0161/rules-v2.diff`, then `bun run reqs:sync` and `python scripts/doorstop-check.py -C`.
It changes Rule 8.9 and Rule 7.8, surface rows for instanceof, typescript-coverage rows, gap-register A-3, the `Verifies: Rule 8.9` tag of tagged-values.test.ts, and reqs/rules RULE-0708 and RULE-0809.
Doorstop flags after apply: RULE-0708, RULE-0809 (unreviewed); SURF-026, SURF-028, SURF-066, SURF-068 (suspect links).
Not covered: Rules 8.21, 11.7, 11.8, 11.13 and surface §64 (part 2, the error flag).
