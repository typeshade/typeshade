---
id: '0232'
title: 'An author chooses the browser of `--driver fxc`, sees the log of the driver, and gets the slots of a vertex entry'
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
    what: The page of the command gains `--browser`, the slots of a vertex entry, the log and the stand-ins, in English and in Korean. Not searched. compiler-changes.md records 0232
  - repo: vscode-typeshade
    what: The skill's text on `--driver` gains `--browser` and the vertex entries. No editor feature is owed. Not searched. compiler-changes.md records 0232
---

<!-- doc-refs: skip-file — a proposal names the files it will add, which this tree does not have -->

**Document control**

| Field                         | Record                                                                                                                                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change 0232, `implemented`.                                                                                                                                                                 |
| Date and attribution          | 2026-12-30, KST (authorship). Written by an agent session for points 1 to 4 of issue #3548, which the owner opened. This row is not an approval.                                            |
| Applicability / Effectivity   | `typeshade explain --driver fxc`, on Windows. No shader output changes. No release version is assigned.                                                                                     |
| Review baseline               | `main` at `3ad9ba74`.                                                                                                                                                                       |
| Prerequisites and supersedure | Change 0224, implemented. Pull request #3549, merged as `3ad9ba74`, repairs the failed sign-in with Edge. This proposal amends change 0224: rules 6, 7 and 8, "The command", "How it runs". |
| Review and revision authority | Git records the revisions. The records below hold the review and the approval.                                                                                                              |

## What changes

|                                | Before                                                             | After                                                    |
| ------------------------------ | ------------------------------------------------------------------ | -------------------------------------------------------- |
| The browser                    | Microsoft Edge only                                                | `--browser <path>` names another Chromium                |
| Launches for a call            | One for each fragment entry                                        | One, and more only when an entry has no result           |
| A shader that does not compile | "the link was refused … the console of that browser shows the log" | It says which shader did not compile, and prints the log |
| A vertex entry                 | No number, or "not reported yet"                                   | Its instruction slots                                    |
| A function of the host         | The link is refused                                                | A stand-in takes its place, and the report names it      |

`npx typeshade explain --driver fxc --browser C:\tools\chrome-win\chrome.exe line.shade.ts`, on the shader of issue #3548. The layout is a **proposal**, and `…` stands for numbers that nobody has measured:

```text
vs, @vertex, line 11

  driver compiler: FXC, linked with the fragment entry "fs"
    instruction slots              …   (d3dcompiler_47.dll …, vs_5_0)
    stand-ins for the host: hostProject. The slots hold the stand-in, not the host's code

fs, @fragment, line 16

  driver compiler: FXC, linked with the vertex entry "vs"
    link time on this machine      … s   (Chromium …, …, Direct3D 11)
    instruction slots              …   (d3dcompiler_47.dll …, ps_5_0)
```

A shader that does not compile, here with the log of the issue:

```text
  driver compiler: FXC, no number: the vertex shader did not compile in the browser
    log of the driver, with the lines and names of the emitted GLSL:
      ERROR: 0:10: 'hostProject' : no matching overloaded function found
```

### (a) The browser

1. `--browser <path>` belongs to `--driver fxc`. The path is an executable of Chromium: Chrome, Edge, or the Chromium of Playwright. The command stops with status 2 and a sentence when no file is there. Then Edge need not be installed.
2. The command reads the product name and the version of the file, and the report and the JSON (`browser`) give both. When Windows does not give them, they name the file. A program that is not a Chromium gives no result, and the row says that and names the path. The renderer must still be Direct3D 11 (rule 5 of change 0224).
3. The `d3dcompiler_47.dll` that counts is the one that the browser loads. The command looks in the version folder of the browser, then beside the executable, then in the folder of Windows. The report gives its version, as today.
4. Every browser starts with the same new profile folder and the same switches as Edge, with the repair of the sign-in (#3549) too.

### (b) One launch

5. One page holds the programs of all files of the call. It links them one after the other, each in a WebGL2 context of its own that it then gives up. So each link time is still the time of one link. Programs with the same two texts are linked once, and their entries share the result, because the second link of one text comes from a cache.
6. The page starts no new link after 1 minute. It gives the results that it has, and the next launch takes the rest.
7. The limit is 5 minutes for a launch. When the first launch passes it, loses its context or ends with no result, each entry with no result gets a launch of its own, with 5 minutes. The command does not start again when the browser could not start, gave no WebGL2 or is not on Direct3D 11. When the first launch gave no result at all and the first single launch gives none either, the command stops there, and the other entries get that reason.
8. The progress lines on the error stream say what starts: `starting Edge once for 5 programs`, `starting Edge again for "fs" alone`, and `counting the instructions of "fs" (2 of 5)`. The count still has 5 minutes for each shader.

### (c) The log

9. The report separates three answers: the vertex shader did not compile, the fragment shader did not compile, and the link was refused. Each prints the log of the driver.
10. The log can hold names that the compiler made, and its line numbers are those of the emitted GLSL. A line says so. After an inserted text (rule 17, and rule 11 of change 0231) the command writes `#line`, so that the numbers stay those of the emitted GLSL. An error inside the inserted text is named as such. This amends rule 7 of change 0224, which prints no log, and the second sentence of its rule 8. No other text of the report gains a generated name.
11. The text prints at most 20 lines of a log, each of at most 300 characters, and counts the rest. The JSON holds the whole log in `driver.log`.
12. No text of a shader or a log can leave its place. Both stay base64 in the page and in its result. Control characters, terminal sequences and the marks that change the direction of text become visible escapes before the text is printed.

### (d) The vertex entries

13. The report gives the instruction slots of each `@vertex` entry, in the profile `vs_5_0`, or the one that the renderer names. `linkedWith` names the other half. The text gives the link time of a shared link once, at the fragment entry, and the JSON gives it at both. A vertex entry that several fragment entries took is counted once, with the first of them, and `linkedWith` names that one.
14. A fragment entry is linked with the first vertex entry of the file that writes each input that it reads, with the same location, type, name and interpolation. The report names it. When a file has vertex entries and none fits, the row says so. With no vertex entry in the file, the full-screen vertex shader stays. This replaces rule 6 of change 0224.
15. A vertex entry that no fragment entry took is linked with the first fragment entry that fits it. When none fits, or the file has none, the command links a fragment shader of its own that reads every output. With one that reads nothing, the driver could remove the work of the vertex shader. The report says `a fragment shader that reads each output`.
16. The count belongs to the pair. An output that the fragment entry does not read can cost nothing. A draw can also make the driver compile the vertex shader again for the format of the buffers. The help says both.

### (e) Stand-ins for the host

17. Each function of the host that the linked program reaches, and that `--host` (change 0231) does not define, gets a stand-in in the linked text. Its result comes from a uniform of the type of the result. The stand-in takes every component of every argument, each converted to the element type of the result (a `bool` as 0 or 1), and adds them to each component of the uniform in the form `(a * k + b) * k + c`, where `k` is one more uniform. A plain sum can cancel: FXC removed the loop behind `h(x, -x)`. So FXC cannot know the result and cannot remove the work that computes the arguments. A `bool` result compares the two. For a `void` function the stand-in does nothing, and the report says that the work for its arguments can be missing.
18. A value of the host (`extern<T>`) becomes a uniform of its type.
19. The report names each stand-in. The JSON lists them in `driver.standIns`. The slots hold the few operations of the stand-in. The count of a fragment entry does not hold those of a function that only the vertex entry calls.
20. Nothing else of `explain` uses a stand-in. The emitted text and its counts do not change.

### (f) The help

21. The help of `--driver` says what the command starts: a browser with no window and a new profile, and Windows PowerShell for each count. It says what `--browser` takes. It says that a new profile would try a sign-in to Windows, and that the command prevents it. A WebGL2 pass program of a `@compute` entry stays "not reported yet".

The report without `--driver` does not change. `version` of the JSON does not change for this proposal: no field goes away.

## Why

The owner reports in issue #3548 (Windows 11, `761d403fe`):

- Each launch of Edge added one failed sign-in to the Windows account. An account that locks after 10 failures can lock after a few files. The Chromium of Playwright did not add one, still on Direct3D 11.
- The shader of the issue passes `typeshade check`, and the report gave no cause for the refused link. The page can read the log.
- The costly part was a vertex shader, and the report had no number for it.

**Observed** with a prototype on 2026-12-30 (UTC) at `45fbc495`, in Chromium on Linux with a software renderer. One launch linked five programs in 1.0 s in all. The shader of the issue gave the log of the issue. With a stand-in as in rule 17 it linked, also alone with a fragment shader that reads its output. A pair whose names differ gave the log `FRAGMENT varying uv does not match any VERTEX varying` from the link and none from the shaders.

**Not tested, because no Windows machine was used:** the DLL and the product name of another Chromium, the HLSL of a vertex shader (that ANGLE gives it after the link is an inference from the HLSL of a fragment shader), what FXC keeps of a stand-in, and whether links in one page take the time of links in separate launches.

Alternatives that are not taken:

- **An environment variable for the browser.** The issue names it as a second way. One way is less to learn, and the command line shows it.
- **Download a Chromium.** Change 0224 downloads nothing.
- **A launch for each entry.** It is the behaviour of today, with its cost and its sign-ins.
- **A stand-in that returns 0.** FXC would remove the work around it.
- **All pairs of vertex and fragment entries.** A file with 10 of each would need 100 links.
- **Replace the generated names in the log.** The command does not know the driver's words, and a wrong replacement hides the cause.

## Owner's decisions

- OD-3: an author writes nothing new in a shader.
- OD-4: the owner saw the design before the decision.
- OD-6: nothing is released, so the text and the JSON can still change.
- OD-13: a missing number, a stand-in and the chosen pair each have their line.
- OD-14: `--browser` is a new option. The owner answered the questions below.
- OD-21: the work is done by a command on the developer's machine.

This proposal reverses no entry. Principle 2 of `docs/dx.md` says that the generated code is never the explanation. A log is printed only when the driver refuses the text, and then there is no other explanation.

## Why the compiler cannot do it

Not applicable: no language name, rule, diagnostic code or surface form is added. TypeShade cannot know what a driver says about a text.

## What it touches

- `src/cli/parse-args.ts`, `src/cli/run.ts`, `src/cli/usage.ts`: the option and the help.
- `src/cli/explain/edge.ts`: the browser, its name and its DLL. `page.ts`: several programs and the logs. `driver.ts`: the launches. `driver-rows.ts`: the pairs. A new file for the stand-ins. `slots.ts`: the profile of a vertex shader.
- `src/compiler/explain/report.ts` and `text.ts`: the record, and the lines "not reported yet" for vertex entries, which go away.
- `scripts/driver-smoke.mjs`, which the Windows job of `package-smoke.yml` runs.
- `README.md`, `docs/dx.md`, `docs/performance.md`, `packages/mcp/skills/`, `src/cli/AGENTS.md`, `CHANGELOG.md`.

### Draft impact estimate

- **Tests.** On every system, with a stand-in for the system: (1) one launch for several files, (2) the launches after a limit, an empty result and a lost context, (3) the three answers of rule 9, (4) a log with a terminal sequence, `</script>` and 1000 lines, (5) files with no, one and several vertex entries, (6) the DLL beside the executable, (7) a call with no `--driver` prints the same bytes. In the browser of the compile gate: (8) the stand-in of each type of surface §79 compiles. In the Windows job: (9) a vertex entry with a loop has more slots than one without it, (10) the work for the argument of a stand-in is in the count, (11) `--browser` with the Chrome of the runner.
- **On a PC, before the merge:** the failed sign-ins of one call with Edge and with `--browser`, and the link times of one page against separate launches. When they differ by more than the noise, rule 5 needs an amendment.
- **Time.** One start of a browser for a call, plus one count for each vertex entry.
- **Open risks.** The four untested points above. When ANGLE gives no HLSL for a vertex shader, the count is `not read` with its reason.
- **Duration.** Not estimated.

### Questions for the owner

1. **Is `--browser <path>` the option?** Answered: yes, 2026-12-30. It was recommended, and issue #3548 proposes the name.
2. **May the report print the log of the driver, with the names of the compiler in it?** Answered: yes, 2026-12-30. It was recommended.

### Independent review record

One review, 2026-12-30 (KST), of the draft at `45fbc495`, by an agent (Opus) that did not write the proposal. It ran programs of its own in Chromium on Linux, and nothing on Windows. It would accept the text after the blocking findings. All findings are applied:

| Finding                                                                        | Disposition                              |
| ------------------------------------------------------------------------------ | ---------------------------------------- |
| 1. Blocking. A failure that repeats could start a browser once for each entry. | Fixed: rule 7.                           |
| 2. Blocking. A second link of the same texts took 1.0 ms against 8.1 ms.       | Fixed: rule 5.                           |
| 3. Blocking. Inserted text moved the line numbers of the log.                  | Fixed: rule 10.                          |
| 4. A vertex entry of several fragment entries had no rule.                     | Fixed: rule 13.                          |
| 5. The sum of the arguments was not defined for vectors, matrices and `bool`.  | Fixed: rule 17.                          |
| 6. The help did not name the sign-in, and the baseline was before #3549.       | Fixed: rule 21 and the document control. |

### Approval and plan record

On 2026-12-30 (KST) the agent showed the owner the design of points (a) to (f), with a recommendation. The owner answered: "네". The answer covers the merge of this proposal and of an implementation that adds no other name (OD-14, change 4).

The limits of rules 6 and 11, the choice of the pair and the form of the stand-in were written after that answer. The report on this proposal names them.

### Configuration and validation record

Pull request #3553 implements the proposal. Its commits and its checks are the record of the delivered configuration.

**Where each rule is.** Rules 1 to 4: `src/cli/explain/edge.ts` and `browser.ts`. Rules 5 to 8: `page.ts`, `launches.ts` and `driver.ts`. Rules 9 to 12: `driver.ts`, and `text-log.ts`, `visible.ts` and `text-driver.ts` of `src/compiler/explain/`. Rules 13 to 16: `driver-rows.ts`, `driver-pairs.ts` and `output-reader.ts`. Rules 17 to 19: `src/cli/host/stand-ins.ts`. Each has its test beside it.

**Observed on Windows** in the job `package smoke (windows-latest, Node 24)`, run 52737066611 on `d4848e10`, 2026-12-30 (UTC): Edge 159.0.4402.55, Chrome 159.0.8154.59, Microsoft Basic Render Driver, `d3dcompiler_47.dll` 10.0.28000.2270.

- A vertex entry has 6 slots, and 25 with a loop. ANGLE gives the HLSL of a vertex shader.
- Chrome links and counts through `--browser`. No failed sign-in was added after any call.
- One launch served seven files. The refused links gave their logs.
- With the plain sum of the first text of rule 17, `hostPair(x, -x)` behind a loop had 8 slots, where 26 is a count with the loop. The rule is amended, and the job now fails when the loop is not in the count.

**Review of the implementation**, 2026-12-30 (UTC), by an agent (Opus) that did not write the code. It found that the reader of vertex outputs left out `smooth` outputs, a valid pair that was refused, a vertex entry that blocked a later one, a sum that can cancel, and tests that did not see results given to the wrong program. All are fixed with tests. It found no way out of the page or the terminal, and it judged PowerShell by reading only.

**Deviations.**

- Rule 14: the interpolation must be the same too. Made part of the text above.
- Rule 17: the form of the stand-in. Made part of the text above.
- Rule 7: a launch that held one program is not repeated. Closed.
- Rule 8: the progress lines name the file when a call has several. Closed.
- Rule 10: the inserted text has the source number 1 in the log, and a line explains the places that start with `1:`. Closed.
- `resolvePath` keeps a Windows share (`\\server\share`), so that `--browser` can name one. It serves every command. Closed.
- The run on a PC did not take place before the merge. The Windows job shows the sign-ins with Edge and Chrome. Open: the link time of one page against separate launches, on a real GPU. The owner has the commands.

## What it owes downstream

- `typeshade.github.io`: the page of the command, in English and in Korean. Pending.
- `vscode-typeshade`: the text of the skill. Pending.
