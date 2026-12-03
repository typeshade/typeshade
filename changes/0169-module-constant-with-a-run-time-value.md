---
id: '0169'
title: A module constant and a module variable whose initializer needs a run-time value compile
status: draft
rules: []
surface: []
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream: []
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                              |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0169, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                                           |
| Date and attribution          | 2026-12-03, UTC (the drafting date). A Claude Code agent opened this file. The owner asked for the proposal on 2026-12-03 (question 10 of proposal 0168, "추천대로"), as the orchestrating session relayed it. This row is attribution, not approval. |
| Applicability / Effectivity   | Not yet stated: this revision is the opening record of the draft. No release is assigned (OD-6).                                                                                                                                    |
| Review baseline               | `origin/main` at `0340ade`.                                                                                                                                                                                                         |
| Review and revision authority | No pull request is assigned at this revision. Git records revisions. PR review and merge records establish decisions.                                                                                                              |

## What changes

This revision opens the draft. The measurements and the text of the design are not in it. A later
revision of this pull request adds them before any review.

The subject is follow-up F6 of proposals 0156 and 0168: a module constant and a module variable
whose initializer needs a run-time value (`const K: f32 = 1. / 0.`, `const K: f32 = sqrt(-1.)`,
`const K: f32 = exp(100.)`). The owner decided on 2026-12-03 that this proposal is drafted with
design E of proposal 0168 (section "Follow-up F6").
