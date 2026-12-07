<!-- doc-refs: skip-file — a review report that names files of other branches, files that a later change removed, and a file that the baseline does not hold -->

# Review of the owner's decisions, 2026-12 (first review report)

Status: complete, one pass. This file is a report. It changes no code, no test, no rule and no
entry.

This report gives facts and choices. It gives no recommendation, and it does not say which
decision is good or poor. Only the owner changes an entry of `docs/owner-decisions.md` or a rule
of `CLAUDE.md`.

## 1. What was reviewed, and how the evidence was measured

### 1.1 The request

- The owner said on 2026-12-07: "만약 제가 이전에 내렸던 결정이 잘못된 결정이거나 지금 보니 좋지
  않은 결정인 경우도 있을텐데 바로잡을 기회가 필요해요", and then "재검토 진행해줘요".
- The owner's decision of that day is to be recorded as entry OD-16. On 2026-12-07 the branch
  `claude/od-16-correct-earlier-decisions` did not exist on the remote
  (`git fetch origin claude/od-16-correct-earlier-decisions` found no ref). This report follows
  the content of OD-16 as the orchestrating session gave it: facts and choices for each entry, and
  a recommendation only when the owner asks.
- `CLAUDE.md` (The owner's decisions) forbids an agent to offer the reversal of an entry "unless
  the owner asks for that in the conversation". The owner asked for this review. The choice
  "withdraw" of each item is a description of what a withdrawal would undo. It is not an offer.

### 1.2 The configuration

- Repository: `typeshade/typeshade`. Baseline: `main` at
  `b65e6a27d911267c0d6793707554523097d9dcb8` (2026-12-07). Each count of this report ran on that
  commit, unless its line names another commit.
- History: 5,344 commits, from 2026-06-21. 1,404 merge commits, 1,130 of them since 2026-11-09.
- The three audit reports of 2026-12-07 are on branches, not on `main`:
  `docs/audits/2026-12-core-duplication.md` on `claude/audit-core-duplication`,
  `docs/audits/2026-12-compiler-duplication.md` on `claude/audit-compiler-duplication` and
  `docs/audits/2026-12-outer-duplication.md` on `claude/audit-outer-duplication`. The core and
  compiler reports audited `c0f2e472`. The outer report audited `b65e6a27`.
- Pull request #2073 (open on 2026-12-07) records the owner's approval "허용합니다" of a ceiling
  rise for a fix of an audit defect. Its rule is not on the baseline.

### 1.3 The items

- A. The 15 entries of `docs/owner-decisions.md`: OD-1 to OD-15.
- B. The 27 rules of `CLAUDE.md` that record a decision or an approval of the owner. A rule is in
  this list when `CLAUDE.md` quotes the owner or gives a date of the owner's approval, or when the
  pull request that added the rule records the owner's request. The identifiers `CM-…` are names
  of this report only.
  - The rule on the entries: CM-OD.
  - Language and discipline: CM-LANG, CM-STE, CM-CFG, CM-CONFLICT.
  - Code shape: CM-COMMENT, CM-SIZE-400, CM-SIZE-200, CM-ONE-RESP, CM-TESTLOC.
  - Merging: CM-MERGE-GREEN, CM-PRE-DOCS, CM-PRE-IMPL, CM-PRE-FIX, CM-PRE-MOVE, CM-PRE-CLEANUP,
    CM-BUDGET-MOVE, CM-BUDGET-IMPL, CM-BUDGET-MAIN, CM-CEILING, CM-NAME-WAITS.
  - Agents and sessions: CM-AGENTS-6, CM-MODELS, CM-SESSIONS, CM-DRAFT, CM-BATCH.
  - The proposal process: CM-PROPOSAL.
- Three of these rules have no recorded words of the owner, and are in the list because the
  request names them: CM-MERGE-GREEN (#225), and CM-PRE-DOCS, CM-PRE-IMPL and CM-PRE-FIX, which
  the owner's account committed directly (`ac3c01bb`, 2026-09-24, "CLAUDE.md 업데이트").
- C. Five more rules of `CLAUDE.md` have no recorded words of the owner. Section 3.3 lists them
  with the facts found.
- `CLAUDE.md` grew from 57 lines (2026-09-22) to 243 (2026-10-28), 318 (2026-11-17), 481
  (2026-12-01) and 513 (`b65e6a27`), in 41 commits.

### 1.4 The method

- Six sub-agents searched for evidence on 2026-12-07, each for a group of items. Each line of
  evidence has a source: a pull request, a commit, a proposal, a file with its lines, or a command
  with its count.
- The sources: the documents of the repository, `git log` over the full history, the pull
  requests and issues of GitHub through the REST interface, and the three audit reports.
- The orchestrating session ran these checks again on `b65e6a27` and found the same result: the
  status counts of the proposals; the 25 refusal sites of proposal 0142; the ten amendments of
  proposal 0134; the statistics of commits `e045d757`, `a39fe483`, `16e5465f`, `03770f7b`,
  `0ab243a3`, `847d7d35`, `55be263d`; the text of commits `955c8b70`, `19fad723`; the status
  counts of `scripts/gap-register-baseline.json`; the two bundle files; the counts of commits on
  the five baseline files; the line counts of `src/`; the trailers `Move: pure`, `Move: comments`
  and `Change:`; the times of `0e7cecf8` and `ce81d834`; issue #1253; pull requests #2003, #2033
  and #2073; the absence of `.omo/` and of `const-call.ts`; the quoted lines of
  `docs/structure-refactoring-plan.md` and `docs/structure-slice-playbook.md`.
- Each other line is a measurement of a sub-agent that the orchestrating session read and did not
  run again. Section 5 lists the largest of them.
- A line is a fact with its source, unless it begins "Inference:" or "Not measured:". A line that
  begins "Not measured:" is not counted in the table.
- The measure of weight is the number of sourced lines under "Costs observed" of an item. The
  table of section 2 is in that order. The measure counts lines. It does not weigh them.
- Two counts differ by the pattern of the search. The trailers at the start of a line give 182
  `Move: pure` and 49 `Move: comments` commits. The same words anywhere in a message give 191 and 56. This report uses the first pair.

### 1.5 The audit reports

- The three reports list 43 defects: 9 in `src/core/` (the report reproduced 8, and 1 is latent),
  7 in `src/compiler/` (with 2 more suspected) and 27 in the outer directories (with 13 more
  suspected). The strict count of reproduced defects is 42.
- None of the three ran Tint, a GPU or the test suite.
- A sub-agent classified the 43 by the kind of rule that two places state. This is its reading:
  10 are a disagreement of the compiler and the editor; 5 are a disagreement of backends, tiers
  or CPU walks; 10 are a helper that was copied and whose copy went another way; 18 are of
  another kind (one rule missing, a lifecycle, the CLI, the words of a sentence).
- 7 of the 43 reach the compile output with no diagnostic: D-1, D-5, CMP-001, CMP-002, CMP-006,
  OUT-D9 and OUT-D23.
- The reports name 6 long functions (all in the compiler report) and 8 files for their size or
  their number of responsibilities.
- The audit question of the request: does the file-size limit correlate with helpers that are
  copied across small files? A sample of 14 duplicated helpers shows no such link (CM-SIZE-400).
  In 10 of the 14, each copy is older than the limit. In 0 of the 14, a split made a copy.
- The reports bear on 15 items. The table of section 2 names the findings. They do not bear on
  OD-1, OD-2, OD-3, OD-4, OD-6, OD-8 or OD-15, or on the rules of the agents and the sessions.

## 2. Summary table

The rows are in the order of the number of costs observed, highest first. Rows with the same number
are in the order of the list of section 1. The order is a count of sourced lines. It is not a
judgement, and it does not measure the size of a cost: one line can weigh more than five.

| Item           | The decision in one line                                                                                                          | Date                                                                                  | Costs observed | Prevented or produced | An audit bears on it                                      | Detail                               |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | -------------: | --------------------: | --------------------------------------------------------- | ------------------------------------ |
| CM-SIZE-400    | A file of `src/` has at most 400 lines, comments included                                                                         | 2026-11-17 (#1336)                                                                    |              7 |                     4 | yes: compiler 4.4, OUT 4.5, HOST-12, CMP-013              | [3: CM-SIZE-400](#cm-size-400)       |
| OD-5           | An object is passed as JavaScript passes it, with no qualifier; an entry's I/O stays in the type                                  | 2026-11-09, replaced 2026-11-16, addition 2026-12-03                                  |              6 |                     2 | yes: D-5                                                  | [3: OD-5](#od-5)                     |
| CM-CEILING     | A bundle ceiling of 1% above the reference commit; only the owner's rule raises it                                                | 2026-11-24 (`aee70cb0`); OD-14 change 5 on 2026-12-05; #2073 on 2026-12-07            |              6 |                     2 | yes: OUT section 5 (not checked against the budget)       | [3: CM-CEILING](#cm-ceiling)         |
| OD-11          | A feature WebGL2 lacks is TypeShade's work to provide, not a reason to drop the tier                                              | 2026-11-23                                                                            |              5 |                     2 | yes: D-6, OUT-D6, OUT-D17, OUT-D18                        | [3: OD-11](#od-11)                   |
| OD-12          | A form TypeScript accepts is not refused for the compiler's convenience                                                           | 2026-12-02                                                                            |              5 |                     2 | yes: D-2, CMP-004                                         | [3: OD-12](#od-12)                   |
| CM-COMMENT     | Almost no comment in `src/`; a necessary comment begins `Why:`; such comments take at most 1% of the lines                        | 2026-11-17 (#1335, #1341)                                                             |              5 |                     2 | yes: OUT-D2, OUT-LS-9, CMP-042, OUT-SM-3                  | [3: CM-COMMENT](#cm-comment)         |
| OD-7           | A number's type is inferred from its uses; there is no default type to learn                                                      | 2026-11-09                                                                            |              4 |                     2 | yes: CMP-002, CMP-004, CMP-005                            | [3: OD-7](#od-7)                     |
| OD-10          | TypeShade supports dynamic arrays; the compiler handles their storage                                                             | 2026-11-18                                                                            |              4 |                     1 | yes: OUT-DL-2                                             | [3: OD-10](#od-10)                   |
| CM-PROPOSAL    | A change to a rule, an export, a surface section, a code or an example needs an accepted proposal of `changes/`                   | 2026-09-23 (#221); the owner's decisions on it: 2026-11-09 (OD-4), 2026-12-05 (OD-14) |              4 |                     2 | yes: no finding needs a proposal                          | [3: CM-PROPOSAL](#cm-proposal)       |
| OD-1           | TypeShade is a language of its own; acceptance by a TypeScript tool is not a criterion                                            | 2026-11-09                                                                            |              3 |                     2 | no                                                        | [3: OD-1](#od-1)                     |
| OD-2           | An entry's stage is written `@vertex`, `@fragment` or `@compute`                                                                  | 2026-11-09                                                                            |              3 |                     1 | no                                                        | [3: OD-2](#od-2)                     |
| OD-4           | Show the owner what changes before the owner decides                                                                              | 2026-11-09                                                                            |              3 |                     1 | no                                                        | [3: OD-4](#od-4)                     |
| OD-9           | A TypeShade program need not translate one-to-one into a target language                                                          | 2026-11-16, addition 2026-11-17                                                       |              3 |                     3 | yes: CMP-D02, OUT-X4                                      | [3: OD-9](#od-9)                     |
| OD-15          | The WebGL2 tier reaches parity with WebGPU before the first release, by the roadmap the owner chose                               | 2026-12-06                                                                            |              3 |                     1 | no                                                        | [3: OD-15](#od-15)                   |
| CM-BUDGET-MOVE | Approved in advance: a budget rise for a range of pure moves, at most 0.2% above `main` and 1% above the reference                | 2026-11-24 (`19fad723`)                                                               |              3 |                     1 | no                                                        | [3: CM-BUDGET-MOVE](#cm-budget-move) |
| CM-DRAFT       | A pull request stays a draft while the work goes on; CI runs once, when it is marked ready                                        | 2026-11-24 (#1568)                                                                    |              3 |                     1 | no                                                        | [3: CM-DRAFT](#cm-draft)             |
| OD-3           | The language stays small; the compiler's work is not pushed onto the author                                                       | 2026-11-09                                                                            |              2 |                     2 | no                                                        | [3: OD-3](#od-3)                     |
| OD-8           | A `"use typeshade"` file can carry a decorator that a library declares                                                            | 2026-11-11                                                                            |              2 |                     0 | no                                                        | [3: OD-8](#od-8)                     |
| OD-14          | The agent decides what the owner's entries already decide, and reports after                                                      | 2026-12-05                                                                            |              2 |                     2 | yes: route of all 43 defects                              | [3: OD-14](#od-14)                   |
| CM-OD          | An entry of `docs/owner-decisions.md` is a constraint; an agent never proposes its reversal                                       | 2026-11-09 (#1109)                                                                    |              2 |                     1 | no                                                        | [3: CM-OD](#cm-od)                   |
| CM-CONFLICT    | When two principles conflict, the agent stops and asks the owner                                                                  | 2026-11-09 (#1100)                                                                    |              2 |                     1 | no                                                        | [3: CM-CONFLICT](#cm-conflict)       |
| CM-ONE-RESP    | A file holds one responsibility; one class has one file                                                                           | 2026-11-24 (#1535)                                                                    |              2 |                     1 | yes: HOST-12, OUT 4.5, CMP-041                            | [3: CM-ONE-RESP](#cm-one-resp)       |
| CM-TESTLOC     | A test file lives beside its source file                                                                                          | 2026-11-30 (#1710)                                                                    |              2 |                     0 | no                                                        | [3: CM-TESTLOC](#cm-testloc)         |
| CM-PRE-MOVE    | Approved in advance: a pull request of `Move: pure` or `Move: comments` commits that `scripts/move-purity.ts` accepts             | 2026-11-24 (`ed5b6b85`)                                                               |              2 |                     2 | no                                                        | [3: CM-PRE-MOVE](#cm-pre-move)       |
| CM-BATCH       | The structure refactoring merges in batches through milestone branches                                                            | 2026-12-01 (#1735)                                                                    |              2 |                     1 | no                                                        | [3: CM-BATCH](#cm-batch)             |
| OD-13          | A form with one meaning is read; a form with none or several is refused with its reason; nothing is dropped with no word          | 2026-12-05                                                                            |              1 |                     2 | yes: CMP-001, CMP-002, CMP-006, D-1, D-5, OUT-D9, OUT-D23 | [3: OD-13](#od-13)                   |
| CM-STE         | Writing follows the principles of ASD-STE100                                                                                      | 2026-10-05 (#462)                                                                     |              1 |                     0 | no                                                        | [3: CM-STE](#cm-ste)                 |
| CM-MERGE-GREEN | Merge only when every required check is green on the current head; the owner's go-ahead is the review                             | 2026-09-23 (#225)                                                                     |              1 |                     0 | no                                                        | [3: CM-MERGE-GREEN](#cm-merge-green) |
| CM-PRE-IMPL    | Approved in advance: a pull request that implements an accepted proposal, within what the proposal declares                       | 2026-09-24 (`ac3c01bb`); limited 2026-11-09 (`36c0993f`)                              |              1 |                     1 | no                                                        | [3: CM-PRE-IMPL](#cm-pre-impl)       |
| CM-PRE-FIX     | Approved in advance: a bug fix that needs no proposal                                                                             | 2026-09-24 (`ac3c01bb`); widened 2026-12-05 (OD-14, change 2)                         |              1 |                     1 | yes: route of all 43 defects                              | [3: CM-PRE-FIX](#cm-pre-fix)         |
| CM-BUDGET-IMPL | Approved in advance: a budget rise inside a pull request that implements an accepted proposal                                     | 2026-11-25 (`c639bcb9`)                                                               |              1 |                     1 | no                                                        | [3: CM-BUDGET-IMPL](#cm-budget-impl) |
| CM-BUDGET-MAIN | Approved in advance: a pull request that sets budgets to the measured size of `main` after merged pull requests met               | 2026-11-25 (`c639bcb9`)                                                               |              1 |                     1 | no                                                        | [3: CM-BUDGET-MAIN](#cm-budget-main) |
| CM-NAME-WAITS  | A new author-facing name, a new construct or a changed example waits for the owner's "merge"                                      | 2026-11-09 (`36c0993f`); OD-14 on 2026-12-05                                          |              1 |                     1 | no                                                        | [3: CM-NAME-WAITS](#cm-name-waits)   |
| CM-AGENTS-6    | At most six sub-agents at a time; stop each when its report is in; a pull request first                                           | 2026-10-13 (#662, cap of three); 2026-11-23 (#1458, cap of six)                       |              1 |                     1 | no                                                        | [3: CM-AGENTS-6](#cm-agents-6)       |
| OD-6           | Nothing is released yet: the bundled builds were tests                                                                            | 2026-11-09                                                                            |              0 |                     3 | no                                                        | [3: OD-6](#od-6)                     |
| CM-LANG        | Reply to the owner in Korean; the repository stays in English                                                                     | 2026-09-24 (#292)                                                                     |              0 |                     1 | no                                                        | [3: CM-LANG](#cm-lang)               |
| CM-CFG         | Work follows the configuration management functions (identification, baselines, change control, status, verification, deviations) | 2026-10-05 (#462)                                                                     |              0 |                     3 | no                                                        | [3: CM-CFG](#cm-cfg)                 |
| CM-SIZE-200    | 200 lines for a file is a goal, not a limit                                                                                       | 2026-11-24 (#1535)                                                                    |              0 |                     0 | no                                                        | [3: CM-SIZE-200](#cm-size-200)       |
| CM-PRE-DOCS    | Approved in advance: a `Change: none` pull request that edits only documentation or a proposal's `status` line                    | 2026-09-24 (`ac3c01bb`)                                                               |              0 |                     1 | no                                                        | [3: CM-PRE-DOCS](#cm-pre-docs)       |
| CM-PRE-CLEANUP | Approved in advance: an internal cleanup that changes nothing an author or a host can read                                        | 2026-11-25 (`d3e6300f`)                                                               |              0 |                     2 | yes: the route of the duplication rows                    | [3: CM-PRE-CLEANUP](#cm-pre-cleanup) |
| CM-MODELS      | Sonnet and Haiku sub-agents do the work; the session's model orchestrates                                                         | 2026-11-23 (#1439)                                                                    |              0 |                     0 | no                                                        | [3: CM-MODELS](#cm-models)           |
| CM-SESSIONS    | A new session for each batch; at most three child sessions; small workflows; push before a turn ends                              | 2026-11-30 (#1687)                                                                    |              0 |                     2 | no                                                        | [3: CM-SESSIONS](#cm-sessions)       |

Totals: 42 items, 94 costs observed, 59 facts under "prevented or produced". 15 items have an audit
finding that bears on them.

## 3. Detail of each item

Each line under "Costs observed" is written so that it can be copied into the list "Costs observed"
of the entry. The three choices are descriptions. No choice is marked as preferred. Each amended
wording is one example of an amendment, and it is not a proposal.

### 3.1 Entries of `docs/owner-decisions.md`

### OD-1

TypeShade is a language of its own; acceptance by a TypeScript tool is not a criterion. Date:
2026-11-09.

- The owner's words: "typeshade는 하나의 언어인데 … 라이브러리가 아니라"
- Costs observed (3):
  - 2026-11-09, `changes/0130-stage-attributes.md` lines 484-497 and 552-561: prettier,
    typescript-estree, esbuild, `bun build` and Node type stripping reject a decorator on a
    function. `tsc` reports TS1206. The proposal lists a formatter path, a lint path and loaders as
    work that the project owes.
  - 2026-12-07, `b65e6a27`, `.prettierignore` line 16: `*.shade.ts` is excluded.
    `git ls-tree -r --name-only b65e6a27 | grep -c '\.shade\.ts$'` gives 235 files that no formatter
    checks.
  - 2026-12-07, `b65e6a27`: the tree holds no formatter and no lint plug-in for the language's own
    syntax (`git ls-files | grep -i "prettier-plugin\|eslint-parser"` gives 0 files). The entry is
    28 days old.
- Prevented or produced (2):
  - 2026-11-09, `changes/0130-stage-attributes.md` lines 269-272: change 0111 and the first drafts
    of change 0130 measured the surface against `tsc`, prettier, eslint, esbuild and Bun. The entry
    ended that criterion.
  - 2026-12-07, `b65e6a27`: 29 proposals cite the entry
    (`git grep -lw "OD-1" b65e6a27 -- changes | wc -l`).
- Audit bearing: No finding of the three audit reports names the entry or a tool that refuses the
  syntax.
- Tension: With `docs/roadmap.md`, "ordinary TypeScript first": change 0111 read that sentence as
  tool acceptance and replaced `@vertex` with `vertex(f)` (2026-11-02). The entry reversed the
  reading seven days later (see OD-2).
- Choices:
  1. Keep. What continues to cost: The project continues to owe the formatter, the lint path and the
     loaders. The 235 `*.shade.ts` files stay outside the format check until a formatter exists.
  2. Amend. Example wording: Add: "A proposal that adds a form of the language's own syntax lists
     the tools that reject the form, and the tool work that the project then owes." In practice:
     Each proposal with new syntax carries a tool-cost line. No syntax changes.
  3. Withdraw. Tool acceptance becomes a criterion again. Rule 1.8 of `docs/language-design.md`
     changes. OD-2 loses its basis: 711 files of `src/`, `docs/` and `changes/` carry `@vertex`,
     `@fragment` or `@compute`
     (`git grep -l -E "@(vertex|fragment|compute)" -- src docs changes | wc -l`, sub-agent count).
     29 proposals cite the entry.

### OD-2

An entry's stage is written `@vertex`, `@fragment` or `@compute`. Date: 2026-11-09.

- The owner's words: "typeshade 예제가 지금 @vertex 이걸 vertex(…) 이렇게 바뀌었는데, 의도한게 아닌데"
- Costs observed (3):
  - 2026-11-02 to 2026-11-09: change 0111 replaced `@vertex` with `vertex(f)`. Commits `03770f7b`
    (111 files) and `0ab243a3` (177 files) migrated the examples and the tests. Commit `e045d757`
    (59 files, 1002 insertions, 675 deletions) reversed the form seven days later. This is the cost
    of the correction that the entry records.
  - 2026-11-09, `changes/0130-stage-attributes.md` lines 561-565: the downstream repositories
    migrate twice in about a month. The proposal counts 15 entries of typeaudio, 101 examples and 77
    journeys.
  - 2026-11-09: the attribute on a function is the form that the tools of OD-1 reject (TS1206). The
    tool costs of OD-1 are costs of this entry too.
- Prevented or produced (1):
  - 2026-12-07, `b65e6a27`: Rule 8.1 of `docs/language-design.md` requires the attribute. No
    proposal after 2026-11-09 moved the stage form again (`ls changes`, titles read).
- Audit bearing: No finding concerns the stage form. OUT-D25 (the completion list lacks
  `@workgroup_size`) concerns the attribute list of the editor only.
- Tension: With OD-3: `changes/0130-stage-attributes.md` lines 566-568 keeps `@workgroup_size` as an
  optional override, which is one more construct that an author can learn.
- Choices:
  1. Keep. What continues to cost: The tool costs of OD-1 continue. No other cost was found.
  2. Amend. Example wording: Add: "The compiler also reads `vertex(f)`, `fragment(f)` and
     `compute(f)` as the same stage." In practice: Two spellings exist for one thing. Change 0140,
     which refuses a stage call, is reversed. A TypeScript tool accepts the second spelling. An
     author has one more form to learn (against OD-3).
  3. Withdraw. The stage form is open again. A third migration of the examples follows if the form
     changes: 711 files of `src/`, `docs/` and `changes/` carry an attribute (sub-agent count).
     Changes 0130 and 0140 and Rule 8.1 change. The downstream repositories migrate a third time.

### OD-3

The language stays small; the compiler's work is not pushed onto the author. Date: 2026-11-09.

- The owner's words: "나는 가능한 이런 언어 레벨에서 계속 추가되는게 싫습니다 … 컴파일러가 해야하는일인데"
- Costs observed (2):
  - 2026-11-02 to 2026-11-09: change 0107 (`numerics`) was accepted on 2026-11-02 (`69e32053`).
    Change 0131 withdrew it on 2026-11-09. `changes/0131` line 320 gives the size: "seven files and
    the hooks in 30 others". Seven days of work were removed.
  - 2026-11-09, `changes/0132` lines 481-484 and 702: the `diagnostic` filter was removed, and the
    compiler rewrites the code instead. The proposal records the run-time cost of the rewrite as
    "unknown, not measured".
  - Not measured: the size of the compiler code that replaced an author's construct, and its share
    of the bundle rises (see CM-CEILING).
- Prevented or produced (2):
  - 2026-12-07, `b65e6a27`: 41 proposals and 45 commits cite the entry
    (`git grep -lw "OD-3" b65e6a27 -- changes | wc -l`;
    `git log b65e6a27 --oneline -P --grep="OD-3\b" | wc -l`).
  - 2026-12-07: no construct that the entry removed was added again
    (`grep -n -i "restor\|returns to\|reintroduc" changes/*.md`, sub-agent search).
- Audit bearing: No finding names the entry. Inference: none of the 43 defects concerns a construct
  that an author must state.
- Tension: With OD-8: a decorator that a library declares adds to what an author can write, and OD-8
  itself asks for its cost "against OD-3". With OD-2: `@workgroup_size` stays as an optional
  override (`changes/0130` lines 566-568).
- Choices:
  1. Keep. What continues to cost: Each removed construct becomes compiler work. The run-time cost
     of the `diagnostic` rewrite stays unmeasured.
  2. Amend. Example wording: Add: "A construct that the compiler replaces is removed after the
     run-time cost of the replacement is measured and recorded." In practice: A removal such as
     change 0132 waits for a measurement. The construct stays in the language until then.
  3. Withdraw. A construct may again exist for tuning or for a validation. No code changes by the
     withdrawal itself. `numerics` (change 0107) and `diagnostic` return only through new proposals.
     41 proposals cite the entry as a reason.

### OD-4

Show the owner what changes before the owner decides. Date: 2026-11-09.

- The owner's words: "결정하는거 지금 나한테 안보여주고 결정내려달라는게 말이 안되잖아"
- Costs observed (3):
  - 2026-12-05, `docs/owner-decisions.md`, OD-4 (Addition) and OD-13: 26 days after the entry, the
    owner asked why the answers needed the owner's opinion. OD-14 then moved four kinds of change to
    a report after the merge.
  - 2026-12-03 to 2026-12-07, pull request #2003: the draft was open for about 80 hours (created
    2026-12-03T23:22Z, merged 2026-12-07T07:14Z). Proposal 0167 records the owner's approval on
    2026-12-04. Not measured: the cause of the remaining time.
  - 2026-12-01 to 2026-12-07, sample: 19 pull requests that hold a proposal, among the 300 newest.
    The time from creation to merge has a median of 1.7 hours and a maximum of 19.9 hours (#1962).
    Sub-agent measurement, `gh api repos/typeshade/typeshade/pulls?state=all`.
- Prevented or produced (1):
  - 2026-11-09, `36c0993f`: the cause was change 0111. It rewrote every example and merged under an
    advance approval before the owner saw the result. No later merge of an author-facing form that
    the owner had not seen was found (`git log --grep`, limited search).
- Audit bearing: No finding concerns the entry.
- Tension: With OD-14: for a fix that follows a rule, the owner sees a new refusal sentence after
  the merge. With CM-PRE-MOVE: a pure move merges with no example shown.
- Choices:
  1. Keep. What continues to cost: Each new name, new construct and open choice of meaning takes one
     question and one answer of the owner. The measured wait in the sample is at most 19.9 hours.
  2. Amend. Example wording: Add: "The agent shows the comparison in one message, and asks one
     question for each decision." In practice: The owner reads one message for each decision. The
     content of what the owner approves does not change.
  3. Withdraw. The agent may ask for a decision with no example. Three paragraphs of `CLAUDE.md`
     (Merging) and item 6 of the independent review of `changes/README.md` change. The report
     conditions of OD-14 lose their basis. The case of change 0111 can repeat.

### OD-5

An object is passed as JavaScript passes it, with no qualifier; an entry's I/O stays in the type.
Date: 2026-11-09, replaced 2026-11-16, addition 2026-12-03.

- The owner's words: "배열은 기본적으로 포인터아닌가"; "In/out를 없애고 아에 언어 수준에서 자체적으로 포인터를 처리할까요"
- Costs observed (6):
  - 2026-11-09 to 2026-11-18: commit `16e5465f` (change 0137, 41 files) implemented the wording of
    2026-11-09. The entry was replaced on 2026-11-16. Commit `a39fe483` (#1324, 297 files, 10401
    insertions, 6945 deletions) removed `@inout` and `@out` on 2026-11-18.
  - 2026-12-07, `b65e6a27`: proposal 0142 is `accepted`, not `implemented`. Only stage 1 has merged.
    25 refusal sites in 13 files of `src/` cite "change 0142, stage 2" or stage 3
    (`git grep -n "change 0142, stage" b65e6a27 -- 'src/*.ts' ':!*.test.ts' | wc -l`). Stage 1 is 19
    days old.
  - 2026-11-24, pull request #1451 (`55be263d`): `xs.fill(p)` of a struct copied `p` into each
    element, where JavaScript shares one object. The host saw distinct objects. The fix refuses the
    form as "not supported yet". No test had read the form in either half.
  - 2026-11-16, the entry's own "Cost recorded" line: the compiler must infer where an upload can be
    skipped. `changes/0142-objects-are-references.md` lines 368-370 says "Cost: unknown until
    measured". Inference: no code that infers the skip exists
    (`grep -rniE "written whole|skip the upload" changes docs src` finds none, sub-agent search).
  - 2026-12-03: the sentence "A program never runs with a meaning JavaScript would not give it" had
    two readings for a number. Proposal 0168 asked it as question 1, and the entry gained an
    addition.
  - 2026-11-06 to 2026-12-07: `docs/cpu-inout-benchmark.md` (#1035) measures the `inout` form:
    15.77% and 19.94% lower median in two runs. The form was removed on 2026-11-18. The document is
    still on `main`.
- Prevented or produced (2):
  - 2026-12-07, `b65e6a27`: the 25 sites refuse a form with a sentence. They do not copy an object
    where JavaScript shares it.
  - 2026-11-24, pull request #1451: a silent copy became a refusal that names the entry.
- Audit bearing: Core report, D-5: forward `grad` copies the parameters as `({name, type})` and
  drops `inout`, so the derivative does not write the caller's object. Reverse `grad` refuses the
  same function with `SD0118`. The report cites the entry.
- Tension: With OD-12: Amendment A2 of proposal 0142 (line 507) records "[deviation, open until
  stage 3] The reading refuses more than it must". A form that TypeScript accepts stays refused
  because stages 2 and 3 are not implemented.
- Choices:
  1. Keep. What continues to cost: Stages 2 and 3 of proposal 0142 stay owed. The 25 refusals stay
     until then. The inference of the upload skip stays owed.
  2. Amend. Example wording: Add: "Stages 2 and 3 of proposal 0142 come before the closure of other
     gaps of OD-12." In practice: The order of the work changes. The 25 refusals go before the 61
     open rows of `docs/gap-register.md` are worked. The meaning of the language does not change.
  3. Withdraw. The qualifiers `@inout` and `@out` return. The work to undo is commit `a39fe483` (297
     files), and the form of commit `16e5465f` (41 files) returns. Proposal 0142 and its four
     amendments are withdrawn. 29 proposals cite the entry. The downstream repositories migrate
     again.

### OD-6

Nothing is released yet: the bundled builds were tests. Date: 2026-11-09.

- The owner's words: "아직 정식 릴리즈 전이라 문제 없음 테스트용으로 한것뿐이라"
- Costs observed (0):
  - Not measured: whether a user of vscode-typeshade 0.3.0 or of `@typeshade/mcp` 0.1.0 and 0.1.1
    met a break. The other repositories were not searched. No record of a break was found in this
    repository (`git log -i -E --grep="downstream.*break|broke|broken"`).
- Prevented or produced (3):
  - 2026-11-09 to 2026-11-24: eight changes of meaning or refusals went in with no warning release.
    Seven sentences of `CHANGELOG.md` (dated 2026-11-09 and 2026-11-10 by `git blame`) and commit
    `2dde37cf` (2026-11-24) cite the entry.
  - 2026-11-10, `847d7d35`: the warning `TS8053` of the i32-default window was retired at once (27
    files, 162 insertions, 760 deletions).
  - 2026-11-09: changes 0139 and 0140 rest on the entry. 28 proposals cite it.
- Audit bearing: No finding concerns the entry.
- Tension: With OD-15: on 2026-12-06 the release 0.1.0 was prepared (#2031, #2034), and OD-15 then
  held it. The entry stays in force for longer.
- Choices:
  1. Keep. What continues to cost: No continuing cost was found in this repository. The entry ends
     by itself at the first official release.
  2. Amend. Example wording: Add: "This entry ends when 0.1.0 is published. From that release, Rules
     13.9 and 13.10 apply to every change of meaning." In practice: The end of the entry is written
     down. Nothing changes before the release.
  3. Withdraw. The bundled builds count as releases. Each change of meaning since 2026-11-09 owes a
     warning release: the eight recorded uses, and changes 0139 and 0140. The retired warning
     `TS8053` and its window return.

### OD-7

A number's type is inferred from its uses; there is no default type to learn. Date: 2026-11-09.

- The owner's words: "자동추론으로"
- Costs observed (4):
  - 2026-11-09 to 2026-11-24, `changes/0134-literal-from-use.md`: the proposal gained ten amendments
    (A1 to A10) in 15 days. It is 2244 lines long, and its status is `accepted`.
  - 2026-11-16 and 2026-11-17, Amendment A7 of proposal 0134: the walk "changed values silently"
    (issues #1299 and #1319). At least 13 commits whose subject begins "Refuse" followed between
    2026-11-16 and 2026-11-23. The sub-agent read the subjects, not each diff.
  - 2026-11-17 to 2026-11-23, Amendments A8 and A9: four readings waited for the owner for up to six
    days. Issue #1446 was recorded for a later decision.
  - 2026-12-07, compiler report: CMP-002 (`for (let i = 1.0; …)` becomes `u32` with no word),
    CMP-004 (a false `TS8003` refusal) and CMP-005 (a compound assignment skips the range check) are
    reproduced defects in the code that types a number. Inference: they bear on the entry. The
    report does not name it.
- Prevented or produced (2):
  - 2026-11-10, `847d7d35`: the default-type warning `TS8053` was retired. An author learns no
    default type.
  - 2026-12-07, `b65e6a27`: 26 proposals cite the entry.
- Audit bearing: Compiler report: 3 of its 7 reproduced defects sit in the typing of numbers, and
  `abstract-const.ts` is 3716 lines with six resolvers of one declaration (CMP-026, CMP-043).
  Suspected CMP-009: `const K: i32 = 2.0 * 2` is accepted at module scope and refused in a function.
- Tension: With OD-13: CMP-002 changes a value with no word, which OD-13 forbids. With the addition
  to OD-5 of 2026-12-03: a number's value on the device may differ from JavaScript's value, and
  `changes/0156` line 779 shows the two readings for `3e38 * 10`.
- Choices:
  1. Keep. What continues to cost: The inference stays the place where edge cases are found. Three
     reproduced defects are open in it on 2026-12-07.
  2. Amend. Example wording: Add: "The editor shows the inferred type of each number on hover, and a
     test holds that type for each decision of proposal 0134 in both halves." In practice: An author
     can see the result of the inference. Each decision of proposal 0134 gains a test of the two
     halves. The inference itself does not change.
  3. Withdraw. A number has a default type again, or an author writes its type. Proposal 0134 (2244
     lines; 251 commits name it) is withdrawn. Rules 5.1 and 5.2 change. The warning window of
     `TS8053` returns. 26 proposals cite the entry.

### OD-8

A `"use typeshade"` file can carry a decorator that a library declares. Date: 2026-11-11.

- The owner's words: "shade.ts 안에 커스텀 데코레이터 지원도 추가되어야할 것 같습니다"
- Costs observed (2):
  - 2026-12-07: the proposal that the entry asks for does not exist, 26 days after the entry
    (`ls changes`; no title names a library decorator). Rule 6.7 still refuses a decorator outside
    its list (`TS8028`).
  - 2026-11-11 to 2026-12-07: issue #1253 states the need of `typeshade/radiance`. It is open, with
    0 comments (`gh api repos/typeshade/typeshade/issues/1253`).
  - Not measured: which work of `typeshade/radiance` waits. That repository was not searched.
- Prevented or produced (0):
  - No evidence found. Section 4 gives the searches.
- Audit bearing: No finding concerns the entry.
- Tension: With OD-3: the entry itself says that the proposal shows both readings "with their costs
  against OD-3". The owner has not yet said what a declared decorator does.
- Choices:
  1. Keep. What continues to cost: The need of `typeshade/radiance` stays open until the proposal is
     written and the owner chooses a reading.
  2. Amend. Example wording: Add: "A declared decorator is recorded and reported to a tool. The
     compiler does not run it." (This is one of the two readings that the entry lists.) In practice:
     The open question of the entry is answered. The proposal can be written with one reading.
  3. Withdraw. The entry goes. Rule 6.7 stays as it is. Issue #1253 is closed or answered in another
     way. No code and no proposal exist to undo. 2 commits and 20 proposals name the entry, each as
     "not touched".

### OD-9

A TypeShade program need not translate one-to-one into a target language. Date: 2026-11-16, addition
2026-11-17.

- The owner's words: "typeshade로 작성된 코드가 1:1로 다른 언어로 번역될 필요가 없다는거예요"
- Costs observed (3):
  - 2026-11-16, the entry's own "Cost recorded" line: the size of the emit and the debugging of it
    are the compiler's work. Not measured: no measurement of the debugging cost was found.
  - 2026-11-25 to 2026-12-07, `scripts/bundle-budget.json`, `c4a12d3f` to `b65e6a27`: the budgets
    rose by 4472 bytes (runtime), 2376 bytes (emit) and 2938 bytes (fuse), gzip. Not measured: the
    share of the rewrites under this entry. Commits `7df79690` (change 0161) and `d5a05796` (change
    0169, at most 521 bytes in each cell) name a rewrite as their cause.
  - 2026-12-07, outer report, OUT-X4 with core HOST-10: one entry call has two implementations by
    the place of the call, and no test compares the two paths.
- Prevented or produced (3):
  - 2026-12-02 to 2026-12-03: the entry is the basis of tagged unions (0160), subclass values by a
    tag (0161), function values by a tag (0162) and recursion on an explicit stack (0163,
    `4454ed34`).
  - 2026-12-07, core report, verdict: "no logic that the WGSL backend and the GLSL backend each
    write in full".
  - 2026-12-07, `b65e6a27`: 30 proposals and 61 commits cite the entry.
- Audit bearing: Compiler report, CMP-D02: the layouts of a union, an optional and a function value
  differ, and the report says that the entry lets the compiler choose each form. Outer report,
  OUT-X4: two paths of one entry call (above).
- Tension: With CM-CEILING: features that rest on the entry needed the owner's approval of a ceiling
  rise four times (`c2b394b5` 2026-12-02, `7df79690` 2026-12-03, `05835b85` 2026-12-05, `d5a05796`
  2026-12-07).
- Choices:
  1. Keep. What continues to cost: Each form with no construct in the target adds emit code and
     bundle bytes. The debugging of the emit stays the compiler's work, and its cost stays
     unmeasured.
  2. Amend. Example wording: Add: "A proposal that adds a rewrite states the bytes that it adds to
     each bundle, and the size of the emit for one example." In practice: The cost line of the entry
     becomes a number in each proposal. No form is refused because of it.
  3. Withdraw. A form with no construct in the target is refused again. The proposals that rest on
     the entry are withdrawn or reduced: 0160 to 0163, and parts of 0114 and 0142. 30 proposals cite
     the entry. OD-10, OD-11 and OD-12 cite it as their basis.

### OD-10

TypeShade supports dynamic arrays; the compiler handles their storage. Date: 2026-11-18.

- The owner's words: "typeshade에서 동적 배열을 지원하는 방향이 좋을 것 같아서요. 물론 컴파일러가 처리해줘야겠지만"
- Costs observed (4):
  - 2026-12-07, `b65e6a27`: the run-time heap of the entry is not implemented, 19 days after the
    entry. It is planned only (`docs/typeshade-plan.md`, units A1 to A3; proposal 0144, `accepted`).
  - 2026-12-07, `docs/gap-register.md`, section 3.4: the array rows G-17 to G-24 and G-47 are all
    open. 0 of 9 rows are closed.
  - 2026-11-17 to 2026-11-23: proposal 0114 delivered arrays in stages, with Amendments A1 to A14.
    40 commits name it. Its status is `accepted`.
  - 2026-12-07, outer report, OUT-DL-2: the kernels of `src/algorithms/` repeat bodies, because
    `TS8020` refuses a helper that takes an array with no size. The report says the repeat "can go
    when TS8020 goes".
- Prevented or produced (1):
  - 2026-11-18 to 2026-11-23: kernel functions make and return arrays (`fad9fcec`, `9aa51e4b`), and
    a made array runs on WebGL2 (`75b3ea27`).
- Audit bearing: Outer report, OUT-DL-2 (above). Suspected OUT-S3: `scan`, `compact` and `histogram`
  read at computed indices with no length check on the CPU.
- Tension: With OD-12: the 9 open array rows are forms that TypeScript accepts and the compiler
  refuses as "not supported yet".
- Choices:
  1. Keep. What continues to cost: The heap, the 9 open rows and the rest of proposal 0114 stay
     owed.
  2. Amend. Example wording: Add: "The run-time heap comes after the WebGL2 parity work of OD-15."
     In practice: The order of the work is written down. The 9 rows stay open for longer, by
     decision and not by default.
  3. Withdraw. An array has a size that the compiler knows. The made-array stages of proposal 0114
     (S5, S5d) and proposal 0144 are withdrawn or reduced. 18 proposals cite the entry. No heap code
     exists to undo.

### OD-11

A feature WebGL2 lacks is TypeShade's work to provide, not a reason to drop the tier. Date:
2026-11-23.

- The owner's words: "WebGPU에서는 있는데 WebGL2에는 없으니 안된다 라는건 잘못된거예요"
- Costs observed (5):
  - 2026-11-23 and 2026-11-24: four rounds corrected the words of the documents after the entry. The
    commit titles say "after OD-11 (audit 2)" to "(audit 4)". Round 4 (`61320390`) changed 25 files.
    Proposal 0146 widened its scope three times.
  - 2026-12-06, pull request #2033: the same words were corrected again, 13 days after the entry (41
    files, 626 insertions, 247 deletions). It added `src/webgl2-wording-policy.test.ts`.
  - 2026-12-07, `docs/capability-coverage.md` at `b65e6a27`: 232 of 937 cells of the WebGL2 tier are
    `gap`. The WebGPU tier has 156. Sub-agent count; not re-run.
  - 2026-12-02, `ec1aaa7c`: a fallback of 82 bytes in `typeshade/emit` needed the owner's approval,
    because the ceiling had no room.
  - 2026-12-07, audits: D-6 (the compute-to-fragment lowering), OUT-D6, OUT-D17 and OUT-D18 are
    reproduced defects in the WebGL2 fallback layer.
- Prevented or produced (2):
  - 2026-12-06, pull request #2033: the policy test fails the phrase "WebGPU only". Not measured:
    whether it has failed since.
  - 2026-12-02 and 2026-12-03: fallbacks that name the entry: a single storage struct read
    (`770d5476`) and a compound assignment to the loop element (`9d9f9dc1`).
- Audit bearing: Four reproduced defects sit in the fallback layer. OUT-D18: the WebGL2 RHI takes 5
  pipeline edges that the CPU RHI refuses. No finding says that a form was dropped because "WebGL2
  has no X".
- Tension: With CM-CEILING: the fallback of `ec1aaa7c` waited for an approval of 82 bytes. With
  OD-15: OD-15 holds the first release until the parity work is done.
- Choices:
  1. Keep. What continues to cost: Each missing fallback is open work: 232 `gap` cells. Each
     fallback adds code to a bundle whose ceiling has no room.
  2. Amend. Example wording: Add: "A fallback that costs more than a stated number of bytes, or more
     than a stated frame time, is shown to the owner before it is built." In practice: A costly
     fallback becomes a decision of the owner. The other fallbacks go on as now.
  3. Withdraw. "WebGL2 has no X" is again a reason to refuse a form on that tier. The words of #2033
     (41 files), the policy test and proposal 0146 change. OD-15 loses its basis. 22 proposals and
     56 commits cite the entry.

### OD-12

A form TypeScript accepts is not refused for the compiler's convenience. Date: 2026-12-02.

- The owner's words: "안내가 아니라 왜 안되냐고요. 되는게 개발자가 생각하기에 맞잖아요."
- Costs observed (5):
  - 2026-12-02 to 2026-12-07, `scripts/gap-register-baseline.json`: the open rows went from 47 to
    61, and the closed rows from 1 to 6. The total went from 63 to 87 rows. Gaps are found faster
    than they are closed.
  - 2026-12-02 to 2026-12-05: twelve proposals were opened for gaps (0159 to 0169, 0171). Proposals
    0159 to 0166 are `accepted` and not implemented.
  - 2026-12-03 to 2026-12-07: proposal 0168 was implemented on 2026-12-03 (#1948). Change 0169
    (#2011, merged 2026-12-07) removed its file `const-call.ts` four days later.
  - 2026-12-07, `d5a05796`: change 0169 raised bundle cells by at most 521 bytes each.
  - 2026-12-05, OD-14: proposals 0167 (A1 to A3) and 0171 were proposals for fixes that needed none.
    Proposal 0167 is 1557 lines over 19 commits.
- Prevented or produced (2):
  - 2026-12-02: the entry produced `docs/gap-register.md` (214 lines), its baseline,
    `src/gap-register-ratchet.test.ts` and 276 probes. The register found that the two halves agree
    on all but four probes.
  - 2026-12-02 to 2026-12-07: 6 gaps are closed (`e7cd7519`, `6b51432e`, `6f5796a1`, `9e6bb7ae`,
    `1ad5a753`, `6109cabd`).
- Audit bearing: Core D-2 and compiler CMP-004 are valid programs that the compiler refuses. In the
  other direction, CMP-006, OUT-D9 and OUT-D23 are forms that the compiler accepts and WGSL refuses.
- Tension: With OD-13: the two entries meet on each form that TypeScript accepts and that has no
  single meaning on the GPU. The owner answered that shape three times before OD-13. With
  CM-CEILING: each closed gap adds bytes (`d5a05796`).
- Choices:
  1. Keep. What continues to cost: 61 open rows are owed work. Eight accepted proposals wait for an
     implementation. Each closure adds compiler code.
  2. Amend. Example wording: Add: "The gaps are closed in the order of the register. A gap whose
     closure adds more than a stated number of bytes is shown to the owner first." In practice: The
     order and the cost of the closures become visible. A refusal still does not stand for the
     compiler's convenience.
  3. Withdraw. A refusal may stand because the implementation is costly. The register, its baseline,
     the ratchet test and the probes go or become a list only. The eight accepted proposals 0159 to
     0166 can be withdrawn. 14 proposals cite the entry.

### OD-13

A form with one meaning is read; a form with none or several is refused with its reason; nothing is
dropped with no word. Date: 2026-12-05.

- The owner's words: "답변에 제 의견이 필요한 이유는? 없어도 되는거 아닌가 싶어서"
- Costs observed (1):
  - 2026-12-07, pull request #2062: two cases stayed open (items 2 and 3 of its body), although the
    body gives the reading of the entry for each. Item 2 says "open, for the owner".
  - Not measured: a wrong application of the entry by an agent. The entry is two days old, and the
    conversation record was not searched.
- Prevented or produced (2):
  - 2026-12-05 to 2026-12-07: 5 of 10 pull request bodies that were checked record an application
    (#2011, #2018, #2056, #2062, #2064). Each is a question that did not go to the owner first.
  - 2026-12-07, `b65e6a27`: four test files of `src/compiler/ts/lower/function-signature/` name the
    entry.
- Audit bearing: Seven reproduced defects reach the compile output with no diagnostic. Each is a
  form that the entry forbids to pass with no word. The core report says of D-5: "OD-13 answers it".
  The outer report routes OUT-S11 to "the owner, or OD-13".
- Tension: With OD-12: on pull request #2062, item 2 reads "no meaning, so refused" and item 3 reads
  "one meaning, so read". Both stayed open. With OD-4: the owner sees the application after the
  merge.
- Choices:
  1. Keep. What continues to cost: The agent counts the meanings of a form. When the agent counts
     wrong, the correction comes after the merge.
  2. Amend. Example wording: Add: "When two reviews disagree on the number of meanings of a form,
     the question goes to the owner." In practice: A disputed count becomes a question. An
     undisputed count stays the agent's.
  3. Withdraw. Each such question goes to the owner again, as the three earlier ones did. One
     paragraph of `CLAUDE.md` and commit `524b70e5` (#2029) change. 3 proposals and 4 test files
     name the entry.

### OD-14

The agent decides what the owner's entries already decide, and reports after. Date: 2026-12-05.

- The owner's words: "네" (one answer to the sentence of OD-13 and four more changes)
- Costs observed (2):
  - 2026-12-05, the entry's own "Cost recorded" lines: the owner does not see a sentence that an
    author reads before it merges, and change 5 weakens the guard against a slow growth of the
    bundles.
  - 2026-12-05, `changes/0171-option-object-named-type.md` lines 198-209: the owner's one-word
    answers to 11 questions were recorded as "reading of the orchestrating session (inference, not
    the owner's words)".
  - Not measured: a wrong sentence that merged under changes 2 and 3. The entry is two days old.
- Prevented or produced (2):
  - 2026-12-05 to 2026-12-07: 7 of 150 commits say `Change: none, Rule 6.6`. Each is a fix that
    needed no proposal. Before the entry, proposal 0167 took 1557 lines and 19 commits for three
    such fixes.
  - 2026-12-07, audits: the three reports route each of the 43 defects as a bug fix with no
    proposal.
- Audit bearing: All 43 defects are routed as "bug fix, no proposal". CMP-007, CMP-035, OUT-D6 and
  OUT-D16 cite change 3 for the words of a diagnostic. No report mentions the two independent
  reviews of change 2.
- Tension: With OD-4: resolved in the text by the addition of 2026-12-05. With CM-CEILING: the two
  ceiling rises of 2026-12-05 (`05835b85`, `b5cc2b8a`) cite the owner's approval, so change 5 has
  not yet been used without the owner.
- Choices:
  1. Keep. What continues to cost: The owner reads new refusal sentences in the merge report. The
     record depends on how the agent reads a short answer.
  2. Amend. Example wording: Change 2 adds: "The merge report of a day lists each new refusal
     sentence in one table." In practice: The owner reads one table for a day, not one report for
     each merge.
  3. Withdraw. Each fix that adds a sentence needs a proposal or the owner's "merge" again. Four
     bullets of `CLAUDE.md` (Merging), one paragraph of `changes/README.md` and the addition to OD-4
     change. The 43 fixes of the audits wait for the owner one by one.

### OD-15

The WebGL2 tier reaches parity with WebGPU before the first release, by the roadmap the owner chose.
Date: 2026-12-06.

- The owner's words: "순서: W5→W4→W2→W1→W3→W6 (추천)"; "0.1.0 전 구현부터"
- Costs observed (3):
  - 2026-12-06: release 0.1.0 was prepared (#2031 heads `CHANGELOG.md` "the first official release";
    #2034 records the publisher). The entry then held the publication.
  - 2026-12-07, `b65e6a27`: the roadmap that the entry names, `.omo/plans/webgl2-parity-roadmap.md`,
    is not in the repository (`git ls-tree -r --name-only b65e6a27 | grep -c "^.omo/"` gives 0). The
    baseline cannot show the size of the work.
  - 2026-12-07: workstreams W2, W1, W3 and W6 have no proposal (`ls changes` ends at 0172).
    Inference: the 232 `gap` cells of the WebGL2 tier (see OD-11) are a proxy for the size of the
    work.
- Prevented or produced (1):
  - 2026-12-06: proposal 0172 (W4) and six pull requests of W5 and W4 merged in one day (#2036 to
    #2044).
- Audit bearing: No report names the entry. Inference: OUT-D6, OUT-D17 and OUT-D18 are disagreements
  between tiers, which the parity work meets.
- Tension: With OD-6: the first release, which ends OD-6, waits for the parity work. On 2026-12-06
  the release was prepared and held on the same day.
- Choices:
  1. Keep. What continues to cost: The first release waits for six workstreams. Four of them have no
     proposal yet.
  2. Amend. Example wording: Change the last point to: "0.1.0 is published after W5 and W4. Its
     determinism report lists each open WebGL2 gap." In practice: The release comes earlier, with a
     list of the open gaps. W2, W1, W3 and W6 follow the release.
  3. Withdraw. The release does not wait for parity. The deferral of Rule 10.5 (lowerings #130 to
     #139) returns, or stays lifted by a new decision. Proposal 0172 and the six pull requests stay.
     The roadmap file is outside the repository.

### 3.2 Rules of `CLAUDE.md` that record a decision or an approval of the owner

### CM-OD

An entry of `docs/owner-decisions.md` is a constraint; an agent never proposes its reversal. Date:
2026-11-09 (#1109).

- The owner's words: Pull request #1109: "The owner asked for this to be solved for the future".
  `CLAUDE.md` quotes no words.
- Costs observed (2):
  - 2026-12-07: the owner said "바로잡을 기회가 필요해요". The rule gave no path to review an entry.
    `docs/owner-decisions.md` at `b65e6a27` holds 0 lists "Costs observed" (`grep -c`), and 3 of 15
    entries carry a "Cost recorded" line (OD-5, OD-9, OD-14).
  - 2026-11-09 to 2026-11-16: OD-5 was replaced seven days after it was written. The work of its
    first wording (`16e5465f`, 41 files) was undone.
- Prevented or produced (1):
  - 2026-11-09, pull request #1109: the cause was change 0111, which reversed what the owner
    intended (OD-2). No proposal after that date reverses an entry (`ls changes`, titles read;
    `git log --grep="OD-"`).
- Audit bearing: The reports follow the rule: they send six items to the owner and change no entry.
- Tension: With a review finding: a finding that an entry makes costly is recorded and not acted on.
  Before 2026-12-07 no list held such a record.
- Choices:
  1. Keep. What continues to cost: A cost of an entry reaches the owner only when an agent records
     it and the owner reads it.
  2. Amend. Example wording: Add: "Each entry carries a list 'Costs observed'. A review report gives
     the facts and the choices for each entry at a stated interval." (The owner's decision of
     2026-12-07, OD-16 in draft, has this content.) In practice: The costs become a list in each
     entry. The owner sees them at each review.
  3. Withdraw. An entry becomes one option among others. An agent may propose its reversal. The
     section "The owner's decisions" of `CLAUDE.md` and the precedence list of
     `docs/owner-decisions.md` change. The case of change 0111 can repeat.

### CM-LANG

Reply to the owner in Korean; the repository stays in English. Date: 2026-09-24 (#292).

- The owner's words: Pull request #292: "The owner asked for replies in Korean". `CLAUDE.md` quotes
  no words.
- Costs observed (0):
  - No evidence found. Section 4 gives the searches.
- Prevented or produced (1):
  - 2026-09-24, pull request #292: before the rule, "in a long session the replies drifted back to
    English". No later correction was found
    (`git log --since=2026-09-25 -i --grep="Korean\|in English"`).
- Audit bearing: No report mentions the rule.
- Tension: With CM-STE: a reply in Korean applies the principles of ASD-STE100, and the dictionary
  of that standard is English. No check reads a Korean reply.
- Choices:
  1. Keep. What continues to cost: No cost was found.
  2. Amend. Example wording: Add: "A document that the owner reads to decide carries a summary in
     Korean at its top." In practice: A proposal or a report gains a Korean summary. The rest of the
     repository stays in English.
  3. Withdraw. The agent replies in the language of its choice. One section of `CLAUDE.md` (6 lines)
     and one bullet of Writing go. No script or test exists to undo.

### CM-STE

Writing follows the principles of ASD-STE100. Date: 2026-10-05 (#462).

- The owner's words: Pull request #462: the owner "asked in conversation on 2026-10-05 that every
  reply and every task follow aircraft maintenance practice".
- Costs observed (1):
  - 2026-11-23, `836f4f06`: one commit splits the long sentences of a record of proposal 0134 "under
    ASD-STE100". Not measured: the time that the rule adds to each document.
- Prevented or produced (0):
  - No evidence found. Section 4 gives the searches.
- Audit bearing: No report mentions the rule. The three reports are written under it.
- Tension: With CM-LANG (above). Also: no check enforces the rule
  (`ls scripts | grep -i -E "ste|writing|prose|sentence"` finds none), so a document can break it
  with no signal.
- Choices:
  1. Keep. What continues to cost: Each document and each reply is written under the limits.
     Compliance is not measured.
  2. Amend. Example wording: Add: "A script measures the sentence length of a new document and
     reports it. It does not fail the commit." In practice: The rule gains a measurement. A long
     sentence becomes visible in the report.
  3. Withdraw. The writing bullets of `CLAUDE.md` (about 16 lines) and the mentions in `AGENTS.md`
     and `changes/README.md` go. The existing documents stay as they are. 0 scripts and 0 tests
     exist to undo.

### CM-CFG

Work follows the configuration management functions (identification, baselines, change control,
status, verification, deviations). Date: 2026-10-05 (#462).

- The owner's words: The same request as CM-STE.
- Costs observed (0):
  - Not measured: the time that the verification and deviation blocks add to each pull request.
- Prevented or produced (3):
  - 2026-11-24 to 2026-12-01: pull request bodies carry a verification block that names the checks
    that did not run (#1568, #1687, #1735).
  - 2026-12-03, `d22387ec`: proposal 0168 gained an amendment that records the delivered
    configuration and its deviations.
  - 2026-12-07, audits: each report labels which counts a sub-agent measured and which the
    orchestrator ran again.
- Audit bearing: The reports state their audited commit, their method, and the checks that did not
  run (no Tint, no GPU, no test suite).
- Tension: None found.
- Choices:
  1. Keep. What continues to cost: Each task carries its record. The cost in time is not measured.
  2. Amend. Example wording: Add: "A pull request that changes only documentation gives its
     verification in one line." In practice: The record of a small change becomes shorter. The
     record of a code change stays.
  3. Withdraw. One section of `CLAUDE.md` (6 bullets and 6 steps) and the section "Writing and
     handling conventions" of `changes/README.md` go. The `Change:` trailer and `scripts/changes.ts`
     are older (#221) and stay.

### CM-CONFLICT

When two principles conflict, the agent stops and asks the owner. Date: 2026-11-09 (#1100).

- The owner's words: Pull request #1100: "The owner asked for this rule on 2026-11-09". `CLAUDE.md`
  quotes no words.
- Costs observed (2):
  - 2026-12-05, OD-13: the procedure sent to the owner questions whose answer followed from earlier
    decisions. The owner asked why they needed the owner's opinion.
  - 2026-12-03 to 2026-12-05, proposals 0167, 0169 and 0171: the recorded questions were answered on
    the day they were asked or on the next day. No question that waited more than one day was found.
    Not measured: questions before 2026-12-03.
- Prevented or produced (1):
  - 2026-11-09, `faa04872`: the cause was change 0111, which chose between `docs/roadmap.md` and the
    language's own syntax without asking. No later case was found.
- Audit bearing: No report concerns the procedure. The reports send six items to the owner under it.
- Tension: With OD-13: resolved in the text. A question that OD-13 answers is not a conflict.
- Choices:
  1. Keep. What continues to cost: A question that no entry answers takes one answer of the owner.
  2. Amend. Example wording: Add: "The agent asks all the conflicts of one proposal in one message."
     In practice: The owner answers once for each proposal.
  3. Withdraw. The agent chooses between two principles and records the choice. Five steps of
     `CLAUDE.md` go. The case of change 0111 can repeat.

### CM-COMMENT

Almost no comment in `src/`; a necessary comment begins `Why:`; such comments take at most 1% of the
lines. Date: 2026-11-17 (#1335, #1341).

- The owner's words: "99% 가까운 금지로"; "주석이 꼭 필요한 경우는 1%에 들어갑니다"
- Costs observed (5):
  - 2026-11-24 to 2026-12-01: 50 commits only remove comments, and 85 commits add a test or an
    assert for an invariant that a comment stated
    (`git log --since=2026-11-17 --no-merges -i --grep`, counts by subject; the sub-agent did not
    read each one).
  - 2026-12-01, `efcd93ed`: a review found four removed comments that stated an invariant no test
    held. They came back as `Why:` comments. Commits `e4b0dc24` and `ca945563` of the same day keep
    more.
  - 2026-12-01, `b5807a19`: a moved comment starts a new row of `scripts/comment-baseline.json`,
    which counts as a rise. The split moved "only declarations with no banned comment". The rule
    shaped the split.
  - 2026-11-25, `docs/structure-refactoring-plan.md` line 595: the dry run of a move is refused
    while the unit carries banned comment lines. A file is cleaned of comments first and split
    after.
  - 2026-12-07, `b65e6a27`: 364 commits touched `scripts/comment-baseline.json`
    (`git log --oneline b65e6a27 -- scripts/comment-baseline.json | wc -l`).
- Prevented or produced (2):
  - 2026-11-17 to 2026-12-07: the comment lines of the baseline went from 54,567 in 973 files
    (`49c126fd`) to 19,753 in 517 files (`b65e6a27`).
  - 2026-12-07, audits: OUT-D2 is a comment that states an invariant that the code does not hold.
    OUT-LS-9, CMP-042 and OUT-SM-3 are wrong `Why:` comments. They are cases of the reason that the
    rule gives: a comment goes stale.
- Audit bearing: Both sides. For the rule: the four findings above are stale comments. Against the
  exception: three of them are `Why:` comments, which the check spares. No report says that the
  removal of a comment lost an invariant.
- Tension: With CM-SIZE-400: a file with banned comments cannot be split by a pure move until its
  comments go (`b5807a19`; plan line 595).
- Choices:
  1. Keep. What continues to cost: 517 files stay in the baseline and wait for a removal with tests.
     A `Why:` comment can go stale with no signal.
  2. Amend. Example wording: Change the exception to: "A `Why:` comment names the test or the
     specification that holds what it states." In practice: A `Why:` comment with no test or
     specification behind it fails the check. The three wrong comments of the audits would fail it.
  3. Withdraw. A comment is allowed in `src/` again. To undo: `scripts/comment-policy.test.ts`,
     `scripts/comment-policy.ts`, the bake and removal scripts, the baseline (517 entries) and the
     `Move: comments` mode. The 34,814 removed comment lines do not return by the withdrawal.

### CM-SIZE-400

A file of `src/` has at most 400 lines, comments included. Date: 2026-11-17 (#1336).

- The owner's words: "한 파일당 주석 포흠 400줄이 넘어가지 않도록 프로젝트 구조를 잡고 싶은데"
- Costs observed (7):
  - 2026-11-24 to 2026-12-01: the structure refactoring made 182 commits with a `Move: pure` trailer
    and 49 with `Move: comments` (`git log b65e6a27 --oneline --grep='^Move: pure' | wc -l`).
    `CLAUDE.md` (Sessions and the usage budget) records that its sessions reached the weekly usage
    limit on 2026-11-25, that every session stopped for almost five days, and that one slice session
    cost 47 to 93 US dollars.
  - 2026-11-17 to 2026-12-07: the `.ts` files of `src/` went from 1,035 to 2,599. The non-test files
    of 50 lines or fewer went from 74 to 438 (`git grep -c '' <commit> -- 'src/**/*.ts' 'src/*.ts'`
    at `08cf756e` and `b65e6a27`).
  - 2026-12-01, `955c8b70`: the split of `src/core/cpu-runtime.ts` put two bundles over budget by
    309 and 261 bytes. The commit measures about 7 bytes for each module boundary. Six files were
    folded back into one "to hold the bundle budgets".
  - 2026-11-25, `fec63c18`: "The split adds 17 modules, and no shape of the split avoids the rise."
    Four budgets rose. Since 2026-11-17, 59 commits changed `scripts/bundle-budget.json`, and 46 of
    them have "split", "move" or "fold" in the subject (sub-agent count by subject).
  - 2026-12-01, `4462dd21`: a commit added five lines to a file of the baseline, and
    `scripts/file-size-policy.test.ts` failed. The five lines moved to another file. The first file
    stayed at 1,173 lines.
  - 2026-12-07, `b65e6a27`: 816 commits touched `scripts/file-size-baseline.json`. Inference: the
    file is a point where parallel branches conflict.
  - 2026-12-07, compiler report, section 4.4: six long functions "were not reached" by the
    refactoring, the longest of 1,560 lines. All six sit in files of the baseline. The limit does
    not act on the length of a function.
- Prevented or produced (4):
  - 2026-11-17 to 2026-12-07: the files above 400 lines went from 276 to 175, and the median length
    from 208 to 117 lines. The baseline went from 272 to 171 entries.
  - 2026-12-07, the audit question, a sample of 14 duplicated helpers that the audits name: in 10,
    each copy is older than 2026-11-17. In 4, a feature commit added a copy after that date. In 0, a
    split created a copy. The data shows no link between the limit and the copies. 17 or more
    duplicated-helper findings were not sampled.
  - 2026-12-01 and 2026-12-02: splits removed copies. `b5807a19` removed four copies of `pushDiag`;
    `134e5bf5`, `13618a17` and `d75f628f` removed more.
  - 2026-12-07, compiler report, verdict: "no facade holds a stale copy of moved code".
- Audit bearing: Both sides. The reports name 8 files for their size or their responsibilities, and
  all 8 are in the baseline: the limit has not reached them. The outer report calls
  `runtime/program.ts` (2,196 lines) "the one file where the file size hides repeats". Three
  directories import their own facade (compiler 4.4).
- Tension: With CM-CEILING: a split adds modules, and each module adds bytes to a bundle whose
  ceiling has no room (`955c8b70`: six files folded back into one).
- Choices:
  1. Keep. What continues to cost: 171 files stay in the baseline. Each later split adds modules and
     bytes. The six long functions stay until a rule or a task reaches them.
  2. Amend. Example wording: Change to: "A file of `src/` that is not a test has at most 400 lines.
     A function has at most 150 lines." In practice: 116 test files above 400 lines leave the limit.
     The six long functions enter a new baseline. The number 150 is an example.
  3. Withdraw. No limit holds a file. To undo: `scripts/file-size-policy.test.ts`, the baseline (171
     entries) and the bake script. The splits that are done stay: 1,564 more files than on
     2026-11-17 (new features included). The budget rule for moves (CM-BUDGET-MOVE) loses its cause.

### CM-SIZE-200

200 lines for a file is a goal, not a limit. Date: 2026-11-24 (#1535).

- The owner's words: "강제가 아닙니다. 200줄 안에 들어갈 수 있는 구조가 가능하고 …"
- Costs observed (0):
  - No evidence found. Section 4 gives the searches.
- Prevented or produced (0):
  - No evidence found. Section 4 gives the searches.
- Audit bearing: No report mentions the goal.
- Tension: With CM-ONE-RESP: the rule says "Do not split a responsibility only to reach the number".
  Not measured: whether one of the 577 files of 50 lines or fewer is such a split.
- Choices:
  1. Keep. What continues to cost: No check and no cost were found. For the record: the files above
     200 lines went from 530 to 761 between 2026-11-17 and 2026-12-07, and the median went from 208
     to 117.
  2. Amend. Example wording: Add: "The report of `bun run shape` gives the number of files above 200
     lines." In practice: The goal gains a measurement. Nothing fails.
  3. Withdraw. One paragraph of `CLAUDE.md` goes. 0 scripts and 0 files change.

### CM-ONE-RESP

A file holds one responsibility; one class has one file. Date: 2026-11-24 (#1535).

- The owner's words: "파일 안에 여러 타입 정의부터 클래스가 여러개 정의된다거나 하는 문제도 있을것 같아서요"
- Costs observed (2):
  - 2026-12-01 and 2026-12-02, `e4324be9`, `b9aa0a7f`, `b5807a19`: three commits cut an import cycle
    between a file and the files split from it. Not measured: whether the split made the cycle.
    `docs/structure-refactoring-plan.md` lines 374-376 counts 14 cycles over 184 files before the
    moves.
  - 2026-12-07, compiler report, section 4.4 and CMP-013: three directories import their own facade,
    and `lower/function.ts` line 159 exports `pushDiag` again.
- Prevented or produced (1):
  - 2026-12-07, audits: the reports use the rule as their measure. They name `runtime/program.ts` (9
    responsibilities, 2,196 lines) and `core/host-kernel.ts` (5 or more, 2,392 lines) as the files
    that still break it.
- Audit bearing: For the rule: the files that the reports name for repeated code are files with
  several responsibilities. CMP-041: test support stands in the tree that ships (3 directories,
  1,029 lines).
- Tension: With CM-CEILING: `955c8b70` joined `bitcast.ts` and `half-float.ts` into one file as "one
  concept" to save bytes.
- Choices:
  1. Keep. What continues to cost: No check holds the rule. The two files above stay until a task
     splits them.
  2. Amend. Example wording: Add: "`bun run shape` reports a file that defines more than one class."
     In practice: The rule gains a measurement for one of its cases.
  3. Withdraw. One bullet of `CLAUDE.md` goes. The shape signals of `scripts/code-shape/` stay as
     reports. No file changes.

### CM-TESTLOC

A test file lives beside its source file. Date: 2026-11-30 (#1710).

- The owner's words: ".ts 파일과 .test.ts, .spec.ts 같은 파일은 같은 .ts 위치로"
- Costs observed (2):
  - 2026-11-30 to 2026-12-07: the rule had no check for seven days.
    `scripts/test-location-policy.test.ts` arrived with commit `facfdef4` on 2026-12-07.
  - 2026-12-07, `b65e6a27`: the baseline lists 51 of 1,192 test files that are not beside their
    source. The list has one commit and has not become shorter.
- Prevented or produced (0):
  - No evidence found. Section 4 gives the searches.
- Audit bearing: No report says that the place of a test caused or prevented a defect. CMP-041 and
  OUT-R1 name the policy test as a pin.
- Tension: With CM-SIZE-400: a test file above 400 lines splits before it moves, and test files
  rarely split by a pure move (`docs/structure-refactoring-plan.md` line 352).
- Choices:
  1. Keep. What continues to cost: 51 test files wait for a move. The check is one day old, so no
     result is known.
  2. Amend. Example wording: Add: "A test file that drives one source file and is listed in the
     baseline moves when that source file next changes." In practice: The 51 files move with other
     work, not in a task of their own.
  3. Withdraw. To undo: the policy test (72 lines), the bake script, the baseline (51 entries) and
     one section of `CLAUDE.md`. The tests that already stand beside their source stay.

### CM-MERGE-GREEN

Merge only when every required check is green on the current head; the owner's go-ahead is the
review. Date: 2026-09-23 (#225).

- The owner's words: None recorded. Pull request #225 names no request of the owner.
- Costs observed (1):
  - 2026-11-25, recorded in `CLAUDE.md` (Merging) by `e60a1177`: of 40 merges that were measured,
    none had the tree that its pull request had tested. The rule gained a step: a merge with
    `origin/main` in a scratch worktree, with the policy tests, the type check and the tests of the
    changed files.
  - Not measured: the number of merges that bypassed a red check. No check-run result was read.
- Prevented or produced (0):
  - No evidence found. Section 4 gives the searches.
- Audit bearing: No report concerns the rule.
- Tension: With CM-DRAFT: a draft runs no gate, and a skipped job reports success. A bullet of
  Merging says that `skipped` is not green (#1568, "A limit").
- Choices:
  1. Keep. What continues to cost: Each merge takes the scratch-worktree step when `main` has moved.
  2. Amend. Example wording: Add: "A pull request that changes only documentation merges without the
     scratch-worktree step." In practice: A documentation merge is faster. A code merge keeps the
     step.
  3. Withdraw. An agent may merge on a red check through the owner's account. Three bullets of
     `CLAUDE.md` and `.claude/skills/merge-ready/SKILL.md` change. The ruleset of GitHub stays; only
     the owner changes it.

### CM-PRE-DOCS

Approved in advance: a `Change: none` pull request that edits only documentation or a proposal's
`status` line. Date: 2026-09-24 (`ac3c01bb`).

- The owner's words: None recorded. The owner's account made commit `ac3c01bb` directly, with the
  message "CLAUDE.md 업데이트".
- Costs observed (0):
  - No evidence found. Section 4 gives the searches.
- Prevented or produced (1):
  - 2026-12-07, `b65e6a27`: 2,312 commits carry `Change: none` with a reason (all kinds;
    `git log b65e6a27 --oneline --grep='^Change: none' | wc -l`). Not measured: how many are
    documentation only.
- Audit bearing: No report concerns the kind.
- Tension: With OD-4: the owner does not see a documentation change before it merges. A document can
  state a rule: `CLAUDE.md` and `docs/owner-decisions.md` are documents. The section "The owner's
  decisions" holds a change of an entry to its own pull request, by the owner's words.
- Choices:
  1. Keep. What continues to cost: No cost was found.
  2. Amend. Example wording: Add: "This kind does not cover `CLAUDE.md`, `AGENTS.md` or
     `docs/owner-decisions.md`." In practice: A change of an operating rule always waits for the
     owner. Other documents merge as now.
  3. Withdraw. Each documentation pull request waits for the owner's "merge". One bullet of
     `CLAUDE.md` goes.

### CM-PRE-IMPL

Approved in advance: a pull request that implements an accepted proposal, within what the proposal
declares. Date: 2026-09-24 (`ac3c01bb`); limited 2026-11-09 (`36c0993f`).

- The owner's words: None recorded for the kind. The limit of 2026-11-09 follows the words of OD-4.
- Costs observed (1):
  - 2026-11-02 to 2026-11-09, `36c0993f`: change 0111 rewrote every example and merged under this
    kind before the owner saw the result. The kind was then limited: a new name, a new construct or
    a changed example waits for the owner (CM-NAME-WAITS).
- Prevented or produced (1):
  - 2026-12-07, `b65e6a27`: 1,172 commits carry `Change: NNNN`
    (`git log b65e6a27 --oneline -E --grep='^Change: [0-9]{4}' | wc -l`). `scripts/changes.ts` holds
    each to what its proposal declares.
- Audit bearing: No report concerns the kind.
- Tension: With OD-4: the case of change 0111 (above).
- Choices:
  1. Keep. What continues to cost: An implementation that adds no name merges with no word of the
     owner. The proposal is the only place where the owner sees it.
  2. Amend. Example wording: Add: "The merge report of such a pull request shows one example that
     now compiles or is now refused." In practice: The owner sees each implementation after its
     merge, as OD-14 asks for a fix.
  3. Withdraw. Each implementing pull request waits for the owner's "merge": 1,172 commits in the
     history carry such a trailer. One bullet of `CLAUDE.md` goes.

### CM-PRE-FIX

Approved in advance: a bug fix that needs no proposal. Date: 2026-09-24 (`ac3c01bb`); widened
2026-12-05 (OD-14, change 2).

- The owner's words: None recorded for the kind. OD-14 carries the owner's "네" for the wider
  reading.
- Costs observed (1):
  - 2026-12-03 to 2026-12-05, OD-14: the kind did not say whether a fix that adds a refusal sentence
    is a bug fix. Proposals 0167 (A1 to A3) and 0171 were written for such fixes.
- Prevented or produced (1):
  - 2026-12-07, audits: the three reports route the 43 defects through this kind.
- Audit bearing: Each defect is routed as a bug fix with no proposal. The core report says: "No
  finding needs a change proposal".
- Tension: With CM-CEILING: on 2026-12-07 a fix session shaped its fixes to add no byte, because a
  fix had no path to raise a ceiling (#2073).
- Choices:
  1. Keep. What continues to cost: A fix merges with no word of the owner. The owner reads it in the
     merge report.
  2. Amend. Example wording: Add: "A fix that changes what a program that compiles today does on the
     device is shown to the owner before the merge." In practice: A fix that changes results waits.
     A fix that turns a wrong acceptance into a refusal merges as now.
  3. Withdraw. Each fix waits for the owner's "merge" or a proposal. The 43 fixes of the audits wait
     one by one. One bullet of `CLAUDE.md` and change 2 of OD-14 go.

### CM-PRE-MOVE

Approved in advance: a pull request of `Move: pure` or `Move: comments` commits that
`scripts/move-purity.ts` accepts. Date: 2026-11-24 (`ed5b6b85`).

- The owner's words: "승인"
- Costs observed (2):
  - 2026-11-24, `19fad723`: a range of pure moves could not change the budget file, so "each such
    split needed the owner's 'merge' on a budget pull request". The rule CM-BUDGET-MOVE followed on
    the same day.
  - 2026-11-24, `docs/structure-refactoring-plan.md` line 370: "three reviews of the move-purity
    check broke it through module evaluation". The check that carries the approval was wrong three
    times before it held.
- Prevented or produced (2):
  - 2026-11-24 to 2026-12-01: 182 `Move: pure` commits and 49 `Move: comments` commits merged with
    no question to the owner.
  - 2026-12-07, the sample of 14 duplicated helpers (see CM-SIZE-400): a pure move carried a copy
    unchanged in each case that was read, and created none.
- Audit bearing: No report names a defect that a pure move made.
- Tension: With OD-4: the owner sees no example before such a merge. The approval rests on the
  checker.
- Choices:
  1. Keep. What continues to cost: The checker of `main` is the approval. A fault of the checker is
     a fault of the approval.
  2. Amend. Example wording: Add: "The merge report of a batch of moves lists the files that the
     batch created and their line counts." In practice: The owner sees the result of each batch in
     numbers.
  3. Withdraw. Each pull request of moves waits for the owner's "merge". One bullet of `CLAUDE.md`,
     section 8 of `docs/structure-refactoring-plan.md` and the use of `scripts/move-purity.ts` as an
     approval go.

### CM-PRE-CLEANUP

Approved in advance: an internal cleanup that changes nothing an author or a host can read. Date:
2026-11-25 (`d3e6300f`).

- The owner's words: "추천대로"
- Costs observed (0):
  - No evidence found. Section 4 gives the searches.
- Prevented or produced (2):
  - 2026-12-05 to 2026-12-07: about 15 commits use the wording "Change: none, internal cleanup" (the
    re-export removals of step S13, the RHI conformance suite). Sub-agent count from a listing.
  - 2026-12-07, audits: the core and outer reports route their duplication rows through this kind.
- Audit bearing: The outer report says: "No finding was checked against
  `scripts/bundle-budget.json`: a cleanup that adds a shared module … meets that budget". The kind
  forbids a rise of a budget.
- Tension: With CM-CEILING: the kind raises no number of `scripts/bundle-budget.json`. A cleanup
  that adds a shared module to a bundle with no room cannot use the kind.
- Choices:
  1. Keep. What continues to cost: A cleanup that adds bytes waits, or takes a shape that adds none.
  2. Amend. Example wording: Add: "An internal cleanup that removes a copy that an audit report
     names may raise a budget by the measured amount." In practice: The duplication rows of the
     audits can merge under the kind. (Pull request #2073 holds a rule of this shape for a defect
     fix.)
  3. Withdraw. Each cleanup waits for the owner's "merge". One bullet of `CLAUDE.md` with its five
     conditions goes.

### CM-BUDGET-MOVE

Approved in advance: a budget rise for a range of pure moves, at most 0.2% above `main` and 1% above
the reference. Date: 2026-11-24 (`19fad723`).

- The owner's words: "추천"
- Costs observed (3):
  - 2026-12-07, `CLAUDE.md` (Merging): the kind has 13 conditions. It is the longest bullet of the
    section.
  - 2026-11-24, `19fad723`: the budget had 17 bytes of room, and each new module adds a wrapper. A
    split needs a pull request of its own for the rise, which merges before the moves.
  - 2026-11-25 and 2026-12-02: `fec63c18`, #1870 and #1874 are rises of this kind. #1870 and #1874
    merged in 0.2 hours each.
- Prevented or produced (1):
  - 2026-11-24 to 2026-12-02: the splits went on with no "merge" of the owner for each rise.
- Audit bearing: No report concerns the kind.
- Tension: With CM-SIZE-400: the limit asks for splits, and this kind bounds the bytes that the
  splits may add. At `955c8b70` the bound won, and six files became one.
- Choices:
  1. Keep. What continues to cost: Each split that adds bytes takes a second pull request with 13
     conditions.
  2. Amend. Example wording: Change to: "A pull request of pure moves raises each budget that it
     exceeds to the measured number, inside the ceiling." In practice: The rise travels in the pull
     request of the moves. The ceiling stays the guard.
  3. Withdraw. Each rise for a split waits for the owner. One bullet of `CLAUDE.md` and the section
     "The bundle budget" of `docs/structure-slice-playbook.md` go.

### CM-BUDGET-IMPL

Approved in advance: a budget rise inside a pull request that implements an accepted proposal. Date:
2026-11-25 (`c639bcb9`).

- The owner's words: "추천안대로"
- Costs observed (1):
  - 2026-11-25, `docs/structure-refactoring-plan.md` line 1257: "a budget set to the measured size
    has no headroom". Each next change that adds a byte must raise the number again.
- Prevented or produced (1):
  - 2026-12-02 to 2026-12-04: five implementing commits raised a budget with no separate approval
    (`42f00e4f`, `f4b41e58`, `ec1aaa7c`, `7df79690`, `9be6bc23`).
- Audit bearing: No report concerns the kind.
- Tension: With CM-CEILING: the rise is free up to the ceiling, and three ceilings have no room.
- Choices:
  1. Keep. What continues to cost: The budget file changes with each feature: 211 commits touched it
     by 2026-12-07.
  2. Amend. Example wording: Change to: "The budget of a bundle is its ceiling. A pull request
     records the measured size in `CHANGELOG.md`." In practice: One number guards each bundle. The
     budget file stops changing with each feature.
  3. Withdraw. Each rise waits for the owner. One bullet of `CLAUDE.md` goes.

### CM-BUDGET-MAIN

Approved in advance: a pull request that sets budgets to the measured size of `main` after merged
pull requests met. Date: 2026-11-25 (`c639bcb9`).

- The owner's words: "추천안대로"
- Costs observed (1):
  - 2026-12-01 and 2026-12-02: three commits use the kind (`4ad8098e`, `7413ab16`, `5da39a60`). Each
    follows a red `bun scripts/bundle-boundary.ts` on `main`: pull requests that each passed alone
    measured more together.
- Prevented or produced (1):
  - 2026-12-01 and 2026-12-02: `main` was made green again with no question to the owner, three
    times.
- Audit bearing: No report concerns the kind.
- Tension: With CM-MERGE-GREEN: the kind exists because a check that is green on each pull request
  can be red on `main`.
- Choices:
  1. Keep. What continues to cost: `main` can be red on the budget between a merge and the pull
     request that sets the numbers.
  2. Amend. Example wording: The same example as CM-BUDGET-IMPL: the budget of a bundle is its
     ceiling. In practice: Two pull requests that each fit under the ceiling cannot make `main` red
     on a budget.
  3. Withdraw. A red budget on `main` waits for the owner. One bullet of `CLAUDE.md` goes.

### CM-CEILING

A bundle ceiling of 1% above the reference commit; only the owner's rule raises it. Date: 2026-11-24
(`aee70cb0`); OD-14 change 5 on 2026-12-05; #2073 on 2026-12-07.

- The owner's words: "추천" (2026-11-24); "네" (2026-12-05); "허용합니다" (2026-12-07, pull request #2073,
  open)
- Costs observed (6):
  - 2026-12-02 to 2026-12-07: 11 commits raised a ceiling in six days
    (`git log --oneline b65e6a27 -- scripts/bundle-ceiling.json | wc -l` gives 12, the first creates
    the file). Until change 5 of OD-14 (2026-12-05), each rise needed the owner's approval.
  - 2026-12-07, `b65e6a27`: budget and ceiling are equal for `typeshade/runtime` (183170),
    `typeshade/emit` (127025) and `typeshade/fuse` (126005). `typeshade/algorithms` has 41 bytes of
    room and `typeshade/random` 16.
  - 2026-11-30 and 2026-12-01: three commits shaped code to save bytes. `43bd243e` folds the fields
    of `RunState` because unmangled names cost bytes. `907539e1` shrinks a readback that was 18
    bytes over the fuse ceiling. `955c8b70` folds six modules into one.
  - 2026-12-06, `d3a539cb` (#2045): a rise of one byte needed the owner's words "번들 예산: 예산 1바이트 상향
    (추천)".
  - 2026-12-07, pull request #2073: the session that fixes seven audit defects "began to shape its
    fixes so that they add no byte". The owner's decision there: a budget with no room must not
    shape a fix.
  - 2026-12-02, `ec1aaa7c`: a WebGL2 fallback of 82 bytes waited for the owner's "승인" (see OD-11).
- Prevented or produced (2):
  - 2026-11-24 to 2026-12-07: the ceilings of `typeshade/algorithms` and `typeshade/random` never
    rose.
  - 2026-11-25 to 2026-12-07: each rise above 1% is recorded with its cause in `OWNER_RAISED` of
    `src/bundle-ceiling-policy.test.ts`. The budgets rose by 2.50% (runtime), 1.91% (emit) and 2.39%
    (fuse) since `c4a12d3f`.
- Audit bearing: No report measures a fix or a shared helper in bytes. The outer report says that no
  finding was checked against `scripts/bundle-budget.json`. Fact from #2073: the fixes of the outer
  report met the ceiling on the day of the report.
- Tension: With CM-SIZE-400 (`955c8b70`), with OD-11 (`ec1aaa7c`), with OD-12 (`d5a05796`) and with
  CM-PRE-FIX (#2073): in each case a rule asked for code and the ceiling asked for no byte.
- Choices:
  1. Keep. What continues to cost: Each feature, fallback and fix that adds a byte to runtime, emit
     or fuse meets a ceiling with no room. It takes a rule that covers it or the owner's word.
  2. Amend. Example wording: Change to: "The ceiling of a bundle is its measured size at a release
     plus 2%. It is set again at each release." In practice: Each bundle has room between releases.
     A slow growth is seen at each release, not at each pull request. The number 2% is an example.
  3. Withdraw. The budgets stay and no ceiling bounds them. To undo: `scripts/bundle-ceiling.json`,
     `src/bundle-ceiling-policy.test.ts` with `OWNER_RAISED`, change 5 of OD-14, the ceiling bullets
     of `CLAUDE.md` and the rule of #2073.

### CM-NAME-WAITS

A new author-facing name, a new construct or a changed example waits for the owner's "merge". Date:
2026-11-09 (`36c0993f`); OD-14 on 2026-12-05.

- The owner's words: The words of OD-4.
- Costs observed (1):
  - 2026-12-01 to 2026-12-07: the measured waits are those of OD-4: a median of 1.7 hours and a
    maximum of 19.9 hours over 19 pull requests.
- Prevented or produced (1):
  - 2026-11-09: the cause was change 0111. `src/author-names.test.ts` and
    `src/__api__/author-names.md` hold the list of names. No name that the owner had not seen was
    found after that date (limited search).
- Audit bearing: No report concerns the rule. No audit fix adds a name.
- Tension: With OD-14, change 4: an answer of the owner covers the merge. `changes/0171` lines
  198-203 records the owner's "승인" as a reading of the orchestrating session.
- Choices:
  1. Keep. What continues to cost: Each name and each construct takes one answer of the owner.
  2. Amend. Example wording: Add: "A name that WGSL or ECMAScript already defines, with the same
     meaning, merges with a report after." In practice: A name such as a WGSL built-in function does
     not wait. A name of the extension table of §9 waits as now.
  3. Withdraw. An accepted proposal covers its names. One paragraph of `CLAUDE.md` and the item "A
     new name or a new construct" of OD-14 change. The case of change 0111 can repeat.

### CM-AGENTS-6

At most six sub-agents at a time; stop each when its report is in; a pull request first. Date:
2026-10-13 (#662, cap of three); 2026-11-23 (#1458, cap of six).

- The owner's words: "6개로 상향"
- Costs observed (1):
  - 2026-10-13 to 2026-11-23: the cap was three for 41 days. Not measured: the work that the cap
    slowed.
- Prevented or produced (1):
  - 2026-10-13, pull request #662: the cause was a session with more than five sub-agents that ran
    full test suites at once. The load caused vitest RPC timeouts, and work sat uncommitted in the
    container. Not measured: whether timeouts returned.
- Audit bearing: No report concerns the cap. The compiler report used 11 read-only agents and the
  outer report 6; the reports do not say how many ran at one time.
- Tension: With CM-SESSIONS: six sub-agents in a session, and three child sessions at a time. The
  units differ.
- Choices:
  1. Keep. What continues to cost: No cost was measured.
  2. Amend. Example wording: Change to: "At most six sub-agents that run tests at a time. A
     sub-agent that only reads does not count." In practice: A search or an audit can use more
     readers. The load of test runs stays bounded.
  3. Withdraw. A session starts as many sub-agents as it chooses. Three bullets of `CLAUDE.md` go.
     The same rule stands in four other repositories (#662).

### CM-MODELS

Sonnet and Haiku sub-agents do the work; the session's model orchestrates. Date: 2026-11-23 (#1439).

- The owner's words: "구현이랑 테스트, 기타 작업은 sonnet haiku를 사용하시고 당신은 오케스트레이션을 중심으로해주세요"
- Costs observed (0):
  - No evidence found. Section 4 gives the searches.
- Prevented or produced (0):
  - No evidence found. Section 4 gives the searches.
- Audit bearing: No report attributes a defect to the model that wrote the code. The reports use the
  split: sub-agents read, and the orchestrator ran the reproductions again.
- Tension: None found.
- Choices:
  1. Keep. What continues to cost: No cost was measured. For the record:
     `docs/structure-slice-playbook.md` says that a first pass on 2026-11-24 "had a quarter of its
     results weak or wrong, and a review of a sample missed most of them". It does not name the
     model.
  2. Amend. Example wording: Add: "The session's model writes a change that alters the meaning of a
     program. Sub-agents review it." In practice: The costlier model writes the changes with the
     highest risk.
  3. Withdraw. The session's model may do each kind of work. Four bullets of `CLAUDE.md` go. Not
     measured: the change of cost.

### CM-SESSIONS

A new session for each batch; at most three child sessions; small workflows; push before a turn
ends. Date: 2026-11-30 (#1687).

- The owner's words: "네 추천대로"
- Costs observed (0):
  - Not measured: the cost of the rule itself (the start of a new session, the repeat of context in
    each prompt).
- Prevented or produced (2):
  - 2026-11-25 to 2026-11-30, the cause: `main` has 0 first-parent commits between 2026-11-25 18:35
    and 2026-11-30 14:00 (+0900) (`git log --first-parent --since --until | wc -l`). Pull request
    #1687 records slice sessions of 46.76 to 93.39 US dollars and one-task sessions of 0.37 to
    12.80.
  - 2026-11-30: the rule produced `.claude/skills/safe-archive/SKILL.md` and
    `.claude/skills/merge-ready/SKILL.md`. Not measured: work lost since that date. No second stop
    on the usage limit was found in the history.
- Audit bearing: No report concerns the rule.
- Tension: With CM-BATCH: the batches of 2026-12-01 and 2026-12-02 merged 14 `refactor/m*` branches.
  Not measured: how many child sessions ran at one time.
- Choices:
  1. Keep. What continues to cost: No cost was measured.
  2. Amend. Example wording: Add: "A report to the owner states the cost of the session in US
     dollars when the record gives it." In practice: The owner sees the cost of each batch.
  3. Withdraw. A session may take a second batch and run more child sessions. One section of
     `CLAUDE.md` (6 bullets) and one skill go. The stop of 2026-11-25 can repeat.

### CM-DRAFT

A pull request stays a draft while the work goes on; CI runs once, when it is marked ready. Date:
2026-11-24 (#1568).

- The owner's words: "CI랑 관계없이 로컬에서 먼저 처리한 다음, 머지 직전이 아니라면 CI는 넘기는 방법은 안될까요"
- Costs observed (3):
  - 2026-11-24, pull request #1568, "A limit": a skipped job reports success. Between the ready
    event and the new run, the head shows the checks of the draft. A bullet of Merging was added to
    cover that.
  - 2026-12-07, a sample of 16 merged pull requests: 10 had a ready event. Pull request #2011 had 11
    commits after it, and #2049 had 3. Not measured: how many of those commits followed a red check.
  - 2026-12-07, the same sample: 6 of 16 had no ready event in their timeline (#2057, #2046, #2039,
    #2037, #1916, #2051). Not measured: which checks ran on them.
- Prevented or produced (1):
  - 2026-11-24, pull request #1568: before the rule, each push to a pull request ran up to 28 jobs,
    and "the runners became the limit of parallel work". Not measured: the runner minutes saved.
- Audit bearing: No report concerns the rule. The three reports are draft pull requests.
- Tension: With CM-MERGE-GREEN: the checks of a draft are not green, and a skipped job looks green.
- Choices:
  1. Keep. What continues to cost: A failure that only CI finds is found late, at the ready event.
     The local gates are the agent's to run.
  2. Amend. Example wording: Add: "A draft runs `typecheck + unit` on each push. The other gates run
     at the ready event." In practice: One gate reports early. The runner cost rises by one job for
     each push.
  3. Withdraw. Each push runs each gate: up to 28 jobs (#1568). Three workflows (`ci.yml`,
     `package-smoke.yml`, `downstream.yml`) and three sections of `CLAUDE.md` change.

### CM-BATCH

The structure refactoring merges in batches through milestone branches. Date: 2026-12-01 (#1735).

- The owner's words: "러너는 병합 목록을 모아서 한번에 하는걸로"; "깃 브렌치 전략 사용해주시고, 마일스톤으로 잡아줘요"
- Costs observed (2):
  - 2026-12-01, `docs/structure-slice-playbook.md` lines 148-188: the procedure is 13 steps, with a
    failure path of 4 steps.
  - 2026-12-01, the same section: a batch range carries no `Move:` line, so the check of CM-PRE-MOVE
    runs on the items and not on the batch pull request.
- Prevented or produced (1):
  - 2026-12-01 and 2026-12-02: four batch pull requests merged milestones M1 to M4 (#1791 with 30
    commits, #1793 with 17, #1857 with 38, #1915 with 23). CI ran once for each batch.
    `docs/structure-slice-playbook.md` lines 35-43 gives about 128 runner minutes for one merge.
- Audit bearing: No report concerns the rule.
- Tension: With CM-PRE-MOVE (above).
- Choices:
  1. Keep. What continues to cost: A red check on a batch holds each item of the batch.
  2. Amend. Example wording: Add: "A batch holds at most a stated number of items." In practice: A
     red batch holds fewer items.
  3. Withdraw. Each slice merges by itself, with one CI run each. One section of the playbook,
     section 6.7 of the plan, one bullet of `CLAUDE.md` and 7 milestones go.

### CM-PROPOSAL

A change to a rule, an export, a surface section, a code or an example needs an accepted proposal of
`changes/`. Date: 2026-09-23 (#221); the owner's decisions on it: 2026-11-09 (OD-4), 2026-12-05
(OD-14).

- The owner's words: None recorded for the process. `changes/README.md` gives its cause: pull
  requests #209 and #195 broke pages of the site.
- Costs observed (4):
  - 2026-12-07, `b65e6a27`: `changes/` holds 166 proposals in 74,204 lines. 48 of them carry
    amendments (289 headings "Amendment A…"). Sub-agent count.
  - 2026-12-07, `b65e6a27`: 59 proposals are `accepted` and not `implemented`
    (`git grep -h "^status:" b65e6a27 -- 'changes/0*.md' | sort | uniq -c`).
  - 2026-09-23 to 2026-12-06: 165 proposals in 11 weeks, a median of 16 a week.
  - 2026-12-03 to 2026-12-07: proposal 0167 took 1,557 lines and 19 commits for three fixes that
    OD-14 later called bug fixes.
- Prevented or produced (2):
  - 2026-12-07, `b65e6a27`: 100 proposals are `implemented`. `scripts/changes.ts` (620 lines) holds
    each commit to what its proposal declares.
  - 2026-12-07, `b65e6a27`: 3,484 commits carry a `Change:` trailer (1,172 with a number and 2,312
    with `none`).
- Audit bearing: Each report says that no finding needs a change proposal. The 43 defects are places
  where the code does not follow a rule that a proposal or a rule already states.
- Tension: With OD-14, change 2: resolved in the text by an exception paragraph of
  `changes/README.md`.
- Choices:
  1. Keep. What continues to cost: Each change of the surface takes a proposal. The 59 accepted
     proposals are a queue of promised work.
  2. Amend. Example wording: Add: "A proposal that is `accepted` for more than a stated number of
     days with no implementing commit is shown to the owner in the next review." In practice: The
     queue of 59 becomes visible, and the owner can withdraw an item.
  3. Withdraw. A change of the surface needs only a pull request. To undo: `changes/README.md`, the
     template, `scripts/changes.ts`, its test and `scripts/downstream-impact.ts`. The 166 records
     stay as history.

### 3.3 Rules of `CLAUDE.md` with no recorded words of the owner

The commit or the pull request that added each of these rules records no request of the owner for
it. They are listed so that no rule is left out. The report gives no choices for them, because no
decision of the owner is on record to keep, amend or withdraw.

- X-BOTH, "A test reads both halves", 2026-09-24 (#244). The cause was a measured mismatch: a
  runtime-sized array's `.length` was `u32` to the compiler and `number` to the editor. At
  `b65e6a27`, 316 files use `bothTake`, `bothRefuse` or `bothHalves`, and the list `KNOWN` of
  `src/both-halves-policy.test.ts` went from 27 files to 0. Audits: 10 of the 43 defects are a
  disagreement of the compiler and the editor (sub-agent classification): OUT-D8, D9, D10, D11, D22
  to D27. The reports ask that each fix adds a `bothTake` or `bothRefuse` test.
- X-WORKER, "A test leaves the worker as it found it", 2026-11-30 (#1687). The owner asked on
  2026-11-30 to apply the suggestions of a usage report; this rule is one of them. The cause: the
  test of `0e7cecf8` (#1659, 2026-11-25 16:20 +0900) failed on `main` until `ce81d834` (#1679,
  18:01), 101 minutes. Five pull requests failed on it. The rule produced
  `src/vitest-isolation-policy.test.ts` and `src/core/testing/call-layer-defaults.ts`. Not measured:
  failures that these guards caught.
- X-GRAPH, "Use codebase-memory-mcp for every structural question", 2026-09-22 (#163). No cost and
  no benefit was measured.
- X-PROSE, "The prose follows the code", 2026-09-23 (#219). The cause was measured on `main`: 43
  dead paths and 13 stale citations. Not measured: its cost for each commit.
- X-PUSH, "Before pushing, run the gates that the change can reach", 2026-09-24 (#245). Pull request
  #245 says that the rule "comes out of the session insights". The edit of 2026-11-24 (#1568)
  belongs to CM-DRAFT.

## 4. Items with no evidence either way

2 items have no measured cost and no measured fact under "prevented or produced":

- CM-SIZE-200. Searched: the line counts of `src/` at `08cf756e` and `b65e6a27`; `grep -n "200"`
  in `docs/structure-refactoring-plan.md`; the three audit reports. The goal has no check, so no
  commit or pull request names it as its cause.
- CM-MODELS. Searched: pull request #1439; `git log --grep="sub-agent\|subagent" -i` (13
  commits); `grep "Sonnet\|Haiku"` in the three audit reports (no match). No record gives the
  model that wrote a defect, and no record compares the cost or the quality of the models.

6 more items have no measured cost, and at least one fact under "prevented or produced": OD-6,
CM-LANG, CM-CFG, CM-PRE-DOCS, CM-PRE-CLEANUP, CM-SESSIONS.

4 items have at least one measured cost, and no fact under "prevented or produced": OD-8, CM-STE,
CM-TESTLOC, CM-MERGE-GREEN.

## 5. What was not searched, and checks that did not run

### 5.1 Not searched

- The conversation records of the sessions. A correction that the owner made in a conversation,
  and that no commit or pull request records, is not in this report. A break of the rule CM-LANG
  can only be seen there.
- The other repositories: `typeshade/radiance`, typeaudio, typeplot, vscode-typeshade,
  `@typeshade/mcp`, the site. The costs of OD-1, OD-2, OD-5, OD-6 and OD-8 for them are not
  measured.
- The check-run results of GitHub. The number of red runs of each policy test, the number of
  merges on a red check, and the cause of the commits after a ready event are not measured.
- The pull requests before 2026-12-01, for the waits of the owner. Only the 300 newest were read.
- The review threads of the pull requests.
- The roadmap `.omo/plans/webgl2-parity-roadmap.md` of OD-15. The file is not in the repository.
- The cost in tokens, in time or in runner minutes of each rule, where no document records it.
- The 17 or more duplicated-helper findings of the audits that the sample of 14 does not hold.
- The diff of each of the 13 "Refuse" commits of proposal 0134, the 50 comment-removal commits,
  the 85 invariant-test commits and the 46 budget commits. The sub-agents counted them by subject.

### 5.2 Measured by a sub-agent and not run again

- The counts of `docs/capability-coverage.md` (232 `gap` cells of 937 on WebGL2, 156 on WebGPU).
- The sample of 19 proposal pull requests (median 1.7 hours, maximum 19.9 hours), and the sample
  of 16 pull requests for the ready event.
- The sample of 14 duplicated helpers, and the first commit of each copy.
- The classification of the 43 defects (section 1.5).
- The counts of files that carry a stage attribute (711), of proposals with amendments (48, with
  289 headings) and of lines of `changes/` (74,204).
- The line counts of the non-test files of `src/` (74 and 438 files of 50 lines or fewer).
- The history of `CLAUDE.md` (the pull request of each section, and its body).

### 5.3 Checks

- Functional verification: none applies. This pull request changes one document and no code.
  The unit tests, the build, the lint and the GPU gates did not run.
- Document audit, 2026-12-07, on the head of the branch `claude/review-owner-decisions-2026-12`:
  `bun run docs:impact`, `bun run docs:refs`, `bunx prettier --check` on this file, and
  `bun run precommit --message-file` with the commit message. The pull request gives the results.
- This file carries a `doc-refs: skip-file` marker. It names files of other branches
  (`docs/audits/`), a file that change 0169 removed (`const-call.ts`) and a file that the baseline
  does not hold (`.omo/plans/webgl2-parity-roadmap.md`).
- No independent review of this report ran.
