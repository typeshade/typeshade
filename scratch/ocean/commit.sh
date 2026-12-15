#!/bin/sh
# usage: commit.sh "subject" "body"
cd "$(dirname "$0")/../.." && git add -A scratch/ocean && git commit -q -m "$1

$2

Change: none, scratch measurement
Docs-Impact: reviewed, the listed sections name other files of the same base name (src/cli/run.ts, a documentation example) and still hold

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_017fz53Q6qZqef62HDxWgn47" 2>&1 | tail -25
git push -q -u origin claude/scratch-ocean-measurement 2>&1 | tail -2
git log --oneline | head -1
git status -sb | head -3
