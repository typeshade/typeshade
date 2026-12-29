---
id: '0225'
title: A coding agent asks the MCP server what a shader costs
status: implemented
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

| Field                         | Record                                                                                                                                                                                                                 |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change 0225, `implemented`.                                                                                                                                                                                            |
| Date and attribution          | 2026-12-28, KST (authorship), brought up to `main` on 2026-12-29. Written by an agent session after the owner asked what an agent that uses TypeShade could do with the cost of a shader. This row is not an approval. |
| Applicability / Effectivity   | `src/mcp/`, `packages/mcp/` and its skill. No shader output changes. No release version is assigned.                                                                                                                   |
| Review baseline               | `main` at `108f55b8`.                                                                                                                                                                                                  |
| Review and revision authority | Git records the revisions. The review and merge records of the pull request will establish the decisions.                                                                                                              |

## What changes

`@typeshade/mcp` gains one read-only tool, `explain`. It gives the report of `typeshade explain` (change 0211) for one file, or for source text.

|        | An agent wants to know where a shader spends its work                                                                                                                                                             |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Before | The skill sends it to the shell: `npx typeshade explain <paths>` from the package `@typeshade/cli`. A client with no shell cannot do that. The command and the server can also hold two versions of the compiler. |
| After  | It calls `explain`. The answer comes from the compiler that also answers `check` and `compile`.                                                                                                                   |

### One example

The rows are **measured** on 2026-12-29 (KST) at `108f55b8` with a prototype of the tool that is not in this pull request. The shader is a small cloud that marches 48 steps and asks for its own shadow at each step.

**1. The agent asks** `explain { "file": "clouds.shade.ts" }`. The answer, shortened:

```text
  loops    turns  at most in one run         WGSL    GLSL
  line 31      5                1680       1 loop  1 loop
  line 41      6                 288  written out  1 loop
  line 52     48                  48       1 loop  1 loop

  functions   line  at most in one run  called at line
  noise         16                1680  32
  light         39                  48  55
  density       27                 336  42, 54
  hash          10               13440  20 (2 times), 21 (2 times), 22 (2 times), 23 (2 times)
```

**2. The agent reads it.** One pixel calls `hash` up to 13440 times. `density` runs 336 times: 48 for the cloud and 288 for the shadow in `light`.

**3. The agent edits.** The shadow uses the first 2 of the 5 layers of noise:

```diff
+function shadowDensity(p: vec3): f32 {
+  return max(noise(p) * 0.5 + noise(p * 2.02) * 0.25 - 0.45, 0.)
+}
+
 function light(p: vec3): f32 {
   let shade = 0.
   for (let i = 1; i <= 6; i++) {
-    shade += density(p + vec3(0.3, 0.5, 0.1) * f32(i) * 0.2)
+    shade += shadowDensity(p + vec3(0.3, 0.5, 0.1) * f32(i) * 0.2)
   }
   return exp(-shade)
 }
```

**4. The agent asks again**, about the file or about the new text as `source`:

| At most in one run | Before | After |
| ------------------ | ------ | ----- |
| `density`          | 336    | 48    |
| `shadowDensity`    |        | 288   |
| `noise`            | 1680   | 816   |
| `hash`             | 13440  | 6528  |

The calls of `noise` and `hash` fall by half. **The picture changes too**: the shadow loses three layers, so it gets lighter. The report does not say so, and it gives no time. The agent must tell the author both. The whole shader stands at the end of this file.

### Rules of the tool

1. **Input.** Exactly one of `file` and `source`, as for `compile`. A directory is refused. The answer calls a source text `<source>`.
2. **Output.** The text is the text of the command, made by one module that both call. It has one report for each entry of the file.
3. **Every function is listed.** The command shows the first 12 functions by characters and names `--format json` for the others. An agent has no such option, and the 12 can miss the function that runs most (fact 3). So the module takes the limit from its caller, and the tool sets none.
4. **Counts and no verdict**, as change 0211 decides. The counts are characters, loops, calls and texture reads. **They do not measure the cost of an operation**: a loop over `sin(v)` and one over `abs(v)` give the same counts. The tool description and the skill say so.
5. **Errors.** The tool asks the check that `check` and the command ask. A file with an error gives its diagnostics and no report. Warnings follow the report. A text with no directive gives the sentence of `check`.
6. The tool reads files under the roots and writes none.

### Not in this change

- **A comparison of the values of two versions of a function.** An earlier revision of this draft held a tool `compare`. The review found that it is not ready (below). It needs a proposal of its own.
- **The numbers of a driver** (`typeshade explain --driver fxc`, change 0224). That option starts Edge and PowerShell, and one entry can take minutes. The server starts no other program and answers at once.

## Why

**Facts**, 2026-12-29 (KST), at `108f55b8`:

1. The server has eight tools, and none gives a count of the cost (`src/mcp/tools.ts`).
2. Step 5 of the skill already sends an agent to the command (`packages/mcp/skills/typeshade/SKILL.md`).
3. In `capsule-corp-namek-class`, `explain` counts at most 32668 calls of `Noise.hash12` in one run of the fragment entry. The file has 4261 lines.
   The text of the command does not name `hash12`: it is number 55 of 73 by characters.
4. An answer for the example took about 0.1 s in a running prototype. The first answer of a process took 0.5 s.

**Not shown.** No agent has used the tool yet, so its effect on a real task is unknown.

### Alternatives

- **Leave it to the command.** No work, and an agent with a shell has the answer today. This is the strongest argument against the change.
- **A target `cost` of the tool `compile`.** It saves one tool description. But `compile` runs the compiler alone, and the report needs the check of `check`: with an error that only TypeScript finds, the prototype gave a report and no error.
- **JSON as the answer.** The server answers in text shaped like compiler output (`docs/agents.md`, section 2).

## Owner's decisions

- OD-3: the tool adds nothing to the language.
- OD-4: the example above shows the change before the owner decides.
- This proposal reverses no entry.

## Why the compiler cannot do it

Not applicable: no language name, rule, diagnostic code or surface form is added. It adds one tool of the MCP server.

## What it touches

- `src/mcp/tools/explain.ts`: the tool. <!-- doc-refs: skip — a file this change will add -->
- `src/mcp/tools.ts`, and `server.ts` and `instructions.ts` of `packages/mcp/src/`.
- `src/compiler/explain/`: the new place of the code that makes the text. It takes `names.ts`, `text.ts`, `table.ts` and the rows of `report.ts` from `src/cli/explain/`, and the pure function `deviceOf` of `edge.ts`. The command and the server may both import `src/compiler/` (`scripts/code-shape/layer-order.json`), so the order of the layers does not change. The JSON of the command and the modules that start a program stay in `src/cli/explain/`. <!-- doc-refs: skip — a directory this change will add -->
- `src/cli/explain/boundary.test.ts`: only the new place, `src/cli/` and `src/mcp/` import `src/core/explain/`, and only `src/cli/` and `src/mcp/` import the new place. So the report stays out of a browser bundle.
- The documents: `docs/agents.md` section 2, `packages/mcp/README.md`, the description in `packages/mcp/package.json`, the tool list and step 5 of the skill, `src/AGENTS.md`, `src/cli/AGENTS.md` and `CHANGELOG.md`.

### Draft impact estimate

- **Tests.** The tool gives the text of the command for a file with at most 12 functions. It names every function of a larger file. A file with two fragment entries gives two reports and no warning. An error of the compiler and one that only TypeScript finds each give the diagnostics and no report. `source` works, and a directory is refused. The boundary test holds. The server lists nine tools.
- **Compatibility.** The eight tools do not change.
- **Cost for an agent.** One more tool description in its context. The answer for `capsule-corp-namek-class` is 123 lines and 15 kB, spaces of the tables included. The WGSL that `compile` gives for it is more than 52 kB.

### Question for the owner

1. **Is the tool worth adding when the command exists?** Answered: yes, 2026-12-29. The recommendation was yes. The work is small, it serves a client with no shell, and one compiler answers every question.

### Independent review record

Reviewed on 2026-12-28 (KST) by an agent that did not write the draft (a sub-agent of the authoring session). It read the first revision, commit `f8f7320c`, which held `explain` and `compare`. That commit is not on the remote. That reviewer has not read a later revision.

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

The reviewer advised to ship `explain` first.

**Second review**, 2026-12-29 (KST), of the revision with `explain` alone, by another agent that did not write it. It ran the prototype and the command. Verdict: the tool is sound and conflicts with no owner decision, and the text is not ready until findings 1 to 4 are fixed.

| #   | Finding                                                                            | Blocking | Answer                                                                                    |
| --- | ---------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------- |
| 1   | The text hides `hash12`, the number that fact 3 gives, and advises `--format json` | yes      | Fixed: rule 3                                                                             |
| 2   | `compile` misses an error that only TypeScript finds                               | yes      | Fixed: rule 5                                                                             |
| 3   | A file with two entries gets a warning that `check` does not give                  | yes      | Fixed: rules 2 and 5, and a test                                                          |
| 4   | The new place of the modules is not named, and the layers restrict it              | yes      | Fixed: `src/compiler/explain/` <!-- doc-refs: skip — a directory this change will add --> |
| 5   | Input and output are not exact                                                     | no       | Fixed: rules 1, 2 and 5                                                                   |
| 6   | The list of documents is not complete                                              | no       | Fixed: What it touches                                                                    |
| 7   | "Less than 100 ms" holds only for a running process                                | no       | Fixed: fact 4 gives both                                                                  |
| 8   | The example hides a changed threshold and two rows, and nobody can repeat it       | no       | Fixed: the edit is one change, with its diff and the shader                               |
| 9   | The review record is stale                                                         | no       | Fixed: this table                                                                         |

That reviewer has not read the answers.

### Approval and plan record

The owner approved this proposal in the project conversation on 2026-12-29 (KST). The agent had shown the exchange of the example, what changes for an agent, the limits, and that the tool lists every function. It asked whether to settle proposal 0225, which adds a new tool named `explain` to the MCP server, and to start the implementation. The owner answered: "네, 0225 확정하고 구현 시작해주세요" (yes, settle 0225 and start the implementation).

The merge of [PR #3335](https://github.com/typeshade/typeshade/pull/3335) records the acceptance.

### Configuration and validation record

**Delivery.** [PR #3418](https://github.com/typeshade/typeshade/pull/3418), head `5dd3c414`, merged as `0f9f2d32` on 2026-12-29 (KST). The four required checks passed on that head.

**Tests of this proposal**, in `src/mcp/tools/explain.test.ts` unless another file is named:

| Test                                                      | Result                                                            |
| --------------------------------------------------------- | ----------------------------------------------------------------- |
| The text of the command, for at most 12 functions         | Pass                                                              |
| Every function of a larger file                           | Pass, with `Noise.hash12` and its 32668 calls                     |
| Two fragment entries, two reports, no warning             | Pass                                                              |
| Errors of the compiler, of TypeScript and of an import    | Pass                                                              |
| `source`, a directory, a file with no directive           | Pass                                                              |
| Who may import the report                                 | Pass: `src/cli/explain/boundary.test.ts`                          |
| Nine tools, and the answer when TypeScript does not start | Pass: `server.test.ts` and `native-program.test.ts` of the server |

**Times** of the built server over stdio, one run each, in a Linux container with 4 cores: 0.5 s for the first small shader, 0.2 s for the second, and 6.4 s for `capsule-corp-namek-class`. `check` took 4.4 s for that file.

**Independent review of the code**, 2026-12-29 (KST), by an agent that did not write it. The text and the JSON of the command did not change for 104 examples. It found one wrong output: two files with one name in two roots were not told apart. That and three sentences of the documents were fixed before the merge.

**Deviation.** "Not in this change" says that the server answers at once. For the largest example it takes 6.4 s, most of it the check of the shader. The orchestrating agent accepted it (OD-17). Disposition: closed.

**Not tested.** The tool in the hands of an agent on a real task.

## What it owes downstream

- `typeshade.github.io`: the coding-agent section of the editor page, in English and Korean. Pending.

## The shader of the example

This is `clouds.shade.ts` before the edit.

```ts
"use typeshade"

class View {
  resolution: vec2
  time: f32
}

declare const view: uniform<View>

function hash(p: vec3): f32 {
  const q = fract(p * 0.1031)
  const r = q + dot(q, q.zyx + 31.32)
  return fract((r.x + r.y) * r.z)
}

function noise(p: vec3): f32 {
  const i = floor(p)
  const f = fract(p)
  const u = f * f * (3. - 2. * f)
  const a = mix(hash(i), hash(i + vec3(1., 0., 0.)), u.x)
  const b = mix(hash(i + vec3(0., 1., 0.)), hash(i + vec3(1., 1., 0.)), u.x)
  const c = mix(hash(i + vec3(0., 0., 1.)), hash(i + vec3(1., 0., 1.)), u.x)
  const d = mix(hash(i + vec3(0., 1., 1.)), hash(i + vec3(1., 1., 1.)), u.x)
  return mix(mix(a, b, u.y), mix(c, d, u.y), u.z)
}

function density(p: vec3): f32 {
  let sum = 0.
  let size = 0.5
  let q = p
  for (let i = 0; i < 5; i++) {
    sum += size * noise(q)
    q = q * 2.02
    size *= 0.5
  }
  return max(sum - 0.45, 0.)
}

function light(p: vec3): f32 {
  let shade = 0.
  for (let i = 1; i <= 6; i++) {
    shade += density(p + vec3(0.3, 0.5, 0.1) * f32(i) * 0.2)
  }
  return exp(-shade)
}

@fragment
export function clouds(at: builtin<"position">): vec4 {
  const uv = at.xy / view.resolution
  let seen = 1.
  let color = 0.
  for (let i = 0; i < 48; i++) {
    const p = vec3(uv * 4., view.time + f32(i) * 0.1)
    const d = density(p)
    color += seen * d * light(p)
    seen *= exp(-d * 0.4)
  }
  return vec4(vec3(color), 1.)
}
```
