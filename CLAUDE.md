# Repository operating rules

Read `docs/owner-decisions.md` before anything else: it records the owner's decisions about
what TypeShade is, and it takes precedence over every other document here (The owner's
decisions, below). Then read `AGENTS.md`: it is the architecture guide (one IR, three backends, the pass
pipeline, the gates) and `src/AGENTS.md` the map of `src/`. This file is the shared source
of operating rules for every agent working here. Claude-specific integrations are named
explicitly below.

## The owner's decisions

`docs/owner-decisions.md` holds the owner's decisions, each in the owner's words with its date.
An agent treats each entry as a constraint, not as one option among others.

- Never propose, recommend or offer as an option a design that reverses an entry, unless the
  owner asks for that in the conversation.
- Before recommending anything, check it against every entry, and cite the entries it rests
  on. A recommendation the owner accepts ("추천대로") must not reverse an entry.
- A review finding, a measurement or a tool's behaviour that an entry makes costly is recorded
  as a cost of the entry. It never becomes a reason to change the design against the entry.
  Show the cost to the owner, who alone can change an entry.
- Where another document can be read against an entry, follow the entry and fix the other
  document in its own pull request.
- When the owner states a new decision about what TypeShade is, record it as a new entry, in
  the owner's words with the date, in a pull request that changes `docs/owner-decisions.md`
  only.

## The language of the conversation

Answer the owner in Korean, every reply, from the first to the last of a session: a status
report, a question, a summary after a merge. What goes into the repository stays in English as
it is: code, comments, commit messages, pull request titles and bodies, proposals and every
document in the tree.

## Writing and configuration management

Every reply to the owner and every task follows two disciplines from aircraft maintenance
practice. The writing follows the principles of ASD-STE100, Simplified Technical English. The
work follows the configuration management functions of SAE EIA-649 and ISO 10007. Both are
local conventions, and they claim no compliance or certification (`changes/README.md`, Writing
and handling conventions). `AGENTS.md` (Controlled proposals and everyday answers) applies the
same principles to proposals and answers.

**Writing.**

- Keep descriptive text and procedures apart. Write a procedure as numbered steps in the
  imperative, with one action in each step.
- Give each sentence one topic. Keep a step to 20 words and a descriptive sentence to 25. Give
  each paragraph one topic.
- Use one term for one thing. Use the exact identifier of each file, symbol, check and command.
- Use the active voice when the actor is known. Do not invent an actor.
- Put a warning before the step it applies to. Name an action that cannot be undone (a merge,
  a force push, a deletion) before it is done.
- Keep facts, inferences, proposals, decisions and observed results apart. Label each one when
  the difference matters.
- A reply in Korean applies these principles in Korean: short sentences, one topic in each, one
  action in each step, the same term for the same thing. ASD-STE100's dictionary is English and
  governs only English text.
- Write a request for the owner's decision as a numbered list. Give each item its action, its
  reason, its risk and whether it can be undone. Put the recommendation first.

**Configuration management.**

- Identification. Name each configuration item by its identifier: a repository, a branch, a
  commit, a pull request, a proposal, a submodule pin, a release or a required check. "The
  latest" is no identifier. A commit hash is one.
- Baselines. `main` at a commit is this repository's baseline. The merged revision of an
  accepted proposal is the approved design. A downstream repository's pin of this compiler is
  that repository's baseline of it.
- Change control. Change a baseline only through a pull request. A change to the language also
  needs an accepted proposal (`changes/README.md`). The approval is a review, the owner's
  go-ahead in the conversation, or the decision of the orchestrating agent under OD-17 (Merging). A change does only what its record declares. To do
  more, amend the record first. One record carries one change, so two unrelated changes are
  two pull requests.
- Status accounting. Record the status of each request and each change: not started, in
  progress or done, and for a proposal its lifecycle state. A status report names each one with
  its identifiers. List each open item with its reason and its next action: deferred work, an
  open deviation, a check that is not green.
- Verification and audit. Support a claim of completion with the checks that actually ran:
  the command or check, the date, the configuration (commit, tool versions) and the result.
  Functional verification (the tests and gates) and the document audit (the documents and
  records match the delivered configuration) are separate. One does not replace the other.
  Report a check that did not run as not run.
- Deviations. Record each difference between the approved text and the delivered work, on the
  pull request and in the proposal's record, with its disposition: closed, made part of the
  approved text by an amendment, or open.

Each task runs in the order of a maintenance task card:

1. Identify the request, the configuration items it touches and their baselines.
2. Find the change record that authorizes the change, or open one.
3. Make the change inside what that record declares.
4. Verify the change with the functional checks and the document audit.
5. Record what was done, on which configuration, what was verified and what remains open.
6. Report the status of every request to the owner.

## Use codebase-memory-mcp for every structural question

`.mcp.json` registers [codebase-memory-mcp](https://github.com/DeusData/codebase-memory-mcp)
(`npx -y codebase-memory-mcp`), a code-intelligence server that indexes this repository into a
knowledge graph of functions, calls, imports and tests. Prefer its answers to walking
1500-line files with grep: the same question costs a fraction of the tokens and returns file
and line ranges.

**At the start of a session**, make sure the graph exists and follows the branch:

- MCP tool: `index_repository` with `repo_path` set to the repository root.
- Without the MCP tools (a server registered mid-session is not loaded until the next
  session): `npm install -g codebase-memory-mcp` once, then
  `codebase-memory-mcp cli index_repository --repo-path <repository root>`. The CLI runs the
  same engine and gives the same answers; `codebase-memory-mcp cli <tool> --help` lists the
  flags. The project name is the absolute path with `/` replaced by `-`
  (`codebase-memory-mcp cli list_projects` shows it).

Indexing takes about ten seconds. Re-index after each commit.

**While working:**

- `search_graph` (a name pattern, optionally a label such as `Function`, `Variable`,
  `Interface`, `Struct`) finds a symbol with its file and line range.
- `get_file_outline` outlines a large file (`expression-call.ts`, `function.ts`, `glsl.ts`,
  `node.ts`, `intrinsics.ts`) before you edit it; `get_code_snippet` reads one function.
- `trace_path` lists a function's callers and callees. Do this before changing any
  function's contract: the front end, the three backends and the CPU oracle share one IR,
  and a caller you did not see is where drift starts.
- `search_code` is the indexed grep; `get_architecture` is the overview.
- `detect_changes` (base branch `main`) after implementing and before committing: the
  symbols the diff touches and their inbound blast radius. Run the tests of the affected
  callers, and hand the list to a reviewer.

`.codebase-memory/` (the artifact the indexer may write at the root) is gitignored; never
commit it.

## The prose follows the code

The graph covers code, not prose, so it cannot tell you which sentence your change made false.
`AGENTS.md#docs-follow-the-code` is the procedure; for every agent it comes down to:

<!-- LINT.IfChange(the-prose-follows-the-code) -->

- Before implementing a change to a design rule, a public export, a surface section, a
  diagnostic code or the set of examples, find its accepted proposal in `changes/`. If there is
  none, stop and draft one (`changes/TEMPLATE.md`): list what it touches and what the site and
  the editor will owe, and open it as its own pull request for discussion. Do not implement
  until it is merged as accepted. Each implementing commit says `Change: NNNN`; a caught change
  that truly needs none says `Change: none, <reason>` (`changes/README.md`). A fix that makes
  the compiler follow an existing rule or an entry of `docs/owner-decisions.md` needs no
  proposal, also when it adds a refusal sentence or a surface row. Its commit says
  `Change: none, <rule or entry>`, and the conditions of OD-14 hold.
- Before committing, run `bun run docs:impact` and work through its list: fix every _must fix_
  item, read every _review_ item and fix whatever is no longer true in the same commit. A path,
  anchor, rule or script you name must exist (`bun run docs:refs`).
- After editing `docs/language-design.md`, the surface document or a test that carries a
  `Verifies: Rule N.M` tag, run `bun run reqs:sync` and `python scripts/doorstop-check.py -C`,
  and work through what it flags as `reqs/README.md` says. A new item needs
  `doorstop review <ID>` after a person reads it. Install Doorstop once with
  `pip install doorstop==3.2`.
- An agent runs `doorstop review <ID>` and `doorstop clear <ID>` itself, in the main session
  and in a child session, for each item that it read and that still holds. The commit and the
  pull request list each ID and what the agent read. The owner gave this rule on 2026-12-10:
  "이거는 앞으로 에이전트가 할 수 있게 바꿔주세요". The `autoMode.allow` entry of
  `.claude/settings.json` tells the auto mode classifier so.
- When you edit inside a `LINT.IfChange` block, edit its `ThenChange` targets too.
- Install the shared Git hooks with `bun run hooks:install` to check commits made by any
  agent or person. `pre-commit` checks the active index's files; `commit-msg` checks proposal
  scope, `ThenChange` waivers and the review trailer against the actual message. The checks
  use an exported index snapshot, so partial staging and `git commit -a` are read as Git
  will commit them. Run `bun run precommit` for staged file checks, or
  `bun run precommit --message-file <path>` for both files and the pending message.
  `.claude/settings.json` retains the same policy as an early working-tree preflight.
  A commit that reaches past its proposal needs the proposal widened first, in its own
  pull request. Open review items are the one thing a message can answer, with a
  `Docs-Impact:` trailer that says what you read and found. Never write the trailer,
  `NO_IFTTT=`, a `Change: none` line, `doorstop review` or `doorstop clear` without reading
  the listed locations: each is a claim a reviewer relies on. Local hooks are opt-in and
  `--no-verify` can bypass them; they do not replace CI.

<!-- LINT.ThenChange() -->

## The language design rules are normative

The language design rules are `docs/language-design.md`, and they are normative. Every change
to what an author can write (a name, a type, a spelling, a refusal) cites the rule it rests
on, by number, in the issue or the pull request. A change the rules do not cover changes the
rules first, in the same pull request, and only then moves the surface. A name an author can
write comes from WGSL, from ECMAScript as TypeScript spells it, or from the enumerated
extension table in that document's §9; a compiler-internal helper never becomes one.

When two principles or rules point different ways, the agent does not choose between them.
An example is `docs/roadmap.md`'s "ordinary TypeScript first" against the language's own syntax:
change 0111 chose the first without asking, and it replaced `@vertex` with `vertex(f)`.

1. Stop before the proposal or the change takes a side.
2. Name both principles with their sources (file and rule or section).
3. Show what each choice does to one example an author writes.
4. Ask the owner, in the conversation, which one holds.
5. Record the owner's decision and its date in the proposal.

A conflict found after acceptance is asked the same way, before the implementation goes on.

A question that OD-13 answers is not such a conflict. The agent applies OD-13
(`docs/owner-decisions.md`), records the application in the pull request, and reports it to the
owner after the merge. A question that no entry answers keeps the procedure above.

## A test reads both halves

A `"use typeshade"` program is read twice: by the compiler (`compile()`: its diagnostics, the
WGSL and GLSL, the CPU oracle) and by the editor (the language service over the ambient library:
its diagnostics, hover and completion). Rule 12.7 makes the two one vocabulary, and a test that
reads one half passes while the other disagrees. A runtime-sized array's `.length` was a `u32` to
the compiler and `number` to the editor, and no test failed.

- A test of something an author can write, or of a refusal, asserts both halves on the same
  source: `compile()`'s diagnostics (code and text, Rule 12.5) or its emit, and the language
  service's `getDiagnostics`, plus `getHover` where the type is the point.
  `src/language-service/ambient-parity.test.ts` is the shape for a program the two must agree on.
- Write that assertion with `bothTake` or `bothRefuse` of `src/testing/both-halves.ts`.
  `src/both-halves-policy.test.ts` fails a new test file that names a `TS8xxx` code and never
  reads the language service.
- A front-end refusal that stands in for a Tint error (Rule 12.6) is measured against Tint once,
  with its valid neighbours, so it neither misses what Tint refuses nor refuses what Tint accepts
  (Rule 13.3).
- When a bug reached `main` past the tests, its fix says in the pull request which half the tests
  read, and adds the test for the half they missed next to the fix.

## A test leaves the worker as it found it

Most test files run in workers that keep their modules from one file to the next (`--no-isolate`
in `scripts/run-tests.ts`). A test that depends on the order of the files passes in one run and fails
in the next. On 2026-11-25 such a test was red on `main` for 100 minutes, and five pull requests
failed on it.

- A test file that calls `mock.module`, `jest.mock` or `resetModules` is listed in `MOCKS` of
  `scripts/test-groups.ts`, so that it runs isolated. Without isolation `resetModules` leaves the
  next files of the worker with two copies of each module that it reloads. `vi.mock` and `vi.doMock` are refused: under
  Bun 1.5 they do not reach a module that the code under test imports. `scripts/test-groups.test.ts` fails a file that is not listed.
- A test that changes the state of the call layer with `configure()` restores it in an
  `afterEach` or a `finally`, so the state is the default after every test. A `beforeAll` that
  calls `configure()` is wrong for the same reason: use `beforeEach` and `afterEach`.
  `configure({})` restores the tier preference and the flavor of the emulated double, and
  `configure({ runtime: null })` restores the runtime.
  `src/core/testing/call-layer-defaults.ts` is a global `afterEach` that bunfig.toml preloads. It
  checks the state after every test and fails the test that left it changed, with the path of its
  file in the message. A preload `afterAll` runs once for each worker, not once for each file,
  so it could not name the file. `src/core/testing/call-layer-defaults.test.ts` runs two files in
  one `--no-isolate` worker and expects the leaking one to fail. Measured on 2026-12-21, 110 files
  of `src/core` with four workers: `--isolate=modules` took 43.6 s on average, `--no-isolate` took
  35.7 s (4 runs each, +22%), so the shared group keeps `--no-isolate`.
- When a `unit shard` job fails a test that the diff does not touch, do not re-run the job first.
  Bun hands the files to the workers as they become free, so a re-run can give another order.
  Read the order of the files of the failing worker from the log. Run the failing file after the
  files that came before it, in one worker:
  `bun test --parallel=1 --no-isolate --timeout=90000 --files-from=<list in the failing order>`.
- The fix of such a test is a pull request of its own. It merges before the pull requests that
  wait on it.

## A bug issue has a reproduction file

The owner asked for this on 2026-12-29: "가능하면 이슈를 추가할 때 에이전트가 이런 방식으로 하도록
해주실래요?" (English: if possible, make agents work this way when they add an issue). An issue in
prose does not show when it is fixed, and a test does.

When you file an issue about a wrong value, a false refusal or a missed refusal:

1. Search the open issues and `src/testing/issue-cases/` for the same defect.
2. File the issue with its program, the right result, the measured result and the commit.
3. Add `src/testing/issue-cases/<issue number>.ts`. The row `testing/issue-cases/` of
   `src/AGENTS.md` says how to write one.
4. Take `want` from TypeScript, a rule or an entry of `docs/owner-decisions.md`. Never take it from
   what the compiler gives.
5. Run `bun scripts/run-tests.ts src/testing/issue-cases.test.ts`.
6. Push the file in the pull request that found the defect, or in one that collects such files.
   The file does not count as a second change of that pull request. The owner approved this on
   2026-12-29: "네, 재현 파일은 발견한 PR에 함께 넣어도 됩니다".

An issue needs no file when the test cannot show it: only a GPU target shows it, or it is about host
code, the words of a diagnostic, several files, time or memory, or an open question of design. Say
in the issue which of these holds.

- A fix that gives the wanted result removes `now` from the form, in the same pull request. For
  another wrong result, find out why it changed before you update `now`.
- Do not close an issue only because its file has no `now`. Read the whole issue and its comments
  first. The files do not run WGSL or GLSL, so run the shader too when the issue is about generated
  code: on 2026-12-29 the case of #3146 gave the right value, and its shader did not compile.
- `bun run issues:status` lists the issues whose file and state on GitHub disagree.

## Comments

The owner's rule, given on 2026-11-17: "99% 가까운 금지로". A comment cannot be enforced and it
goes stale, so the code carries the knowledge instead.

- Write no comment in a file of `src/`. Name the thing so that the code says it. Hold an
  invariant with a test or an assert. Put the reason for a change in the commit message.
- Two kinds of comment stay: a marker that a check reads (`Verifies: Rule N.M`,
  `Implements: Rule N.M`, which `reqs/` reads, and `LINT.IfChange`), and the doc comment of a definition of `src/__api__/surface.md`, which the
  API reference and the editor's hover show.
- A comment that is truly necessary stays too. The owner said on 2026-11-17: "주석이 꼭 필요한 경우는
  1%에 들어갑니다. 그런것만 있으면 돼요". It states what no name, test or assert can: where a
  method comes from, or what a target or a specification forces. Begin it with `Why:`. The check
  spares it, and fails when these comments take more than 1% of the lines of `src/`.
- `scripts/comment-policy.test.ts` fails a file that has more comment lines than
  `scripts/comment-baseline.json` records. Never raise a number there.
- An existing comment goes in a pull request for its directory. Before a comment that states an
  invariant goes, a test or an assert holds the invariant. Then run
  `bun run bake:comment-baseline`.

## File size

The owner's rule, given on 2026-11-17: "한 파일당 주석 포흠 400줄이 넘어가지 않도록 프로젝트 구조를
잡고 싶은데". A long file hides its parts, and a directory named for a module shows them.

- A file of `src/` that is not a test has at most 400 lines, comments included.
- A test file (`*.test.ts`, `*.spec.ts`) is outside the limit, and
  `scripts/file-size-baseline.json` lists none. The orchestrating session recommended this on
  2026-12-07, and the owner answered: "추천대로". A test file is a list of cases. A split of it
  hides little, and it produces move commits and conflicts in the baseline.
- A test file can grow without bound. The review of each milestone (OD-16) reports the five
  longest test files.
- No rule limits the length of a function.
- `scripts/file-size-policy.test.ts` fails a new file above the limit, and a file of
  `scripts/file-size-baseline.json` that grew. Never raise a number there.
- To add code to a file of the baseline, first move one responsibility out of it, into a file
  of its own in a directory named for the module. Then run `bun run bake:file-size-baseline`.
  The move and the added code go in one pull request, the move in a commit of its own. The
  baseline holds the exact size of the file, so an earlier pull request cannot keep room for a
  later one.
- Costs observed (OD-16):
  - 2026-12-08, #2109 and #2107. #2109 moved 112 lines out of `src/runtime/program.ts` to make
    room for change 0173. Its bake set the baseline to the new size, so #2107 was over again by
    23 lines and needed a second move (`54e2d11c`). The cost was one pull request and one CI run.
  - 2026-12-08, #2107. `bun scripts/move-declarations.ts` refuses `src/runtime/program.ts`
    (`_stateKeys` is not evaluation-free), so the move for room was a `Change: none` cleanup and
    not a `Move: pure` commit.
- 200 lines is a goal, not a limit, and no check enforces it. The owner said on 2026-11-24:
  "강제가 아닙니다. 200줄 안에 들어갈 수 있는 구조가 가능하고, 그 방향이 적절한 방향이고 앞으로의
  구조 및 안티 패턴이 없어지는 경우 처리하는걸 목표로하는게 좋아보입니다." Aim for a file of 200
  lines or fewer when such a structure is possible, the direction is right, and the split removes
  an anti-pattern. Do not split a responsibility only to reach the number.
- A file holds one responsibility. One class has one file, with the types and helpers that only
  it uses. A type that several files use goes into a types file of the module. A group of small
  classes or types that form one concept (error classes, the members of a union) may share a file.
  The owner raised this on 2026-11-24: "파일 안에 여러 타입 정의부터 클래스가 여러개 정의된다거나
  하는 문제도 있을것 같아서요".

## Where a test file lives

The owner's rule, given on 2026-11-30: ".ts 파일과 .test.ts, .spec.ts 같은 파일은 같은 .ts 위치로".
A test file of a `.ts` file lives in the same directory as that `.ts` file: a source file and its
`.test.ts` or `.spec.ts` file stand side by side.

- A test that exercises one source file lives beside that file, under the name `<file>.test.ts`.
- A test that drives several files, such as a feature test, may stay in the directory of its
  feature.
- When a source file moves, its test moves with it, in the same commit.
- `scripts/test-location-policy.test.ts` fails a test file that carries the name of a source file of
  another directory, unless `scripts/test-location-baseline.json` lists it. Never add a line there.
  Move the test beside its source, or name a feature test for its feature.
  Run `bun run bake:test-location-baseline` after you move a listed test.

## Before pushing

Run the gates `AGENTS.md#tests` lists that the change can reach, before you mark the pull request
ready for review. A draft runs no CI gate, so no CI result stands in for them. CI runs the same
gates on a ready pull request, and a red check costs a round trip. The installed Git hooks run the documentation checks above;
the build, the lint, the format check and the tests are yours to run.

A push, a draft and a manual run of CI skip the steps of `ci.yml` that only a pull request runs.
On 2026-12-22 change 0198 failed on one of them after a manual run was green, and it needed a new
branch. So, before you mark a pull request ready:

1. Commit the work and fetch `origin/main`.
2. Run `bun run pr:checks --title "<title>" --body-file <file>` with the title and the body of the
   pull request. It reads those steps from `ci.yml` and runs them at the same time.
3. When a public export or its type changed, run
   `bun scripts/run-tests.ts src/api-surface.test.ts`.

## Merging

`main` is protected by a GitHub ruleset: a pull request, a Code Owner review (`.github/CODEOWNERS`)
and the required checks (`typecheck + unit`, `traceability (Doorstop)`, `compile gate (Tint + WebGL2)`,
`user journeys (packed tarball, WebGPU)`). The repository admin can bypass it, and an agent acting
through the owner's account can too, so the rule is written here:

- Merge only when every required check is green on the pull request's current head. A red
  check is fixed, never bypassed. On a ready pull request `typecheck + unit` and
  `traceability (Doorstop)` always run: if either shows `skipped`, the checks are those of the
  draft, and they are not green.
- The checks of a pull request ran on the `main` of that time. Of 40 merges that were measured on
  2026-11-25, none had the tree that its pull request had tested. When `main` has moved since
  the run, the merging agent merges `origin/main` and the head in a scratch worktree. There it
  runs the policy tests, the type check and the tests of the changed files before the merge
  (`.claude/skills/merge-ready/SKILL.md`).
- The agent that orchestrates the work decides a merge by itself (OD-17). It bypasses only the
  review requirement of the ruleset, and never a required check. It does not wait for the owner
  to say "merge", except for what OD-14 leaves with the owner (below). A session that does not
  orchestrate merges only a pull request of the list below.
- Approved in advance, so merged as soon as every required check is green, with no conflict and
  no review thread left open:
  - a pull request whose commits say `Change: none` and that edits only documentation or a
    proposal's `status` line;
  - a pull request that implements a proposal already `accepted` on `main`, within what the
    proposal declares (`scripts/changes.ts` passes), and that adds or renames no author-facing
    name and does not change how an author writes an example (below);
  - a bug fix that needs no proposal. A bundle that grows inside its ceiling needs no approval:
    OD-18 and the rule of the bundle ceiling below govern it.
  - a fix that makes the compiler follow an existing rule or an entry of `docs/owner-decisions.md`,
    also when it adds a refusal sentence or a surface row (OD-14, change 2). Its commits say
    `Change: none, <rule or entry>`. All of these conditions hold:
    - Two independent reviews have run.
    - The required checks are green on the current head.
    - After the merge, the merging agent reports one example before and after to the owner.
  - a pull request that holds a proposal whose questions the owner has answered (OD-14, change 4).
    The answer covers the merge. The pull request merges when the reviews and the required checks
    pass, with no separate "merge".
  - a pull request whose commits declare `Move: pure` or `Move: comments` and that
    `scripts/move-purity.ts` accepts (`docs/structure-refactoring-plan.md`, section 8). Before
    the merge, the merging agent runs the checker of `main` on the range of the pull request and
    reads "pure". A pull request runs its own copy of the checker, so the run on `main` is the
    one that counts. The owner approved this on 2026-11-24: "승인".
  - an internal cleanup: a pull request that changes the shape of code in `src/`, changes nothing
    that an author or a host can read, and is not a pure move. An example is a contract type that
    moves down to `src/core/` to remove a `KNOWN` edge of `scripts/code-shape/layer-policy.test.ts`. The owner
    approved this on 2026-11-25: "추천대로". All of these conditions hold:
    - Tests hold the behaviour that the cleanup touches. A test that is missing comes first, in
      a commit of its own, and it passes before the cleanup and after it.
    - It changes no rule, surface section, diagnostic code or example. Each public export keeps
      its name, its type and its import path.
    - It raises no number of `scripts/file-size-baseline.json` or
      `scripts/comment-baseline.json`, and it adds no `KNOWN` edge. A bundle that grows follows
      the rule of the bundle ceiling below: a move changes the module boundaries, and that alone
      changes a gzip size (#2109: `split.initial` +51, `split.total` +95, `bytes` -461).
    - Its commits say `Change: none, <reason>`. Its body names each design problem that it
      removes, and each one that it found and left.
    - The session that orchestrates the structure refactoring reads the diff and merges it. It
      reports the merge to the owner.
  - The bundle ceiling: a pull request that makes a bundle grow, at or under the ceiling of
    `scripts/bundle-ceiling.json`. The growth needs no approval of its own: the pull request merges
    as this section says for it (OD-18). A pull request records no size. The owner approved this
    on 2026-12-24: "네" (OD-18, amended). A number here is `bytes`, `split.initial` or
    `split.total` of one bundle.
    - The ceiling of a number is its measured size at the reference commit plus 3%:
      `floor(measured * 1.03)`. `scripts/bundle-ceiling.json` records the reference commit, the
      date of the measurement, each measured number and each ceiling.
      `src/bundle-ceiling-policy.test.ts` holds each ceiling to that product.
    - `bun run gate:boundary` passes on the head of the pull request. It holds each number to its
      ceiling. In CI it writes a table in the summary of the run: each number, its change since
      the reference commit and the room under its ceiling.
    - A ceiling with no room must not shape a change. The change is written in its plain form,
      and it removes no unrelated code to make room.
    - A floor (`SUBPATHS` of `scripts/bundle-boundary.ts`) never changes.
    - A pull request that makes a bundle grow never edits `scripts/bundle-ceiling.json`. When a
      number would pass its ceiling, the agent stops and reports to the orchestrating agent.
    - The orchestrating agent sets the ceilings again when a milestone ends, and when a bug fix or
      an accepted proposal needs it, while `typeshade/emit` stays at or under 170,000 bytes (OD-18,
      amended). Past that number, the owner decides. The agent runs `bun run bake:bundle-ceiling` on
      a commit of `main`. The pull request changes only `scripts/bundle-ceiling.json` and its
      record in `docs/changelog/unreleased.md`, with each ceiling before and after. It is approved
      in advance.
    - The review report of each milestone (OD-16) gives, for each bundle, the cumulative rise
      since the reference commit and its causes.
    - Risk that the owner accepted: between two resets a bundle can grow by up to 3%, and nobody
      asks. Nothing is released yet (OD-6). The factor must tighten when the first release is
      near.

  The orchestrating agent decides each other pull request too (OD-17), and the conditions of the
  list above stay as the guard for the kind that each one names. Four things wait for the owner
  (OD-14, "What stays with the owner"): a new name or a new construct that an author writes, a
  choice of meaning that no entry of `docs/owner-decisions.md` answers, a change of an entry, and
  a deletion that cannot be undone. The agent shows each to the owner before the merge. After
  each merge, report it to the owner: the pull request, the commit, the checks that ran and,
  where an author or a host sees a change, one example before and after.

- An implementing pull request that adds or renames an author-facing name (`docs/language-design.md`
  §2.1) or adds a new construct, or changes how an author writes an example, is not approved in
  advance, even when its proposal is accepted (OD-14, "What stays with the owner"). Its body shows
  one example before and after the change. Show the owner that comparison in the conversation,
  and wait for the owner to say "merge". An accepted proposal approves a direction; the owner
  approves each new name and each new construct that authors will read.
- The words of a diagnostic do not wait for the owner (OD-14, change 3). The agent chooses them.
  A test pins each text (Rule 12.5). The merge report shows the texts before and after.
- A proposal that changes how an author writes an example shows one example before and after
  the change in its own text. Show the owner that comparison before the owner decides on it.

- Never push to `main` directly, and never force-push it.
- The ruleset, the secrets and every other repository setting are the owner's to change. An
  agent that acts through the owner's account has admin access to them, so the rule is written
  here. The orchestrating session read the ruleset through the API on 2026-12-21.
- When a change that merges renames or removes a required check, the orchestrating session
  changes the required checks of the ruleset itself, through `gh api`, at the merge. It reports
  the list of required checks before and after to the owner. The owner asked for this on
  2026-12-21: "파워쉘 저 지금 외부라 못써요 직접 해주셔야해요" (English: "I am outside now and
  cannot use PowerShell; you must do it yourself").
- For any other setting, write the owner a script for the GitHub CLI (`gh auth login`, then
  `gh api`), in PowerShell, since the owner works on Windows. Never ask for a token in the
  conversation: a token pasted there is a leaked token.
- Each required check is a job's `name:` in `.github/workflows/ci.yml`. Renaming or removing
  that job leaves every pull request waiting on a check that never reports, so the ruleset
  (Settings > Rules > Rulesets > `main`) changes in the same step.

## Running sub-agents

The owner's rules, given on 2026-10-13, for every session:

- Run at most six sub-agents at the same time, workflow agents included. Start the next one only
  when one has finished. The owner raised the cap from three to six on 2026-11-23: "6개로 상향" (raise
  it to six).
- Stop a sub-agent as soon as its report is in. A sub-agent stops every server and background
  process that it started before it reports.
- Give every task its pull request first. Push the first commit early and open a draft pull
  request at once. Push each later commit to the same branch, so that no work stays only in the
  container.

The owner's rule, given on 2026-11-23: "구현이랑 테스트, 기타 작업은 sonnet haiku를 사용하시고 당신은
오케스트레이션을 중심으로해주세요" (English: use Sonnet and Haiku for implementation, tests and other
work, and keep yourself to orchestration).

- The session's own model orchestrates: it splits the work, briefs each sub-agent, checks what
  comes back, commits, pushes, opens and merges pull requests, and reports to the owner.
- A Sonnet sub-agent does implementation, tests, fixes, proposal drafts, reviews and plans.
- A Haiku sub-agent does mechanical work: reading a CI log, a measurement, a text check, a
  baseline update.
- The orchestrator checks each report's key facts itself before it commits or merges.

The owner's rule, given on 2026-12-07: "처리할때 필요시 에이전트를 사용하는것도 적절한 에이전트를
골라주세요 여러 모델이 있으니까" (English: when an agent is needed, pick the fitting agent, because
there are several models). The roles above are the default, and the orchestrator chooses the
agent and the model for each task:

- A stronger model does the work where a miss is costly: an independent review of a fix of a
  lifetime or of concurrency, a choice of design, and a root-cause analysis that a cheaper model
  got wrong or left unsure. At least one of two independent reviews uses it.
- A cheaper model does the work where a stronger one adds nothing.
- A report names the model of a sub-agent when the result rests on its judgement.

## Sessions and the usage budget

The account has a weekly usage limit. The sessions of the structure refactoring reached it on
2026-11-25, and every session stopped for almost five days. The record of each archived session
gives its cost. A slice session that ran for hours, with a context of 300,000 to 700,000 tokens,
cost 47 to 93 US dollars. A session that did one task cost 0.4 to 13. The orchestrating session
set the rules below on 2026-11-30. The owner approved the archive of sessions and the size of
workflows on that day: "네 추천대로".

- Start a new session for each batch of work. Its prompt holds what the batch needs. End the
  session when its pull request has merged. Do not give a second batch to a session whose context
  is already large.
- The number of child sessions has no limit of its own. The owner lifted the earlier limit of
  three on 2026-12-07: "서로다른 세션에서 하는거면 제한을 따로 두지는 않을게요". The weekly usage
  limit of the account still holds, so each session commits and pushes as it works, and a report
  that starts several sessions states the expected cost.
- A workflow has two or three agents. Use a larger panel only for a decision that is hard to undo.
- Commit and push before a turn ends, when the turn changed a file. A turn that stops on the
  usage limit runs no hook, so work that is only in the container can be lost.
- Before a session is archived, read its record: `unpushed_work` must be false. If it is true,
  ask the session to push first, or record what is lost (`.claude/skills/safe-archive/SKILL.md`).
  The owner approved the archive of a session that has finished, and of a session whose context
  has grown large, on 2026-11-30.
- A report that proposes several sessions or a large workflow states the expected cost.

## Waiting on a pull request

- Keep a pull request a draft while you work. A draft runs no CI gate (the `draft` scope of
  `.github/workflows/ci.yml`). The owner asked for this on 2026-11-24: "CI랑 관계없이 로컬에서 먼저
  처리한 다음, 머지 직전이 아니라면 CI는 넘기는 방법은 안될까요".
- Mark the pull request ready for review when the work is complete and the local checks pass. CI
  then runs once on the head. After that, wait for the run that the ready event started.
- Waiting on CI is not work: end the turn, and let the pull request's events wake the session.
  Never sleep inside a turn for a check.
- A pull request that is green, has no conflict and waits only on the owner needs no check-in.
  Do not schedule one: a review, a comment and a push to `main` arrive as events. Schedule a
  check-in only while something the agent owns is still in flight (a red check, a pending fix).
- While one pull request waits, move on to the next piece of work rather than holding the
  session on it.
- The structure refactoring merges in batches through milestone branches. The owner said on
  2026-12-01: "러너는 병합 목록을 모아서 한번에 하는걸로" (CI runs once for a collected list of
  merges) and "깃 브렌치 전략 사용해주시고, 마일스톤으로 잡아줘요" (use a git branch strategy and
  organise the work as milestones). The procedure is in `docs/structure-slice-playbook.md`,
  section "Batches, milestone branches and milestones".

## Everything else

The gates, the golden and API-surface bake commands, the compile gate and the emit rules are
in `AGENTS.md`. The `"use typeshade"` surface is `docs/use-typeshade-surface.md`; the
priority order is `docs/roadmap.md`.
