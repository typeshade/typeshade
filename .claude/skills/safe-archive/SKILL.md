---
name: safe-archive
description: Archive a Claude Code session of the typeshade work without losing its work. Load this before you archive a child session, and when you clean up sessions after a stop of the account (a usage limit, an outage).
---

# Archiving a session

An archived session receives no event and costs nothing. Its container is released, so work that was never pushed is lost.
`CLAUDE.md` (Sessions and the usage budget) says when a session is archived. This skill is the procedure.

## Read the record

1. Read the session with `mcp__claude-code-remote__get_session`.
2. Record `external_metadata.unpushed_work`, `external_metadata.current_branches`, `context_usage.used_tokens` and `usage.cost_usd`.
3. List the open pull requests whose head is a branch of the session.

## Save the work

Do this when `unpushed_work` is true.

1. Send the session one message: commit the work and push it to the branch of its draft pull request, then answer with the commit.
2. If the session cannot answer (the account is stopped, or its container is gone), record the branch and say that the work is lost. Do not guess what it was.
3. Read the record again. Archive only when `unpushed_work` is false, or when the loss is recorded.

## Hand over what is open

1. For each open pull request, decide who finishes it: the orchestrating session merges a pull request that is green (`.claude/skills/merge-ready/SKILL.md`), or a new session takes the branch.
2. Unfinished work that has no pull request goes into the prompt of the next session, with the branch and the commit.

## Archive

1. Check the owner's go-ahead: a session that has finished, or whose context has grown large, is approved in advance (`CLAUDE.md`, Sessions and the usage budget). Ask for any other session.
2. Archive the session with `mcp__claude-code-remote__archive_session`.
3. Report to the owner: the session, its cost, its open pull requests and who has them now, and any work that was lost.

An archive can be undone with `mcp__claude-code-remote__unarchive_session`. The container of the session is new after that, so lost work does not come back.
