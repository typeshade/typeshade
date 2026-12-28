---
id: '0225'
title: A coding agent asks the MCP server what a shader costs
status: draft
rules: []
surface: []
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The coding-agent section of the editor page names the tool, in English and Korean
---

**Document control**

| Field                         | Record                                                                                                                                                                             |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change 0225, `draft`.                                                                                                                                                              |
| Date and attribution          | 2026-12-28, KST (authorship). Written by an agent session after the owner asked what an agent that uses TypeShade could do with the cost of a shader. This row is not an approval. |
| Applicability / Effectivity   | `src/mcp/`, `packages/mcp/` and its skill. No shader output changes. No release version is assigned.                                                                               |
| Review baseline               | `main` at `ed20acac`.                                                                                                                                                              |
| Review and revision authority | Git records the revisions. The review and merge records of the pull request will establish the decisions.                                                                          |

## What changes

`@typeshade/mcp` gains one read-only tool, `explain`. It gives the report of `typeshade explain` (change 0211) for one file, or for source text.

|        | An agent wants to know where a shader spends its work                                                                                                                                                             |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Before | The skill sends it to the shell: `npx typeshade explain <paths>` from the package `@typeshade/cli`. A client with no shell cannot do that. The command and the server can also hold two versions of the compiler. |
| After  | It calls `explain`. The answer comes from the compiler that also answers `check` and `compile`.                                                                                                                   |

### One example

The call is `{ "file": "capsule-corp-namek-class.shade.ts" }`. The rows below are from the output of the command, shortened. The tool gives the same text.

```text
main, @fragment, line 4255

  characters in the functions it reaches  52761  52460

  loops      turns  at most in one run         WGSL         GLSL  why it stays a loop
  line 200       4                6324  written out  written out
  line 2368      6                1200       1 loop       1 loop  its body is too long to write out once for each turn
```

### Rules of the tool

1. The text is the text of the command, made by one module that both call.
2. The report gives counts and no verdict, as change 0211 decides. The counts are characters, loops, calls and texture reads. **They do not measure the cost of an operation**: a loop over `sin(v)` and one over `abs(v)` give the same counts. The tool description and the skill say so.
3. A file with an error gives its diagnostics, as `compile` does.
4. The tool reads files under the roots and writes none.

### Not in this change

- **A comparison of the values of two versions of a function.** An earlier revision of this draft held a tool `compare`. The review found that it is not ready (below). It needs a proposal of its own.
- A driver's numbers, which proposal 0224 holds.

## Why

**Facts**, 2026-12-28 (KST), at `ed20acac`:

1. The server has eight tools, and none gives a count of the cost (`src/mcp/tools.ts`).
2. Step 5 of the skill already sends an agent to the command (`packages/mcp/skills/typeshade/SKILL.md`).
3. In `capsule-corp-namek-class`, `explain` counts at most 32668 calls of `Noise.hash12` in one run of the fragment entry. The file has 4261 lines.

**Not shown.** No agent has used the tool yet, so its effect on a real task is unknown.

### Alternatives

- **Leave it to the command.** No work, and an agent with a shell has the answer today. This is the strongest argument against the change.
- **JSON as the answer.** The server answers in text shaped like compiler output (`docs/agents.md`, section 2).

## Owner's decisions

- OD-3: the tool adds nothing to the language.
- OD-4: the example above shows the change before the owner decides.
- This proposal reverses no entry.

## Why the compiler cannot do it

Not applicable: no language name, rule, diagnostic code or surface form is added. It adds one tool of the MCP server.

## What it touches

- `src/mcp/tools/explain.ts`: the tool. <!-- doc-refs: skip — a file this change will add -->
- `src/cli/explain/`: the modules that make the text move to a place that the command and the server both import.
- `src/cli/explain/boundary.test.ts`: it lets only `src/cli/` import `src/core/explain/`. It must also allow `src/mcp/`, and still keep the report out of a browser bundle.
- `packages/mcp/`: the schema, the README and step 5 of the skill.
- `docs/agents.md`, section 2.

### Draft impact estimate

- **Tests.** The tool gives the text of the command for the same file. A file with an error gives its diagnostics. The boundary test holds.
- **Compatibility.** The eight tools do not change.
- **Cost for an agent.** One more tool description in its context. The report of `capsule-corp-namek-class` is 63 lines and 4.6 kB.

### Question for the owner

1. **Is the tool worth adding when the command exists?** Recommendation: yes. The work is small, it serves a client with no shell, and one compiler answers every question.

### Independent review record

Reviewed on 2026-12-28 (KST) by an agent that did not write the draft (a sub-agent of the authoring session). It read the first revision, commit `f8f7320c`, which held `explain` and `compare`. That commit is not on the remote. The reviewer has not read this revision.

| #   | Finding                                                                                                                   | Blocking | Answer                                  |
| --- | ------------------------------------------------------------------------------------------------------------------------- | -------- | --------------------------------------- |
| 1   | `compare`: a uniform with no value reads as zero, so two different functions agree                                        | yes      | `compare` left this change              |
| 2   | `compare`: "before" is undefined when an agent edits in place, and both versions read the same import                     | yes      | `compare` left this change              |
| 3   | `compare`: the debugger's engine prepares the module for each call, so 10000 inputs take about 2 minutes by extrapolation | yes      | `compare` left this change              |
| 4   | "Is it cheaper" is wider than what `explain` counts                                                                       | yes      | Fixed: rule 2 says what is not measured |
| 5   | `compare`: NaN, -0, vectors and structs are undefined                                                                     | yes      | `compare` left this change              |
| 6   | `compare`: an exact comparison buries real differences                                                                    | no       | `compare` left this change              |
| 7   | `compare`: the default range misses parts of the domain                                                                   | no       | `compare` left this change              |
| 8   | The boundary test and step 5 of the skill are not named                                                                   | no       | Fixed: both are named                   |

The reviewer advised to ship `explain` first. This revision does that.

### Approval and plan record

This record does not yet apply. Acceptance needs the owner's answer and the merged revision with `status: accepted`.

### Configuration and validation record

This record does not yet apply. Delivery needs the tests above and the document checks.

## What it owes downstream

- `typeshade.github.io`: the coding-agent section of the editor page, in English and Korean. Pending.
